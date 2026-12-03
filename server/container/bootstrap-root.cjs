// One-time account provisioning against an initialized schema. Runs as the
// same unprivileged OS and database principal as the production API.
const { PrismaClient, Prisma } = require('@prisma/client');
const bcrypt = require('bcrypt');
const {
  ContainerSafetyError, configureProductionEnvironment, readSchemaSnapshot,
  assertSchemaSnapshot, readRuntimePrincipal, assertRuntimePrincipal,
} = require('./runtime.cjs');

const ROOT_USER_ID = '00000000-0000-4000-8000-000000000001';
const MAX_INPUT_BYTES = 8192;

function validateInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).sort().join(',') !== 'email,firstName,lastName,password') {
    throw new ContainerSafetyError('Invalid root profile or password');
  }
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const firstName = typeof input.firstName === 'string' ? input.firstName.trim() : '';
  const lastName = typeof input.lastName === 'string' ? input.lastName.trim() : '';
  const password = input.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !firstName || firstName.length > 80 || !lastName || lastName.length > 120 ||
      /[\x00-\x1f\x7f]/.test(firstName + lastName) ||
      typeof password !== 'string' || [...password].length < 12 ||
      Buffer.byteLength(password, 'utf8') > 72 || password.includes('\0')) {
    throw new ContainerSafetyError('Invalid root profile or password');
  }
  return { email, firstName, lastName, password };
}

async function readInput(stream = process.stdin) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_INPUT_BYTES) throw new ContainerSafetyError('Root profile exceeds input limit');
    chunks.push(chunk);
  }
  try { return validateInput(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
  catch (error) {
    if (error instanceof ContainerSafetyError) throw error;
    throw new ContainerSafetyError('Invalid root profile or password');
  }
}

async function rootState(client) {
  const root = await client.user.findUnique({
    where: { id: ROOT_USER_ID },
    select: { id: true, username: true, role: true, isActive: true },
  });
  if (root) {
    if (root.username !== 'root' || root.role !== 'ADMIN' || !root.isActive)
      throw new ContainerSafetyError('Root account identity is inconsistent');
    return 'ROOT_PRESENT';
  }
  if (await client.user.findFirst({ select: { id: true } }))
    throw new ContainerSafetyError('Root bootstrap requires an empty users table');
  return 'ROOT_REQUIRED';
}

async function lockRootBootstrap(transaction) {
  // PostgreSQL returns void for this lock. Prisma only needs to execute it.
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(current_database()), hashtext('happy-casino-root-account'))`;
}

async function createRoot(client, profile) {
  const hash = await bcrypt.hash(profile.password, 10);
  return client.$transaction(async tx => {
    // This lock serializes independent bootstrap invocations, including status
    // decisions made by a second installer while the first one is committing.
    await lockRootBootstrap(tx);
    // Block concurrent ordinary registrations until the emptiness decision and
    // root insert commit. The application principal already has DML privileges.
    await tx.$executeRaw`LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE`;
    const state = await rootState(tx);
    if (state === 'ROOT_PRESENT') return state; // Never reset credentials.
    await tx.user.create({
      data: {
        id: ROOT_USER_ID,
        email: profile.email,
        username: 'root',
        firstName: profile.firstName,
        lastName: profile.lastName,
        password: hash,
        role: 'ADMIN',
        isActive: true,
        wallet: { create: { balance: 0 } },
      },
    });
    return 'ROOT_PRESENT';
  }, { maxWait: 10_000, timeout: 15_000 });
}

async function main(args = process.argv.slice(2)) {
  if (args.length > 1 || (args.length === 1 && args[0] !== '--status'))
    throw new ContainerSafetyError('Usage: bootstrap-root.cjs [--status]');
  const statusOnly = args[0] === '--status';
  const profile = statusOnly ? null : await readInput();
  configureProductionEnvironment();
  const client = new PrismaClient();
  try {
    await client.$connect();
    assertRuntimePrincipal(await readRuntimePrincipal(client));
    assertSchemaSnapshot(await readSchemaSnapshot(client), Prisma.dmmf.datamodel);
    if (statusOnly) {
      // A transaction-level lock keeps the read from racing with provisioning.
      const state = await client.$transaction(async tx => {
        await lockRootBootstrap(tx);
        return rootState(tx);
      }, { maxWait: 10_000, timeout: 15_000 });
      console.log(state);
    } else {
      console.log(await createRoot(client, profile));
    }
  } finally {
    await client.$disconnect();
  }
}

if (require.main === module) main().catch(error => {
  console.error(error instanceof ContainerSafetyError ? error.message : 'Root bootstrap failed; inspect database state');
  process.exitCode = 1;
});

module.exports = { ROOT_USER_ID, validateInput, readInput, rootState, createRoot, main };
