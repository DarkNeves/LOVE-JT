import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import { registerSW } from 'virtual:pwa-register';

import { App } from './App';
import { ConfigurationScreen } from './components/common/ConfigurationScreen';
import { env, missingRequiredConfiguration } from './config/env';
import './styles/tokens.css';
import './styles/global.css';
import './styles/components.css';
import './styles/pages.css';

registerSW({
  immediate: true,
  onRegisterError(error) {
    console.warn('Love JT service worker registration failed.', error);
  }
});

const root = createRoot(document.getElementById('root')!);

root.render(
  <StrictMode>
    {missingRequiredConfiguration.length > 0 ? (
      <ConfigurationScreen missing={missingRequiredConfiguration} />
    ) : (
      <ClerkProvider
        publishableKey={env.clerkPublishableKey}
        afterSignOutUrl="/login"
        signInFallbackRedirectUrl="/"
        signUpFallbackRedirectUrl="/"
      >
        <App />
      </ClerkProvider>
    )}
  </StrictMode>
);
