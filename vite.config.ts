import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {readFileSync} from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const pkg = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {version?: string};

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    define: {
      /* Version, die im Bundle steckt — der Client vergleicht sie mit /api/version. */
      __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || pkg.version || '0.0.0'),
      __APP_SHA__: JSON.stringify(process.env.GIT_SHA || ''),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('recharts')) return 'recharts';
              if (id.includes('motion')) return 'motion';
              if (id.includes('leaflet')) return 'leaflet';
              if (id.includes('lucide-react')) return 'icons';
              if (id.includes('date-fns')) return 'date-fns';
              return 'vendor';
            }
          },
        },
      },
    },
    server: {
      host: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.CHOKIDAR_USEPOLLING === 'true' ? { usePolling: true, interval: 300 } : undefined,
    },
  };
});
