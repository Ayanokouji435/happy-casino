import { createHash, timingSafeEqual, X509Certificate } from 'node:crypto';
import * as fs from 'node:fs';
import { isIP } from 'node:net';
import * as path from 'node:path';
import { app, dialog, type Session } from 'electron';
import { resolveApiTransportConfig, validateApiBaseUrl, type ApiTransportConfig } from '../api/phase3-transport';

export const PAIRING_FILE_NAME = 'Conexion-HappyCasino.json';
const MAX_PAIRING_BYTES = 4096;

export interface ServerPairing {
  readonly apiBaseUrl: string;
  readonly certificateSha256: string;
}

function isPrivateIPv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const parts = address.split('.').map(Number);
  return parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168);
}

/** Only the public, out-of-band pairing format is accepted. */
export function parseServerPairing(contents: string): ServerPairing {
  let value: unknown;
  try { value = JSON.parse(contents); } catch { throw new Error('El archivo de conexión no contiene JSON válido.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('El archivo de conexión debe contener un objeto JSON.');
  }
  const object = value as Record<string, unknown>;
  const keys = Object.keys(object).sort();
  if (keys.length !== 2 || keys[0] !== 'apiBaseUrl' || keys[1] !== 'certificateSha256') {
    throw new Error('El archivo de conexión debe contener solo apiBaseUrl y certificateSha256.');
  }
  let apiBaseUrl: string;
  try { apiBaseUrl = validateApiBaseUrl(object.apiBaseUrl); }
  catch { throw new Error('apiBaseUrl debe ser una URL HTTPS válida que termine en /api.'); }
  const url = new URL(apiBaseUrl);
  if (!isPrivateIPv4(url.hostname)) {
    throw new Error('apiBaseUrl debe usar una dirección IPv4 privada de la red local.');
  }
  if (typeof object.certificateSha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(object.certificateSha256)) {
    throw new Error('certificateSha256 debe contener 64 caracteres hexadecimales.');
  }
  return Object.freeze({ apiBaseUrl, certificateSha256: object.certificateSha256.toLowerCase() });
}

function readPairingFile(filePath: string): ServerPairing {
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.size > MAX_PAIRING_BYTES) {
    throw new Error('El archivo de conexión debe ser un archivo normal de hasta 4 KB.');
  }
  return parseServerPairing(fs.readFileSync(filePath, 'utf8'));
}

function savedPairingPath(): string {
  return path.join(app.getPath('userData'), PAIRING_FILE_NAME);
}

function systemPairingPath(): string | undefined {
  if (process.platform !== 'win32') return undefined;
  const programData = process.env.ProgramData || process.env.PROGRAMDATA;
  return programData ? path.join(programData, 'Happy Casino', PAIRING_FILE_NAME) : undefined;
}

function savePairing(pairing: ServerPairing): void {
  const destination = savedPairingPath();
  fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = path.join(path.dirname(destination), `.${PAIRING_FILE_NAME}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(temporary, JSON.stringify(pairing) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(temporary, destination);
  } finally {
    try { fs.unlinkSync(temporary); } catch { /* rename already moved it */ }
  }
}

function choosePairingFile(): ServerPairing {
  const answer = dialog.showMessageBoxSync({
    type: 'info',
    title: 'Conectar Happy Casino al servidor',
    message: 'Se necesita el archivo de conexión del servidor para usar Happy Casino.',
    detail: `Copie físicamente ${PAIRING_FILE_NAME} desde el equipo servidor y selecciónelo aquí. El archivo contiene la dirección HTTPS y la huella del certificado del servidor.`,
    buttons: ['Seleccionar archivo', 'Cancelar'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (answer !== 0) throw new Error('Se canceló la configuración del servidor.');
  const selection = dialog.showOpenDialogSync({
    title: `Seleccionar ${PAIRING_FILE_NAME}`,
    properties: ['openFile'],
    filters: [{ name: 'Archivo de conexión JSON', extensions: ['json'] }],
  });
  if (!selection?.length) throw new Error('Se canceló la selección del archivo de conexión.');
  if (path.basename(selection[0]).toLowerCase() !== PAIRING_FILE_NAME.toLowerCase()) {
    throw new Error(`Seleccione el archivo ${PAIRING_FILE_NAME}.`);
  }
  return readPairingFile(selection[0]);
}

/** Resolve configuration before constructing a BrowserWindow. Explicit env keeps its existing behavior. */
export function resolveElectronServerConfig(): { transport: ApiTransportConfig; pairing?: ServerPairing } {
  const reconfigure = app.isPackaged && process.argv.includes('--configurar-servidor');
  if (!reconfigure && (process.env.HAPPY_CASINO_API_URL !== undefined || !app.isPackaged)) {
    return { transport: resolveApiTransportConfig(app.isPackaged, process.env) };
  }

  let pairing: ServerPairing;
  let shouldSave = false;
  if (reconfigure) {
    pairing = choosePairingFile();
    shouldSave = true;
  } else {
    const saved = savedPairingPath();
    const system = systemPairingPath();
    if (fs.existsSync(saved)) pairing = readPairingFile(saved);
    else if (system && fs.existsSync(system)) {
      pairing = readPairingFile(system);
      shouldSave = true;
    } else {
      pairing = choosePairingFile();
      shouldSave = true;
    }
  }
  const transport = resolveApiTransportConfig(true, {
    HAPPY_CASINO_API_URL: pairing.apiBaseUrl,
    HAPPY_CASINO_DEV_HTTP: process.env.HAPPY_CASINO_DEV_HTTP,
  });
  if (shouldSave) savePairing(pairing);
  return { transport, pairing };
}

/** Pin the server leaf only for the paired IP. Chromium retains default verification elsewhere. */
export function installPairedCertificateVerification(electronSession: Session, pairing: ServerPairing): void {
  const hostname = new URL(pairing.apiBaseUrl).hostname;
  const expected = Buffer.from(pairing.certificateSha256, 'hex');
  electronSession.setCertificateVerifyProc((request, callback) => {
    if (request.hostname !== hostname) { callback(-3); return; }
    try {
      const certificate = new X509Certificate(request.certificate.data);
      const now = Date.now();
      const start = Date.parse(certificate.validFrom);
      const end = Date.parse(certificate.validTo);
      const actual = createHash('sha256').update(certificate.raw).digest();
      const valid = certificate.checkIP(hostname) === hostname &&
        Number.isFinite(start) && Number.isFinite(end) && start <= now && now <= end &&
        certificate.issuer === certificate.subject && certificate.verify(certificate.publicKey) &&
        actual.length === expected.length && timingSafeEqual(actual, expected);
      callback(valid ? 0 : -2);
    } catch {
      callback(-2);
    }
  });
}
