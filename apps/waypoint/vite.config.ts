import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const host = process.env['TAURI_DEV_HOST'];

// Waypoint's frontend.
// https://v2.tauri.app/start/frontend/vite/
export default defineConfig({
  plugins: [react()],

  // Must stay in step with `paths` in the root tsconfig.json.
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../../packages/shared/src', import.meta.url)),
      '@checklist': fileURLToPath(new URL('../../packages/checklist/src', import.meta.url)),
    },
  },

  clearScreen: false,
  server: {
    port: 1430,
    strictPort: true,
    host: host ?? false,
    ...(host === undefined ? {} : { hmr: { protocol: 'ws', host, port: 1431 } }),
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },

  envPrefix: ['VITE_', 'TAURI_ENV_*'],

  build: {
    target: process.env['TAURI_ENV_PLATFORM'] === 'windows' ? 'chrome105' : 'safari13',
    minify: process.env['TAURI_ENV_DEBUG'] === undefined,
    sourcemap: Boolean(process.env['TAURI_ENV_DEBUG']),
    outDir: 'dist',
    emptyOutDir: true,
  },
});
