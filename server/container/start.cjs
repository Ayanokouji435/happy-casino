const { PrismaClient, Prisma } = require('@prisma/client');
const { ContainerSafetyError, configureProductionEnvironment, readSchemaSnapshot, assertSchemaSnapshot, readRuntimePrincipal, assertRuntimePrincipal } = require('./runtime.cjs');

let phase = 'environment';
async function start() {
  configureProductionEnvironment();
  // Reuse the application's exact production JWT policy before any connection.
  phase = 'jwt-policy';
  require('../dist/server/src/config/jwt-secret.js').jwtSecret();
  const client = new PrismaClient();
  try {
    phase = 'database-connect';
    await client.$connect();
    phase = 'principal-read';
    assertRuntimePrincipal(await readRuntimePrincipal(client));
    phase = 'schema-read';
    assertSchemaSnapshot(await readSchemaSnapshot(client), Prisma.dmmf.datamodel);
  } finally {
    await client.$disconnect();
  }
  console.log('Application schema verified by reads only; starting production API');
  require('../dist/server/src/main.js');
}

start().catch(error => {
  const code = /^[A-Z0-9_]{1,32}$/.test(error.code || '') ? error.code : 'UNCLASSIFIED';
  const message = error instanceof ContainerSafetyError ? error.message : phase === 'jwt-policy' && error.message.startsWith('JWT_SECRET debe generarse') ? 'JWT_SECRET policy refused production configuration' : `Production preflight failed (${phase}/${code}); no schema or data was modified`;
  console.error(message);
  process.exitCode = 1;
});
