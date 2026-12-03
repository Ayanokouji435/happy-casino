import { Injectable, BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { cents, commandId, walletCommand, ledgerMovement } from '../../common/credits';

@Injectable()
export class WalletService {
  constructor(private prisma: PrismaService) {}

  // This is arbitration, not a non-existence probe. The tombstone remains forever,
  // under the SAME wallet lock used by every original/delayed mutation.
  async resolveCommand(userId: string, requestId: string) {
    commandId(requestId);
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${userId} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: userId }, select: { isActive: true } });
      if (!user?.isActive) throw new UnauthorizedException('Cuenta no disponible');
      if (!await tx.wallet.findUnique({ where: { userId } })) throw new BadRequestException('Billetera no disponible');
      const existing = await tx.clientCommand.findUnique({ where: { userId_requestId: { userId, requestId } } });
      if (existing) return (existing.response as any)?.__casinoCommand === 'cancelled' ? { state: 'cancelled' as const } : { state: 'completed' as const, response: existing.response };
      await tx.clientCommand.create({ data: { userId, requestId, fingerprint: 'cancelled', response: { __casinoCommand: 'cancelled' } } });
      return { state: 'cancelled' as const };
    }, { maxWait: 10_000, timeout: 15_000 });
  }
  async getWallet(userId: string) {
    return this.prisma.wallet.findUnique({ where: { userId } });
  }
  async getTransactions(userId: string) {
    return this.prisma.transaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 });
  }
  async deposit(userId: string, amount: number, requestId: string) {
    if (process.env.NODE_ENV !== 'development') throw new ForbiddenException('Recargas de demostración solo en desarrollo explícito');
    const value = cents(amount);
    return walletCommand(this.prisma, userId, requestId, JSON.stringify(['deposit', value]), async (tx, wallet, balance) => {
      return ledgerMovement(tx, wallet, balance, value, 'DEPOSIT', 'Recarga de créditos de demostración (desarrollo)');
    });
  }
  async withdraw(userId: string, amount: number, requestId: string) {
    const value = cents(amount);
    return walletCommand(this.prisma, userId, requestId, JSON.stringify(['withdraw', value]), async (tx, wallet, balance) => {
      if (balance < value) throw new BadRequestException('Saldo insuficiente');
      return ledgerMovement(tx, wallet, balance, -value, 'WITHDRAWAL', 'Reducción de créditos de demostración; sin dinero real');
    });
  }
}
