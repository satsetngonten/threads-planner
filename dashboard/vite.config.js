import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Port 5173 is pinned (strictPort) because the Chrome extension's
// `externally_connectable` allow-list contains http://localhost:5173/*.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
          if (/[\\/](recharts|d3-[^\\/]+|victory-vendor|lodash)[\\/]/.test(id)) return 'charts';
          if (id.includes('lucide-react')) return 'icons';
          return 'vendor';
        },
      },
    },
  },
});
