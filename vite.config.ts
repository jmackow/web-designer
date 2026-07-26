import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// Renderer-only Vite config. The Electron main/preload bundles are built
// separately by scripts/build-electron.mjs (esbuild).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Electron loads the built renderer from the filesystem via a file:// URL,
  // so asset references must be relative.
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
