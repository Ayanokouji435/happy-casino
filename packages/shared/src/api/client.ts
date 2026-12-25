import { validateApiBaseUrl, type ApiTransportConfig } from './phase3-transport';

const UNCONFIGURED_API_URL = 'https://unconfigured.invalid/api';

declare const __HAPPY_CASINO_WEB__: boolean | 'dev';

type RendererTransportBridge = { getConfig: () => unknown };

function readRendererTransportConfig(): ApiTransportConfig | undefined {
  // Only the web build can derive its API from the page. Only Vite dev allows HTTP on loopback.
  if (typeof __HAPPY_CASINO_WEB__ !== 'undefined' && __HAPPY_CASINO_WEB__) {
    const allowInsecureLoopback = __HAPPY_CASINO_WEB__ === 'dev';
    return Object.freeze({
      apiBaseUrl: validateApiBaseUrl(location.origin + '/api', allowInsecureLoopback),
      allowInsecureLoopback,
    });
  }
  const bridge = (globalThis as typeof globalThis & {
    __HAPPY_CASINO_TRANSPORT__?: RendererTransportBridge;
  }).__HAPPY_CASINO_TRANSPORT__;
  if (bridge === undefined) return undefined;
  if (!bridge || typeof bridge.getConfig !== 'function') {
    throw new Error('Trusted Electron API transport configuration is invalid');
  }

  const value = bridge.getConfig();
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Trusted Electron API transport configuration is invalid');
  }
  const config = value as Record<string, unknown>;
  const keys = Object.keys(config).sort();
  if (
    keys.length !== 2 || keys[0] !== 'allowInsecureLoopback' || keys[1] !== 'apiBaseUrl' ||
    typeof config.allowInsecureLoopback !== 'boolean'
  ) {
    throw new Error('Trusted Electron API transport configuration is invalid');
  }

  return Object.freeze({
    apiBaseUrl: validateApiBaseUrl(config.apiBaseUrl, config.allowInsecureLoopback),
    allowInsecureLoopback: config.allowInsecureLoopback,
  });
}

// Electron preload installs the immutable main-process decision before renderer code runs.
// The sentinel keeps shared modules importable in server tests; requests still fail closed.
const transportConfig = readRendererTransportConfig();
export const API_URL = transportConfig?.apiBaseUrl ?? UNCONFIGURED_API_URL;

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.status = status;
    this.body = body;
    this.name = 'ApiError';
  }
}

function configuredTransport(): ApiTransportConfig {
  if (!transportConfig) {
    throw new Error('No trusted Electron API transport is configured; refusing to send a request');
  }
  return transportConfig;
}

function resolveApiRequestUrl(path: string): string {
  if (
    typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') ||
    path.includes('#') || /[\\\u0000-\u0020\u007f]/.test(path)
  ) {
    throw new Error('API route must be a relative path within the configured origin');
  }

  const base = new URL(configuredTransport().apiBaseUrl);
  let target: URL;
  try {
    target = new URL(`${base.origin}${base.pathname}${path}`);
  } catch {
    throw new Error('API route is not a valid relative URL');
  }
  if (
    target.origin !== base.origin ||
    !(target.pathname === '/api' || target.pathname.startsWith('/api/')) ||
    target.username || target.password || target.hash
  ) {
    throw new Error('API route escaped the configured API origin or path');
  }
  return target.href;
}

/** All renderer fetches, including binary downloads, share these enforced network rules. */
export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const url = resolveApiRequestUrl(path);
  const origin = new URL(configuredTransport().apiBaseUrl).origin;
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });

  if (response.redirected || (response.url && new URL(response.url).origin !== origin)) {
    throw new Error('La API respondió desde un origen no autorizado; se rechazó la respuesta');
  }
  return response;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);

  const response = await apiFetch(path, { ...options, headers });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      (data && data.message) || response.statusText,
      data,
    );
  }

  return data as T;
}
