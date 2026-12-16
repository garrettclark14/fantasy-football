import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: 'src/client',
  publicDir: '../../public',
  build: { outDir: '../../dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '^/api/': { target: 'http://localhost:8787', changeOrigin: false } },
  },
  test: { root: '.', include: ['tests/unit/**/*.test.ts'] },
} as any);
