import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { staticRendererContentPolicy } from '../../packages/shared/src/electron/content-security';

export default defineConfig(({ command, isPreview }) => ({
  define: { __HAPPY_CASINO_WEB__: command === 'serve' && !isPreview ? JSON.stringify('dev') : true },
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
  plugins: [
    { name: 'happy-casino-content-policy', transformIndexHtml: { order: 'pre', handler(html, context) {
      if (!html.includes('__HAPPY_CASINO_CONTENT_POLICY__')) throw new Error('Renderer content policy placeholder is missing');
      return html.replace('__HAPPY_CASINO_CONTENT_POLICY__', staticRendererContentPolicy(!!context.server));
    } } },
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src/renderer') },
  },
  build: {
    outDir: '../../build/web/client',
    emptyOutDir: true,
  },
}));
