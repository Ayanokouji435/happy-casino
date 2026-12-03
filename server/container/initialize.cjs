const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { PrismaClient, Prisma } = require('@prisma/client');
const { ContainerSafetyError, configureProductionEnvironment, requireEmptyInitializationAcknowledgement, readSchemaSnapshot, assertEmptySchemaSnapshot, assertSchemaSnapshot, applicationPrincipal } = require('./runtime.cjs');
const { assertPrincipalAbsent, provisionApplicationPrincipal } = require('./bootstrap-principal.cjs');

let phase = 'acknowledgment';
async function initialize() {
  requireEmptyInitializationAcknowledgement(process.env);
  configureProductionEnvironment();
  const principal = applicationPrincipal(process.env);
  phase = 'jwt-policy';
  require('../dist/server/src/config/jwt-secret.js').jwtSecret();
  const client = new PrismaClient();
  try {
    phase = 'connection';
    await client.$transaction(async transaction => {
      phase = 'bootstrap-lock';
      // Emptiness is GLOBAL to this database, not just the requested schema.
      // Keep one schema-independent namespace until commit/rollback, including
      // Prisma's separate-connection DDL, CHECKs and principal provisioning.
      const [lock] = await transaction.$queryRawUnsafe("SELECT pg_try_advisory_xact_lock(hashtext(current_database()), hashtext('happy-casino-bootstrap')) AS acquired");
      if (!lock.acquired) throw new ContainerSafetyError('Another initialization owns this database; refusing concurrent bootstrap');
      phase = 'empty-schema-read';
      assertEmptySchemaSnapshot(await readSchemaSnapshot(transaction));
      await assertPrincipalAbsent(transaction, principal);
      console.log('Explicit empty-schema check and bootstrap lock passed; creating current schema without seed');
      const cli = require.resolve('prisma/build/index.js');
      const result = spawnSync(process.execPath, [cli, 'db', 'push', '--skip-generate', '--schema', path.resolve(__dirname, '../prisma/schema.prisma')], { env: process.env, stdio: 'inherit', timeout: 90000 });
      if (result.error || result.status !== 0) throw new ContainerSafetyError('Current empty-schema initialization failed; inspect retained destination, no automatic repair');
      await transaction.$executeRawUnsafe(fs.readFileSync(path.resolve(__dirname, '../prisma/phase2-constraints.sql'), 'utf8'));
      assertSchemaSnapshot(await readSchemaSnapshot(transaction), Prisma.dmmf.datamodel);
      phase = 'application-principal';
      await provisionApplicationPrincipal(transaction, principal);
      console.log('Current schema and constraints verified; no users/credits seeded');
    }, { maxWait: 5000, timeout: 110000 });
  } finally {
    await client.$disconnect();
  }
}

initialize().catch(error => {
  const code = /^[A-Z0-9_]{1,32}$/.test(error.code || '') ? error.code : 'UNCLASSIFIED';
  const sqlCode = /^[0-9A-Z]{5}$/.test(error.meta?.code || '') ? error.meta.code : 'NONE';
  console.error(error instanceof ContainerSafetyError ? error.message : `Empty-schema bootstrap failed (${phase}/${code}/${sqlCode}); retained destination requires operator review`);
  process.exitCode = 1;
});
