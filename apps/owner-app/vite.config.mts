import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import electron from 'vite-plugin-electron/simple';
import path from 'node:path';
import { staticRendererContentPolicy } from '../../packages/shared/src/electron/content-security';

export default defineConfig(({ mode }) => ({
  base: mode === 'web' ? '/owner/' : undefined,
  define: { __HAPPY_CASINO_WEB__: mode === 'web' },
  plugins: [
    { name: 'happy-casino-content-policy', transformIndexHtml: { order: 'pre', handler(html, context) {
      if (!html.includes('__HAPPY_CASINO_CONTENT_POLICY__')) throw new Error('Renderer content policy placeholder is missing');
      return html.replace('__HAPPY_CASINO_CONTENT_POLICY__', staticRendererContentPolicy(!!context.server));
    } } },
    react(),
    tailwindcss(),
    mode !== 'web' && electron({
      main: {
        entry: 'src/main/index.ts',
        vite: {
          build: {
            outDir: 'dist-electron/main',
            rollupOptions: {
              output: {
                entryFileNames: 'index.js',
              },
            },
          },
        },
      },
      preload: {
        input: path.join(__dirname, 'src/preload/index.ts'),
        vite: {
          build: {
            outDir: 'dist-electron/preload',
            rollupOptions: {
              output: {
                format: 'cjs',
                entryFileNames: 'index.cjs',
              },
            },
          },
        },
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src/renderer'),
    },
  },
  build: {
    outDir: mode === 'web' ? '../../build/web/owner' : 'dist',
    emptyOutDir: true,
  },
}));
