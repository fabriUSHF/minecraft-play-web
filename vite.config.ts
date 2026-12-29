import { defineConfig } from 'vite';
export default defineConfig({
  root: 'client', publicDir: 'public',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { proxy: { '/api': { target: 'http://localhost:8080', changeOrigin: false }, '/ws': { target: 'ws://localhost:8080', ws: true, changeOrigin: false } } },
});
