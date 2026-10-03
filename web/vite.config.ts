import { defineConfig, type Plugin } from 'vite';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import appPackage from './package.json';

const appVersion = appPackage.version;

function resolveBuildId() {
  const cloudflareCommit = process.env.CF_PAGES_COMMIT_SHA?.trim();
  if (cloudflareCommit && /^[a-f0-9]{40,64}$/i.test(cloudflareCommit)) return cloudflareCommit.toLowerCase();
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2000
    }).trim();
    if (/^[a-f0-9]{40,64}$/i.test(commit)) return commit.toLowerCase();
  } catch {
    // Source archives and development environments may not contain Git.
  }
  return 'development';
}

const appBuildId = resolveBuildId();
const workerBuildFile = `sw-build-${appBuildId}.js`;

function appVersionAsset(): Plugin {
  return {
    name: 'love-jt-app-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: appVersion, buildId: appBuildId })
      });
      // Metadata belongs to this exact worker, not to whichever deployment is
      // currently serving version.json. This extends the existing Workbox SW.
      this.emitFile({
        type: 'asset',
        fileName: workerBuildFile,
        source: `self.addEventListener('message', (event) => {
  if (event.data?.type === 'GET_APP_BUILD_ID' && event.ports[0]) {
    event.ports[0].postMessage({ buildId: ${JSON.stringify(appBuildId)} });
  }
});`
      });
    }
  };
}

export default defineConfig({
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    'import.meta.env.VITE_APP_BUILD_ID': JSON.stringify(appBuildId)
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
        importScripts: ['/push-sw.js', `/${workerBuildFile}`],
        skipWaiting: false,
        clientsClaim: true,
        // Keep private couple media out of persistent runtime caches.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2,ttf}'],
        globIgnores: ['**/version.json', '**/sw-build-*.js'],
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
