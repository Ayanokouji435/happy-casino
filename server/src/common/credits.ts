import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

// Keep legacy Float columns untouched, but NEVER accumulate floating-point amounts.
// All arithmetic is done in bounded integer hundredths at the service boundary.
const MAX_CENTS = 1_000_000_000_000;
export function cents(value: unknown, positive = true): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new BadRequestException('Monto inválido');
  const scaled = value * 100;
  const integer = Math.round(scaled);
  const tolerance = Number.EPSILON * Math.max(1, Math.abs(scaled)) * 2;
  if (!Number.isSafeInteger(integer) || Math.abs(scaled - integer) > tolerance || Math.abs(integer) > MAX_CENTS || (positive ? integer <= 0 : integer < 0)) {
    throw new BadRequestException('Los créditos deben ser centésimas válidas dentro del límite; el saldo histórico no se modifica');
  }
  return integer;
}
export const credits = (value: number): number => {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_CENTS) throw new BadRequestException('Saldo fuera de límites');
  return value / 100;
};
export function exactBody(value: unknown, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) {
    throw new BadRequestException('Parámetros no permitidos');
  }
}
export function commandId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(value)) throw new BadRequestException('requestId requerido (8–100 caracteres)');
}

export async function walletCommand<T>(
  prisma: PrismaClient, userId: string, requestId: string, fingerprint: string,
  operation: (tx: Prisma.TransactionClient, wallet: any, balanceCents: number) => Promise<T>,
): Promise<T> {
  commandId(requestId);
  return prisma.$transaction(async tx => {
    // Row lock serializes ALL mutations, including wagers, actions, deposits and withdrawals.
    await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { isActive: true } });
    if (!user?.isActive) throw new UnauthorizedException('Cuenta no disponible');
    const wallet = await tx.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new BadRequestException('Billetera no disponible');
    const balance = cents(wallet.balance, false);
    const previous = await tx.clientCommand.findUnique({ where: { userId_requestId: { userId, requestId } } });
    if (previous) {
      if ((previous.response as any)?.__casinoCommand === 'cancelled') throw new ConflictException({ message: 'Comando cancelado de forma definitiva; ningún envío tardío puede ejecutarlo', commandState: 'cancelled' });
      if (previous.fingerprint !== fingerprint) throw new ConflictException('requestId ya utilizado con otra operación');
      return previous.response as T;
    }
    const result = await operation(tx, wallet, balance);
    await tx.clientCommand.create({ data: { userId, requestId, fingerprint, response: JSON.parse(JSON.stringify(result)) } });
    return result;
  }, { maxWait: 10_000, timeout: 15_000 });
}

export async function ledgerMovement(tx: Prisma.TransactionClient, wallet: any, before: number, delta: number, type: 'BET' | 'WIN' | 'DEPOSIT' | 'WITHDRAWAL' | 'DRINK_PURCHASE', description: string) {
  const after = before + delta;
  const balance = credits(after);
  const updated = await tx.wallet.update({ where: { id: wallet.id }, data: { balance } });
  await tx.transaction.create({ data: {
    userId: wallet.userId, walletId: wallet.id, type, amount: delta / 100,
    balanceBefore: credits(before), balanceAfter: balance, description,
  } });
  return updated;
}
