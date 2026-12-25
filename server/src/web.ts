import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function installWeb(app: NestExpressApplication, root: string) {
  const client = readFileSync(join(root, 'client', 'index.html'));
  const owner = readFileSync(join(root, 'owner', 'index.html'));
  const readVersion = (html: Buffer) => html.toString().match(/<meta name="hc-version" content="([^"]+)"/)?.[1];
  const version = readVersion(client);
  if (!version || version !== readVersion(owner)) throw new Error('Versiones web incompatibles');
  for (const [prefix, directory] of [['/assets', 'client'], ['/owner/assets', 'owner']]) {
    app.useStaticAssets(join(root, directory, 'assets'), {
      prefix, index: false, redirect: false, immutable: true, maxAge: '1y',
    });
  }

  // Deep links must reload the correct app. Leave API errors and missing assets intact.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' && req.path === '/api/version') {
      res.set('Cache-Control', 'no-store').json({ version });
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method) || /^\/api(?:\/|$)/i.test(req.path) ||
        /^\/(?:owner\/)?assets(?:\/|$)/i.test(req.path) || req.path.includes('.') ||
        !req.accepts('html')) return next();
    if (req.path === '/owner') return res.redirect('/owner/');
    res.set({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "connect-src 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    });
    res.type('html').send(req.path.startsWith('/owner/') ? owner : client);
  });
}
