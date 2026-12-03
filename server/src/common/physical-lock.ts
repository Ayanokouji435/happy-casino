import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

// All physical operations and account-state changes share this transaction lock.
// Wallet-command callers acquire their Wallet row first; status changes never
// acquire a Wallet row, so there is no inverse lock order.
export async function lockPhysicalOperation(
  tx: Prisma.TransactionClient,
  actor: { id: string; role: string },
  options: { protectActor?: boolean } = {},
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(734912008)`;
  if (options.protectActor) {
    // Advisory FIRST, then actor SHARE: retain authorization through the write,
    // including against database role/status updates outside the HTTP mutex.
    // SHARE is compatible with FK KEY SHARE; no Wallet lock is acquired here.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actor.id} FOR SHARE`;
  }
  // The JWT/Wallet checks may precede a wait. Revalidate AFTER ALL requested locks.
  const current = await tx.user.findUnique({
    where: { id: actor.id },
    select: { role: true, isActive: true },
  });
  if (!current?.isActive)
    throw new UnauthorizedException("La cuenta dejó de estar activa");
  if (current.role !== actor.role)
    throw new ForbiddenException(
      "El rol cambió; vuelve a consultar los permisos actuales",
    );
}
