import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  resolve: {
    alias: {
      'kg-3d': path.resolve(__dirname, '../../packages/kg-3d/src/index.ts'),
    },
  },
  optimizeDeps: {
    include: ['three', 'troika-three-text', 'd3-force-3d'],
  },
});
