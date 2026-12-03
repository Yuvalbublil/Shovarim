import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { fakeApiPlugin } from './dev/vite-fake-api.ts';
import { scriptBuildId } from './scripts/script-build.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  // Served from https://<user>.github.io/Shovarim/
  base: '/Shovarim/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    // The Apps Script build this app expects (see scripts/script-build.mjs).
    __SCRIPT_BUILD__: JSON.stringify(scriptBuildId()),
  },
  server: { host: true },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'שוברים · Shovarim',
        short_name: 'שוברים',
        description: 'Family voucher wallet — ארנק השוברים המשפחתי',
        lang: 'he',
        dir: 'rtl',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f8fafc',
        theme_color: '#0f766e',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The barcode writer (wasm, ~550 kB) is installed up front: "Show at register" must work
        // offline in the shop even if it was never opened before.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}', '**/zxing_writer-*.wasm'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // The barcode reader (wasm, ~1 MB) is cached when first used instead of on install.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'wasm', expiration: { maxEntries: 4 } },
          },
        ],
      },
    }),
    // Local only: the real Apps Script code with demo data at /fake-api/exec (dev + preview).
    fakeApiPlugin(),
  ],
});
