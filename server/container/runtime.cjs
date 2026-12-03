const { URL } = require('node:url');

class ContainerSafetyError extends Error {}
const refuse = message => { throw new ContainerSafetyError(message); };

function resolveDatabaseUrl(env) {
  const schema = env.POSTGRES_SCHEMA || 'public';
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(schema) || /^(?:pg_|information_schema$)/i.test(schema)) refuse('POSTGRES_SCHEMA must identify an application schema');
  if (env.DATABASE_URL) {
    let url;
    try { url = new URL(env.DATABASE_URL); } catch { refuse('DATABASE_URL must be a PostgreSQL URL'); }
    if (url.protocol !== 'postgresql:' || !url.hostname || !url.username || !url.password || url.pathname.length < 2 || url.hash) refuse('DATABASE_URL must include PostgreSQL host/database/user/password');
    let suppliedPassword;
    try { suppliedPassword = decodeURIComponent(url.password); decodeURIComponent(url.username); decodeURIComponent(url.pathname); } catch { refuse('DATABASE_URL must contain valid percent encoding'); }
    if (suppliedPassword.length < 16 || /^(?:adminpassword|postgres|password|change[-_]?me|example|default)$/i.test(suppliedPassword)) refuse('DATABASE_URL password must be explicitly configured without a weak/default value');
    const selected = url.searchParams.get('schema') || schema;
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(selected) || /^(?:pg_|information_schema$)/i.test(selected)) refuse('DATABASE_URL schema must identify application data');
    url.searchParams.set('schema', selected);
    return url.href;
  }
  const host = env.POSTGRES_HOST;
  const user = env.POSTGRES_USER;
  const password = env.POSTGRES_PASSWORD;
  const database = env.POSTGRES_DB;
  const port = env.POSTGRES_PORT || '5432';
  if (!host || !/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(host)) refuse('POSTGRES_HOST is required and must be a host name');
  if (!user || !database || /[\x00-\x1f]/.test(user + database)) refuse('POSTGRES_USER and POSTGRES_DB are required');
  if (typeof password !== 'string' || password.length < 16 || /^(?:adminpassword|postgres|password|change[-_]?me|example|default)$/i.test(password)) refuse('POSTGRES_PASSWORD must be explicitly configured without a weak/default value');
  if (!/^[0-9]+$/.test(port) || Number(port) < 1 || Number(port) > 65535) refuse('POSTGRES_PORT must be a valid port');
  const url = new URL('postgresql://localhost');
  url.hostname = host;
  url.port = port;
  // URL setters deliberately leave '%' intact; encode raw credentials first.
  url.username = encodeURIComponent(user);
  url.password = encodeURIComponent(password);
  url.pathname = '/' + encodeURIComponent(database);
  url.searchParams.set('schema', schema);
  return url.href;
}

function configureProductionEnvironment(env = process.env) {
  if (env.NODE_ENV !== 'production') refuse('Container requires NODE_ENV=production');
  env.DATABASE_URL = resolveDatabaseUrl(env);
}

// Every statement in this snapshot is SELECT-only. It does not lock application
// tables, change defaults, set transactions read-only, migrate, or modify data.
async function readSchemaSnapshot(client) {
  const [row] = await client.$queryRawUnsafe(`SELECT json_build_object(
    'schema', current_schema(),
    'databaseObjects', COALESCE((SELECT json_agg(json_build_object('schema',n.nspname,'name',o.name)) FROM (SELECT relnamespace AS namespace,relname AS name FROM pg_class UNION ALL SELECT typnamespace,typname FROM pg_type UNION ALL SELECT pronamespace,proname FROM pg_proc) o JOIN pg_namespace n ON n.oid=o.namespace WHERE left(n.nspname,3)<>'pg_' AND n.nspname<>'information_schema'),'[]'::json),
    'relations', COALESCE((SELECT json_agg(json_build_object('name',c.relname,'kind',c.relkind)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema()),'[]'::json),
    'types', COALESCE((SELECT json_agg(json_build_object('name',t.typname)) FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname=current_schema()),'[]'::json),
    'routines', COALESCE((SELECT json_agg(json_build_object('name',p.proname)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=current_schema()),'[]'::json),
    'columns', COALESCE((SELECT json_agg(json_build_object('table',table_name,'name',column_name,'type',data_type,'nullable',is_nullable='YES')) FROM information_schema.columns WHERE table_schema=current_schema()),'[]'::json),
    'enums', COALESCE((SELECT json_agg(e) FROM (SELECT t.typname AS name,json_agg(v.enumlabel ORDER BY v.enumsortorder) AS values FROM pg_type t JOIN pg_enum v ON v.enumtypid=t.oid JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname=current_schema() GROUP BY t.oid,t.typname) e),'[]'::json),
    'indexes', COALESCE((SELECT json_agg(json_build_object('table',c.relname,'unique',i.indisunique,'valid',i.indisvalid AND i.indisready,'partial',i.indpred IS NOT NULL,'columns',COALESCE((SELECT json_agg(a.attname ORDER BY k.ord) FROM unnest(i.indkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum WHERE k.ord<=i.indnkeyatts),'[]'::json))) FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema()),'[]'::json),
    'constraints', COALESCE((SELECT json_agg(json_build_object('name',c.conname,'type',c.contype,'validated',c.convalidated,'definition',pg_get_constraintdef(c.oid))) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname=current_schema()),'[]'::json)
  ) AS snapshot`);
  return row.snapshot;
}

function requireEmptyInitializationAcknowledgement(env) {
  if (env.INIT_EMPTY_DATABASE !== 'CONFIRM_EMPTY_DATABASE_ONLY') refuse('INIT_EMPTY_DATABASE must explicitly equal CONFIRM_EMPTY_DATABASE_ONLY');
}

function assertEmptySchemaSnapshot(snapshot) {
  if (!snapshot?.schema) refuse('Target application schema must already exist');
  for (const key of ['relations', 'types', 'routines', 'databaseObjects']) if (!Array.isArray(snapshot[key]) || snapshot[key].length) refuse('Initialization requires a strictly empty application schema; existing objects preserved');
}

function assertSchemaSnapshot(snapshot, datamodel) {
  if (!snapshot?.schema) refuse('Application schema is missing; explicit empty initialization required');
  const types = { String: 'text', Int: 'integer', BigInt: 'bigint', Float: 'double precision', Boolean: 'boolean', DateTime: 'timestamp without time zone', Json: 'jsonb', Decimal: 'numeric', Bytes: 'bytea' };
  for (const model of datamodel.models) {
    const table = model.dbName || model.name;
    if (!snapshot.relations.some(row => row.name === table && ['r', 'p'].includes(row.kind))) refuse(`Application schema table missing: ${table}`);
    for (const field of model.fields.filter(field => field.kind !== 'object')) {
      const column = snapshot.columns.find(row => row.table === table && row.name === (field.dbName || field.name));
      const expected = field.kind === 'enum' ? 'USER-DEFINED' : types[field.type];
      if (!column || column.nullable === field.isRequired || (expected && column.type !== expected)) refuse(`Application schema column incompatible: ${table}.${field.name}`);
    }
    const uniqueKeys = [...model.uniqueFields];
    for (const field of model.fields.filter(field => field.isId || field.isUnique)) uniqueKeys.push([field.name]);
    for (const key of uniqueKeys) {
      const columns = key.map(name => { const field = model.fields.find(field => field.name === name); return field.dbName || name; });
      if (!snapshot.indexes.some(index => index.table === table && index.unique && index.valid && !index.partial && JSON.stringify(index.columns) === JSON.stringify(columns))) refuse(`Application schema unique index missing: ${table}.${key.join(',')}`);
    }
    for (const relation of model.fields.filter(field => field.kind === 'object' && field.relationFromFields?.length)) {
      const name = `${table}_${relation.relationFromFields.map(name => model.fields.find(field => field.name === name).dbName || name).join('_')}_fkey`;
      if (!snapshot.constraints.some(row => row.name === name && row.type === 'f' && row.validated)) refuse(`Application schema foreign-key constraint missing: ${name}`);
    }
  }
  for (const enumeration of datamodel.enums) {
    const current = snapshot.enums.find(row => row.name === (enumeration.dbName || enumeration.name));
    if (!current || enumeration.values.some(value => !current.values.includes(value.dbName || value.name))) refuse(`Application schema enum incompatible: ${enumeration.name}`);
  }
  if (!snapshot.constraints.some(row => row.name === 'PhysicalRound_state_check' && row.type === 'c' && row.validated)) refuse('Application schema constraint missing: PhysicalRound_state_check');
}

function applicationPrincipal(env) {
  const user = env.APP_DATABASE_USER;
  const password = env.APP_DATABASE_PASSWORD;
  let owner = env.POSTGRES_USER, ownerPassword = env.POSTGRES_PASSWORD;
  if (env.DATABASE_URL) { const url = new URL(env.DATABASE_URL); owner = decodeURIComponent(url.username); ownerPassword = decodeURIComponent(url.password); }
  if (!user || !/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(user) || /^(?:pg_|postgres$)/i.test(user) || user === owner) refuse('Application principal requires a distinct nonreserved APP_DATABASE_USER');
  if (typeof password !== 'string' || password.length < 16 || /[\x00-\x1f]/.test(password) || password === ownerPassword || /^(?:adminpassword|postgres|password|change[-_]?me|example|default)$/i.test(password)) refuse('Application principal requires a distinct explicitly generated APP_DATABASE_PASSWORD');
  return { user, password };
}

async function readRuntimePrincipal(client) {
  const [row] = await client.$queryRawUnsafe(`SELECT json_build_object(
    'user',current_user,'superuser',r.rolsuper,'createDb',r.rolcreatedb,'createRole',r.rolcreaterole,'bypassRls',r.rolbypassrls,'replication',r.rolreplication,
    'ownsSchema',COALESCE(n.nspowner=r.oid,false),'ownsDatabase',d.datdba=r.oid,
    'ownsObjects',EXISTS(SELECT 1 FROM pg_class c WHERE c.relowner=r.oid AND c.relnamespace=n.oid),
    'schemaCreate',COALESCE(has_schema_privilege(current_schema(),'CREATE'),false),
    'databaseCreate',has_database_privilege(current_database(),'CREATE'),'databaseTemp',has_database_privilege(current_database(),'TEMPORARY'),
    'memberships',COALESCE((SELECT json_agg(parent.rolname) FROM pg_auth_members m JOIN pg_roles parent ON parent.oid=m.roleid WHERE m.member=r.oid),'[]'::json)
  ) AS principal FROM pg_roles r JOIN pg_database d ON d.datname=current_database() LEFT JOIN pg_namespace n ON n.nspname=current_schema() WHERE r.rolname=current_user`);
  return row?.principal;
}

function assertRuntimePrincipal(principal) {
  for (const key of ['superuser','createDb','createRole','bypassRls','replication','ownsSchema','ownsDatabase','ownsObjects','schemaCreate','databaseCreate','databaseTemp']) if (principal?.[key] !== false) refuse('Runtime database principal has forbidden ownership or privileges');
  if (!Array.isArray(principal.memberships) || principal.memberships.length) refuse('Runtime database principal must not inherit or assume other roles');
}

module.exports = { ContainerSafetyError, resolveDatabaseUrl, configureProductionEnvironment, readSchemaSnapshot, requireEmptyInitializationAcknowledgement, assertEmptySchemaSnapshot, assertSchemaSnapshot, applicationPrincipal, readRuntimePrincipal, assertRuntimePrincipal };
