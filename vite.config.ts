import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {readFileSync} from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const pkg = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {version?: string};

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        /*
         * Das Haupt-Stylesheet (32 KB gepackt) mit media="print" ausliefern: so
         * wartet der erste Bildaufbau nicht darauf. Das Gerüst in index.html
         * bringt sein eigenes Inline-CSS mit; public/theme-init.js schaltet das
         * Blatt ein, sobald es im DOM steht (CSP erlaubt kein onload-Attribut).
         */
        name: 'kritisches-css',
        apply: 'build',
        transformIndexHtml(html: string) {
          return html.replace(
            /<link rel="stylesheet"([^>]*?)>/g,
            '<link rel="stylesheet"$1 media="print" data-css="kritisch">',
          );
        },
      },
    ],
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
              /*
               * recharts bringt seine eigene Werkzeugkette mit (redux, immer, d3).
               * Ohne diese Zuordnung landeten die im Startpaket, obwohl nur die
               * Statistik-Seite sie braucht.
               */
              if (
                id.includes('recharts') ||
                /node_modules\/(d3-[^/]+|@reduxjs|redux|immer|reselect|es-toolkit|decimal\.js-light|react-redux|victory-vendor)\//.test(
                  id,
                )
              ) {
                return 'recharts';
              }
              /* Barcode-Decoder: nur beim Scannen, nicht beim Start. */
              if (id.includes('@zxing')) return 'zxing';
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
