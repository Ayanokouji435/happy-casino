import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV !== 'development') throw new Error('Seed de demostración permitido únicamente en desarrollo explícito (NODE_ENV=development)');
  const users = [
    { email: 'admin@happy.com', username: 'admin', role: Role.ADMIN, pass: process.env.SEED_PASSWORD_ADMIN || 'admin123' },
    { email: 'gerente@happy.com', username: 'gerente', role: Role.MANAGER, pass: process.env.SEED_PASSWORD_MANAGER || 'gerente123' },
    { email: 'contador@happy.com', username: 'contador', role: Role.ACCOUNTANT, pass: process.env.SEED_PASSWORD_ACCOUNTANT || 'contador123' },
    { email: 'cantinero@happy.com', username: 'cantinero', role: Role.BARTENDER, pass: process.env.SEED_PASSWORD_BARTENDER || 'cantinero123' },
    { email: 'mesero@happy.com', username: 'mesero', role: Role.WAITER, pass: process.env.SEED_PASSWORD_WAITER || 'mesero123' },
    { email: 'demo@happy.com', username: 'demo', role: Role.CLIENT, pass: process.env.SEED_PASSWORD_CLIENT || 'demo1234' },
  ];

  for (const u of users) {
    // Never overwrite credentials, roles or balances of accounts already present.
    if (await prisma.user.findUnique({ where: { email: u.email } })) continue;
    const hash = await bcrypt.hash(u.pass, 10);
    await prisma.$transaction(async tx => {
      const balance = u.role === Role.CLIENT ? 1000 : 0;
      const user = await tx.user.create({ data: {
        email: u.email, username: u.username, password: hash, role: u.role,
        wallet: { create: { balance } },
      }, include: { wallet: true } });
      if (balance) await tx.transaction.create({ data: {
        userId: user.id, walletId: user.wallet.id, type: 'DEPOSIT', amount: balance,
        balanceBefore: 0, balanceAfter: balance, description: 'Créditos iniciales de demostración del seed (desarrollo)',
      } });
    });
  }

  // Mesas
  for (let i = 1; i <= 10; i++) {
    await prisma.table.upsert({
      where: { number: i },
      update: {},
      create: { number: i },
    });
  }

  // Bebidas
  const products = [
    { name: 'Cerveza Corona', category: 'Cerveza', price: 5.0 },
    { name: 'Whisky Jack Daniels', category: 'Licor', price: 12.0 },
    { name: 'Mojito', category: 'Cóctel', price: 8.0 },
    { name: 'Coca Cola', category: 'Refresco', price: 3.0 },
    { name: 'Agua Mineral', category: 'Refresco', price: 2.0 },
  ];

  for (const p of products) {
    const exists = await prisma.product.findFirst({ where: { name: p.name } });
    if (!exists) await prisma.product.create({ data: p });
  }

  console.log('✅ Base de datos poblada con contraseñas individuales.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });