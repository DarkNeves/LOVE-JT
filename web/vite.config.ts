import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import appPackage from './package.json';

const appVersion = appPackage.version;

function appVersionAsset(): Plugin {
  return {
    name: 'love-jt-app-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: appVersion })
      });
    }
  };
}

export default defineConfig({
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion)
  },
  plugins: [
    react(),
    appVersionAsset(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      devOptions: {
        enabled: false
      },
      workbox: {
        navigateFallback: '/index.html',
        importScripts: ['/push-sw.js'],
        // Keep private couple media out of persistent runtime caches.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2,ttf}'],
        globIgnores: ['**/version.json'],
        runtimeCaching: [{
          urlPattern: /\/version\.json(?:\?.*)?$/,
          handler: 'NetworkOnly'
        }]
      },
      manifest: {
        name: 'Love JT',
        short_name: 'Love JT',
        description: 'O espaço de vocês para memórias, planos e pequenos recados.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        theme_color: '#000000',
        background_color: '#FBF7F5',
        categories: ['lifestyle', 'social'],
        icons: [
          {
            src: '/icons/love-jt-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icons/love-jt-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icons/love-jt-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      }
    })
  ],
  server: {
    host: true
  }
});
