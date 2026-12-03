import { Controller, Post, Body, Req, HttpException, HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';

// Per-process fixed windows: 10 failed or in-flight logins / 15 min, and
// 30 registrations / hour per socket address. No proxy headers are trusted.
// At capacity new sources fail closed until an entry expires.
export class AuthRateLimiter {
  private entries = new Map<string, { count: number; expires: number; pending: number }>();
  private sweep = this.entries.entries();
  constructor(private readonly now = () => Date.now(), private readonly capacity = 10000) {}

  reserve(kind: 'login' | 'register', address: string): (success?: boolean) => void {
    const now = this.now();
    // Incremental cleanup keeps work bounded even when the map is full.
    for (let i = 0; i < 32; i++) {
      const next = this.sweep.next();
      if (next.done) { this.sweep = this.entries.entries(); break; }
      const [key, entry] = next.value;
      if (entry.expires <= now && entry.pending === 0) this.entries.delete(key);
    }
    const key = `${kind}:${address}`;
    let entry = this.entries.get(key);
    if (entry && entry.expires <= now && entry.pending === 0) {
      this.entries.delete(key);
      entry = undefined;
    }
    if (!entry) {
      if (this.entries.size >= this.capacity) throw new HttpException('Demasiados intentos', HttpStatus.TOO_MANY_REQUESTS);
      entry = { count: 0, pending: 0, expires: now + (kind === 'login' ? 15 * 60_000 : 60 * 60_000) };
      this.entries.set(key, entry);
    }
    if (entry.count >= (kind === 'login' ? 10 : 30)) throw new HttpException('Demasiados intentos', HttpStatus.TOO_MANY_REQUESTS);
    entry.count++;
    entry.pending++;
    let finished = false;
    return (success = false) => {
      if (finished) return;
      finished = true;
      entry!.pending--;
      if (success && kind === 'login') entry!.count--;
      if (kind === 'login' && entry!.count === 0 && entry!.pending === 0 && this.entries.get(key) === entry) {
        this.entries.delete(key);
      }
    };
  }
}

@Controller('auth')
export class AuthController {
  private readonly limiter = new AuthRateLimiter();
  constructor(private authService: AuthService) {}
  @Post('register')
  async register(@Body() body: any, @Req() req: Request) {
    const finish = this.limiter.reserve('register', req.socket.remoteAddress || 'unknown');
    try { return await this.authService.register(body); } finally { finish(); }
  }
  @Post('login')
  async login(@Body() body: any, @Req() req: Request) {
    const finish = this.limiter.reserve('login', req.socket.remoteAddress || 'unknown');
    let success = false;
    try { const result = await this.authService.login(body); success = true; return result; }
    finally { finish(success); }
  }
}
