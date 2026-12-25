import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import metadata from '../package.json';

function policy(development: boolean): string {
  return [
    "default-src 'none'", "base-uri 'none'", "object-src 'none'", "frame-src 'none'", "form-action 'none'",
    `script-src 'self'${development ? " 'unsafe-inline'" : ''}`,
    // React/Recharts use inline style attributes; external stylesheets are still forbidden.
    "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob:",
    development ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
  ].join('; ');
}

export function webConfig(app: 'client' | 'owner') {
  return defineConfig(({ command, isPreview }) => ({
    base: app === 'owner' ? '/owner/' : '/',
    define: { __HAPPY_CASINO_DEV__: command === 'serve' && !isPreview },
    server: {
      host: '127.0.0.1',
      proxy: { '/api': 'http://127.0.0.1:3000' },
    },
    plugins: [
      {
        name: 'happy-casino-content-policy',
        transformIndexHtml: {
          order: 'pre',
          handler(html, context) {
            const placeholder = '__HAPPY_CASINO_CONTENT_POLICY__';
            if (!html.includes(placeholder)) throw new Error('Missing content policy placeholder');
            return html.replace(placeholder, policy(!!context.server))
              .replace('</head>', `<meta name="hc-version" content="${metadata.version}" /></head>`);
          },
        },
      },
      react(),
      tailwindcss(),
    ],
    resolve: { alias: { '@': path.resolve('src/renderer') } },
    build: { outDir: '../../build/web/' + app, emptyOutDir: true },
  }));
}
