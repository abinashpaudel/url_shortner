/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // In development, /api calls are proxied to a deployed API so the browser sees one origin
  // and no CORS is needed. In production the SPA and API share the CloudFront domain.
  const apiTarget = env.VITE_DEV_API_TARGET;

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      ...(apiTarget && {
        proxy: { '/api': { target: apiTarget, changeOrigin: true, secure: true } },
      }),
    },
    build: { sourcemap: false },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.ts',
      css: false,
    },
  };
});
