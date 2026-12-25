declare const __HAPPY_CASINO_DEV__: boolean;

// The server also imports shared modules. Only browser builds may issue requests.
function browserApiUrl(): string | undefined {
  if (typeof __HAPPY_CASINO_DEV__ === 'undefined' || typeof location === 'undefined') return;
  const localDev = __HAPPY_CASINO_DEV__ && location.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  if (location.protocol !== 'https:' && !localDev) throw new Error('El acceso web requiere HTTPS');
  return location.origin + '/api';
}

const browserApi = browserApiUrl();
export const API_URL = browserApi ?? 'https://unconfigured.invalid/api';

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

function resolveApiRequestUrl(path: string): string {
  if (
    typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') ||
    path.includes('#') || /[\\\u0000-\u0020\u007f]/.test(path)
  ) {
    throw new Error('API route must be a relative path within the configured origin');
  }

  if (!browserApi) throw new Error('La API requiere una página web de Happy Casino');
  const base = new URL(browserApi);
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
  const origin = new URL(url).origin;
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

  const sentToken = authToken;
  const response = await apiFetch(path, { ...options, headers, signal: options.signal ?? AbortSignal.timeout(30000) });
  if (response.status === 401 && sentToken && authToken === sentToken && !path.startsWith('/auth/')) {
    window.dispatchEvent(new Event('casino-session-expired'));
  }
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
