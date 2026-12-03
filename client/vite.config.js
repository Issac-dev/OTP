
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),

    VitePWA({
      // Keep the current page stable when a new service worker is available.
      registerType: 'prompt',

      includeAssets: ['favicon.svg'],

      manifest: {
        name: 'Offline Wallet',
        short_name: 'OfflinePay',
        description: 'Offline-first digital wallet',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          }
        ]
      },

      workbox: {
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,woff2}']
      },

      devOptions: {
        enabled: false,
        type: 'module'
      }
    })
  ]
});
