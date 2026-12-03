export interface ApiTransportConfig {
  readonly apiBaseUrl: string;
  readonly allowInsecureLoopback: boolean;
}

export interface ApiTransportEnvironment {
  HAPPY_CASINO_API_URL?: string;
  HAPPY_CASINO_DEV_HTTP?: string;
}

export const API_TRANSPORT_ARGUMENT_PREFIX = '--happy-casino-api-transport=';
export const LOCAL_DEVELOPMENT_API_URL = 'http://localhost:3000/api';

const ABSOLUTE_API_URL = /^https?:\/\/(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]{1,5})?\/api$/i;
const VALID_HOST = /^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?|\[[0-9a-f:]+\])$/i;

function isLoopback(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '[::1]') return true;
  const ipv4 = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return !!ipv4 && ipv4.slice(1).every((octet) => Number(octet) <= 255);
}

/** Never let environment parameters replace the packaged renderer with a remote page. */
export function resolveDevRendererUrl(isPackaged: boolean, value: string | undefined): string | undefined {
  if (isPackaged || value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || value !== value.trim()) {
    throw new Error('VITE_DEV_SERVER_URL must identify a local loopback renderer');
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('VITE_DEV_SERVER_URL must identify a local loopback renderer');
  }
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    !isLoopback(parsed.hostname) || !VALID_HOST.test(parsed.hostname) ||
    parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/' ||
    (parsed.href !== value && parsed.href !== `${value}/`)
  ) {
    throw new Error('VITE_DEV_SERVER_URL must be an HTTP(S) loopback URL without credentials or extra URL components');
  }
  return parsed.href;
}

/** Validate a complete API base URL without credentials, query, fragment, or custom path. */
export function validateApiBaseUrl(value: unknown, allowInsecureLoopback = false): string {
  if (typeof value !== 'string' || value.length === 0 || value !== value.trim() || !ABSOLUTE_API_URL.test(value)) {
    throw new Error('HAPPY_CASINO_API_URL must be an absolute HTTPS URL ending exactly in /api');
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('HAPPY_CASINO_API_URL is not a valid absolute URL');
  }

  if (
    parsed.username || parsed.password || parsed.search || parsed.hash ||
    parsed.pathname !== '/api' || !VALID_HOST.test(parsed.hostname) ||
    parsed.href !== value
  ) {
    throw new Error('HAPPY_CASINO_API_URL contains unsupported URL components');
  }

  if (parsed.protocol === 'https:') return `${parsed.origin}/api`;
  if (parsed.protocol === 'http:' && allowInsecureLoopback && isLoopback(parsed.hostname)) {
    return `${parsed.origin}/api`;
  }
  throw new Error('HTTP API transport is allowed only for explicitly enabled, non-packaged loopback development');
}

/** Resolve the one immutable API origin before either Electron app creates a window. */
export function resolveApiTransportConfig(
  isPackaged: boolean,
  env: ApiTransportEnvironment,
): ApiTransportConfig {
  const devHttp = env.HAPPY_CASINO_DEV_HTTP;
  if (devHttp !== undefined && devHttp !== '0' && devHttp !== '1') {
    throw new Error('HAPPY_CASINO_DEV_HTTP must be unset, 0, or 1');
  }
  if (isPackaged && devHttp === '1') {
    throw new Error('HAPPY_CASINO_DEV_HTTP=1 is prohibited in a packaged application');
  }

  const allowInsecureLoopback = !isPackaged && devHttp === '1';
  const rawUrl = env.HAPPY_CASINO_API_URL ?? (allowInsecureLoopback ? LOCAL_DEVELOPMENT_API_URL : undefined);
  if (!rawUrl) {
    throw new Error('HAPPY_CASINO_API_URL is required; configure an HTTPS API URL ending in /api');
  }

  return Object.freeze({
    apiBaseUrl: validateApiBaseUrl(rawUrl, allowInsecureLoopback),
    allowInsecureLoopback,
  });
}

/** Serialize validated main-process configuration into Electron's preload-only argv. */
export function createApiTransportArgument(config: ApiTransportConfig): string {
  const safeConfig = normalizeApiTransportConfig(config);
  return API_TRANSPORT_ARGUMENT_PREFIX + encodeURIComponent(JSON.stringify(safeConfig));
}

/** Read the final main-injected argument; the main process always appends its validated value. */
export function readApiTransportConfig(argv: readonly string[]): ApiTransportConfig {
  const argument = [...argv].reverse().find((value) => value.startsWith(API_TRANSPORT_ARGUMENT_PREFIX));
  if (!argument) throw new Error('Trusted Electron API transport configuration is missing');

  let config: unknown;
  try {
    config = JSON.parse(decodeURIComponent(argument.slice(API_TRANSPORT_ARGUMENT_PREFIX.length)));
  } catch {
    throw new Error('Trusted Electron API transport configuration is invalid');
  }
  return normalizeApiTransportConfig(config);
}

function normalizeApiTransportConfig(value: unknown): ApiTransportConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Trusted Electron API transport configuration is invalid');
  }
  const candidate = value as Record<string, unknown>;
  const keys = Object.keys(candidate).sort();
  if (
    keys.length !== 2 || keys[0] !== 'allowInsecureLoopback' || keys[1] !== 'apiBaseUrl' ||
    typeof candidate.allowInsecureLoopback !== 'boolean'
  ) {
    throw new Error('Trusted Electron API transport configuration is invalid');
  }
  const allowInsecureLoopback = candidate.allowInsecureLoopback;
  return Object.freeze({
    apiBaseUrl: validateApiBaseUrl(candidate.apiBaseUrl, allowInsecureLoopback),
    allowInsecureLoopback,
  });
}
