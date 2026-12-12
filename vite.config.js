import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const portApi = Number(process.env.PORT || 3001);

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: `http://127.0.0.1:${portApi}`, changeOrigin: false },
    },
  },
});
