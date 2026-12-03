// Explicit empty-database tools target ONLY; never copied to runtime.
const { ContainerSafetyError } = require('./runtime.cjs');
async function assertPrincipalAbsent(client, principal) {
  const [row] = await client.$queryRawUnsafe('SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1::text) AS present, current_user=$1::text AS owner', principal.user);
  if (row.present || row.owner) throw new ContainerSafetyError('Requested application principal already exists; preserve it and refuse initialization');
}
async function provisionApplicationPrincipal(client, principal) {
  // PostgreSQL quotes both identifier and password using bound parameters.
  // Neither returned literal nor DCL containing it is ever printed.
  const [quoted] = await client.$queryRawUnsafe('SELECT quote_ident($1::text) AS role, quote_literal($2::text) AS secret, quote_ident(current_schema()) AS schema, quote_ident(current_database()) AS database', principal.user, principal.password);
  await client.$executeRawUnsafe(`CREATE ROLE ${quoted.role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`);
  await client.$executeRawUnsafe(`ALTER ROLE ${quoted.role} PASSWORD ${quoted.secret}`);
  // These database-level changes are permitted only after the WHOLE database
  // emptiness check and explicit database-only acknowledgment, never adoption.
  await client.$executeRawUnsafe(`REVOKE CREATE, TEMPORARY ON DATABASE ${quoted.database} FROM PUBLIC`);
  await client.$executeRawUnsafe(`REVOKE CREATE ON SCHEMA ${quoted.schema} FROM PUBLIC`);
  await client.$executeRawUnsafe(`GRANT CONNECT ON DATABASE ${quoted.database} TO ${quoted.role}`);
  await client.$executeRawUnsafe(`GRANT USAGE ON SCHEMA ${quoted.schema} TO ${quoted.role}`);
  await client.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${quoted.schema} TO ${quoted.role}`);
  await client.$executeRawUnsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${quoted.schema} TO ${quoted.role}`);
}
module.exports = { assertPrincipalAbsent, provisionApplicationPrincipal };
