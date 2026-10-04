import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { ConfigurationScreen } from './components/common/ConfigurationScreen';
import { missingRequiredConfiguration } from './config/env';
import { installNativePinchGuard } from './utils/nativePinchGuard';
import './styles/tokens.css';
import './styles/global.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/love-loading.css';

const removeNativePinchGuard = installNativePinchGuard();
if (import.meta.hot) import.meta.hot.dispose(removeNativePinchGuard);

const clearDevelopmentPwa = async () => {
  if (!('serviceWorker' in navigator)) return;

  try {
    const wasControlledByServiceWorker = navigator.serviceWorker.controller !== null;
    const registrations = await navigator.serviceWorker.getRegistrations();
    const unregisterResults = await Promise.all(
      registrations.map((registration) => registration.unregister())
    );

    if ('caches' in window) {
      const cacheNames = await window.caches.keys();
      const pwaCacheNames = cacheNames.filter(
        (cacheName) => cacheName.startsWith('workbox-') || cacheName.startsWith('vite-pwa-')
      );

      await Promise.all(pwaCacheNames.map((cacheName) => window.caches.delete(cacheName)));
    }

    if (wasControlledByServiceWorker && unregisterResults.some(Boolean)) {
      window.location.reload();
    }
  } catch (error) {
    console.warn('Love JT development service worker cleanup failed.', error);
  }
};

if (import.meta.env.DEV) {
  void clearDevelopmentPwa();
}

const root = createRoot(document.getElementById('root')!);

root.render(
  <StrictMode>
    {missingRequiredConfiguration.length > 0 ? (
      <ConfigurationScreen missing={missingRequiredConfiguration} />
    ) : <App />}
  </StrictMode>
);
