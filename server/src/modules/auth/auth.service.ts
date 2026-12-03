import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import * as bcrypt from 'bcrypt';
import { exactBody } from '../../common/credits';

// Valid bcrypt hash used to perform comparable work when the account is absent.
const DUMMY_HASH = '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwtService: JwtService) {}

  async register(data: any) {
    exactBody(data, ['email', 'username', 'firstName', 'lastName', 'password', 'confirmPassword']);
    const { password, confirmPassword } = data;
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const username = typeof data.username === 'string' ? data.username.trim() : '';
    const firstName = typeof data.firstName === 'string' ? data.firstName.trim() : '';
    const lastName = typeof data.lastName === 'string' ? data.lastName.trim() : '';
    if (!/^[\p{L}\p{N}._-]{3,64}$/u.test(username) || username.toLowerCase() === 'root') {
      throw new BadRequestException('El apodo debe tener de 3 a 64 letras, números, puntos, guiones o guiones bajos');
    }
    if (!firstName || !lastName || firstName.length > 80 || lastName.length > 120 ||
        /[\x00-\x1f\x7f]/.test(firstName + lastName)) {
      throw new BadRequestException('Introduce un nombre y apellidos válidos');
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Introduce un correo electrónico válido');
    }
    if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('La contraseña debe tener al menos 12 caracteres y un máximo de 72 bytes');
    }
    if (confirmPassword !== password) throw new BadRequestException('Las contraseñas no coinciden');

    const hash = await bcrypt.hash(password, 10);
    const initialBalance = process.env.NODE_ENV === 'development' ? 500 : 0;
    const user = await this.prisma.$transaction(async tx => {
      const created = await tx.user.create({
        data: {
          email,
          username,
          firstName,
          lastName,
          password: hash,
          wallet: { create: { balance: initialBalance } },
        },
        include: { wallet: true },
      });
      if (initialBalance) await tx.transaction.create({ data: {
        userId: created.id, walletId: created.wallet.id, type: 'DEPOSIT', amount: initialBalance,
        balanceBefore: 0, balanceAfter: initialBalance, description: 'Créditos iniciales de demostración (desarrollo)',
      } });
      return created;
    }).catch(error => {
      if (error?.code === 'P2002') throw new BadRequestException('El apodo o el correo ya está registrado');
      throw error;
    });
    return this.generateToken(user);
  }

  async login(data: any) {
    exactBody(data, ['username', 'email', 'password']);
    const { username, email, password } = data;
    const validUsername = typeof username === 'string' && username.trim() && username.length <= 254 && email === undefined;
    const validEmail = typeof email === 'string' && email.trim() && email.length <= 254 && username === undefined;
    if ((!validUsername && !validEmail) || typeof password !== 'string' || !password) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    const user = await this.prisma.user.findUnique({
      where: validUsername ? { username: username.trim() } : { email: email.trim() }, include: { wallet: true }
    });
    const valid = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
    if (!user || !valid || !user.isActive) throw new UnauthorizedException('Credenciales inválidas');

    return this.generateToken(user);
  }

  private generateToken(user: any) {
    const payload = { sub: user.id, email: user.email, role: user.role };
    
    // Aplanamos el objeto: sacamos wallet y password, y pasamos el balance a la raíz
    const { password, wallet, ...rest } = user;
    
    return { 
      accessToken: this.jwtService.sign(payload), 
      user: { ...rest, balance: wallet?.balance ?? 0 } 
    };
  }
}
