import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV !== 'development') throw new Error('Seed de demostración permitido únicamente en desarrollo explícito (NODE_ENV=development)');
  const users = [
    { username: 'admin', role: Role.ADMIN },
    { username: 'gerente', role: Role.MANAGER },
    { username: 'contador', role: Role.ACCOUNTANT },
    { username: 'cantinero', role: Role.BARTENDER },
    { username: 'mesero', role: Role.WAITER },
    { username: 'demo', role: Role.CLIENT },
  ].map(({ username, role }) => {
    const key = `SEED_PASSWORD_${role}`;
    const pass = process.env[key];
    if (!pass?.trim()) throw new Error(`Configura ${key} en server/.env antes de ejecutar el seed.`);
    return { username, role, email: `${username}@example.com`, pass };
  });

  for (const u of users) {
    // Older demo accounts used the same usernames with a different email domain.
    if (await prisma.user.findFirst({ where: { OR: [{ email: u.email }, { username: u.username }] } })) continue;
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