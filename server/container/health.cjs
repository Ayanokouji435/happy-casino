const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const { PrismaClient } = require('@prisma/client');
const { configureProductionEnvironment } = require('./runtime.cjs');

async function health() {
  configureProductionEnvironment();
  const client = new PrismaClient();
  try {
    await client.$queryRawUnsafe('SELECT 1');
    await new Promise((resolve, reject) => {
      const tls = Boolean(process.env.HAPPY_CASINO_TLS_PFX);
      if (tls && (!process.env.HAPPY_CASINO_TLS_CERT || !process.env.HAPPY_CASINO_TLS_HOST)) {
        reject(new Error('TLS health configuration incomplete'));
        return;
      }
      const transport = tls ? https : http;
      const request = transport.get({
        host: '127.0.0.1', port: process.env.PORT || 3000, path: '/api/wallet', timeout: 3000,
        ...(tls ? { ca: fs.readFileSync(process.env.HAPPY_CASINO_TLS_CERT),
          checkServerIdentity: (_host, certificate) => require('node:tls').checkServerIdentity(process.env.HAPPY_CASINO_TLS_HOST, certificate) } : {}),
      }, response => {
        response.resume();
        if (response.statusCode === 401) resolve();
        else reject(new Error('Protected API route did not reject anonymous access'));
      });
      request.on('timeout', () => request.destroy(new Error('Health timeout')));
      request.on('error', reject);
    });
  } finally {
    await client.$disconnect();
  }
}
health().catch(() => { console.error('Database/API readiness check failed'); process.exitCode = 1; });
