const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

// Read only the local development file, never a deployment URL from the shell.
function localPassword() {
  try {
    const { DATABASE_URL } = dotenv.parse(readFileSync(path.join(__dirname, '../.env')));
    const url = new URL(DATABASE_URL);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return;
    return decodeURIComponent(url.password);
  } catch {
    // URL parsing errors can include the entire connection string.
    return;
  }
}

const password = localPassword();
if (!password?.trim() || password === 'REEMPLAZAR') {
  console.error('Configura DATABASE_URL con una contraseña local en server/.env.');
  process.exit(1);
}

const file = path.resolve(__dirname, '../../docker/docker-compose.dev.yml');
const result = spawnSync('docker', ['compose', '-f', file, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, HC_DEV_POSTGRES_PASSWORD: password },
});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
