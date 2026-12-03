import type { Session } from 'electron';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateApiBaseUrl, resolveDevRendererUrl, type ApiTransportConfig } from '../api/phase3-transport';

export interface RendererContentPolicy {
  transport: ApiTransportConfig;
  rendererDirectory: string;
  devRendererUrl?: string;
}
export interface ContentRequest { url: string; resourceType: string; method?: string }

function policy(connect: string[], development: boolean): string {
  return [
    "default-src 'none'", "base-uri 'none'", "object-src 'none'", "frame-src 'none'", "form-action 'none'",
    `script-src 'self'${development ? " 'unsafe-inline'" : ''}`,
    // React/Recharts use inline style attributes; external stylesheets are still forbidden.
    "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob:",
    `connect-src ${connect.length ? connect.join(' ') : "'none'"}`,
  ].join('; ');
}

/** Build-time floor. Main's exact-origin CSP and request guard narrow connect-src at runtime.
 * Both HTTPS production and explicitly enabled unpackaged loopback must use the same artifact.
 * No remote style/font/image/script is permitted even without a main-process header.
 */
export function staticRendererContentPolicy(development: boolean): string {
  return policy(development ? ['http:', 'https:', 'ws:', 'wss:'] : ['http:', 'https:'], development);
}

function endpoints(options: RendererContentPolicy) {
  const api = new URL(validateApiBaseUrl(options.transport.apiBaseUrl, options.transport.allowInsecureLoopback));
  const validatedDev = resolveDevRendererUrl(false, options.devRendererUrl);
  const dev = validatedDev ? new URL(validatedDev) : undefined;
  const websocket = dev ? `${dev.protocol === 'https:' ? 'wss:' : 'ws:'}//${dev.host}` : undefined;
  return { api, dev, websocket };
}

export function runtimeRendererContentPolicy(options: RendererContentPolicy): string {
  const { api, dev, websocket } = endpoints(options);
  return policy([api.origin, ...(dev ? [dev.origin, websocket!] : [])], !!dev);
}

/** Positive allowlist: the API is data transport, never a stylesheet/font/image/script host. */
export function rendererRequestAllowed(request: ContentRequest, options: RendererContentPolicy): boolean {
  let target: URL;
  try { target = new URL(request.url); } catch { return false; }
  const { api, dev, websocket } = endpoints(options);
  if (target.username || target.password || request.resourceType === 'subFrame') return false;
  if (target.protocol === 'file:') {
    if (dev || target.hostname) return false;
    try {
      const relative = path.relative(path.resolve(options.rendererDirectory), fileURLToPath(target));
      if (relative.startsWith('..') || path.isAbsolute(relative)) return false;
      return request.resourceType !== 'mainFrame' || relative === 'index.html';
    } catch { return false; }
  }
  if (target.protocol === 'data:') return request.resourceType === 'image';
  if (target.protocol === 'blob:') {
    const ownOrigin = dev?.origin ?? 'null';
    return target.origin === ownOrigin && ['image', 'other', 'xhr'].includes(request.resourceType);
  }
  if (dev && target.origin === dev.origin) return true;
  if (dev && websocket && target.origin === websocket) return request.resourceType === 'webSocket';
  if (dev && target.protocol === 'devtools:') return true;
  if (target.origin !== api.origin || !(target.pathname === '/api' || target.pathname.startsWith('/api/'))) return false;
  return request.resourceType === 'xhr' || request.method === 'OPTIONS';
}

/** Install before any BrowserWindow. No environment is inferred from renderer/server responses. */
export function installRendererContentSecurity(session: Session, options: RendererContentPolicy): void {
  const contentPolicy = runtimeRendererContentPolicy(options); // Validate before registering anything.
  session.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    callback({ cancel: !rendererRequestAllowed(details, options) });
  });
  session.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (details, callback) => {
    if (details.resourceType !== 'mainFrame') { callback({}); return; }
    const headers = { ...details.responseHeaders };
    const key = Object.keys(headers).find(name => name.toLowerCase() === 'content-security-policy') ?? 'Content-Security-Policy';
    headers[key] = [...(headers[key] ?? []), contentPolicy];
    callback({ responseHeaders: headers });
  });
}
