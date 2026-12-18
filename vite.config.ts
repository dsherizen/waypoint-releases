import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const host = process.env['TAURI_DEV_HOST'];

// The test runner's configuration. Waypoint's build config is
// apps/waypoint/vite.config.ts.
export default defineConfig({
  plugins: [react()],

  // Must stay in step with `paths` in tsconfig.json: TypeScript resolves the alias
  // for type checking, and this resolves it for the bundle and the test runner.
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./packages/shared/src', import.meta.url)),
      '@checklist': fileURLToPath(new URL('./packages/checklist/src', import.meta.url)),
    },
  },

  // Tauri expects a fixed port and shows Rust errors that Vite must not clear.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host ?? false,
    // Only set when TAURI_DEV_HOST is provided (mobile/remote dev); omitting the
    // key entirely lets Vite use its own default.
    ...(host === undefined ? {} : { hmr: { protocol: 'ws', host, port: 1421 } }),
    watch: {
      // src-tauri is watched by the Tauri CLI, not by Vite.
      ignored: ['**/src-tauri/**'],
    },
  },

  envPrefix: ['VITE_', 'TAURI_ENV_*'],

  build: {
    // Windows WebView2 is Chromium-based; Tauri sets TAURI_ENV_PLATFORM during `tauri build`.
    target: process.env['TAURI_ENV_PLATFORM'] === 'windows' ? 'chrome105' : 'safari13',
    // `true` selects Vite's own default minifier (Oxc in Vite 8). Naming
    // 'esbuild' explicitly, as older Tauri guides do, fails here because Vite 8
    // no longer depends on esbuild.
    minify: process.env['TAURI_ENV_DEBUG'] === undefined,
    sourcemap: Boolean(process.env['TAURI_ENV_DEBUG']),
    outDir: 'dist',
    emptyOutDir: true,
  },

  test: {
    // Default to node. Component tests opt into jsdom with a
    // `// @vitest-environment jsdom` docblock at the top of the file.
    environment: 'node',
    include: [
      'packages/**/*.test.ts',
      'packages/**/*.test.tsx',
      'apps/*/src/**/*.test.ts',
      'apps/*/src/**/*.test.tsx',
    ],
    restoreMocks: true,
    coverage: {
      reporter: ['text', 'html'],
      include: ['packages/**/src/**', 'apps/*/src/**'],
    },
  },
});
