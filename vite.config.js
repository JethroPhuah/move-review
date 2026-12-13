import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative paths so the same build works as a website and as a browser extension.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1200,
  },
});
