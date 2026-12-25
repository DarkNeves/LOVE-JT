import { BrowserRouter } from 'react-router-dom';

import { SessionBootstrapProvider } from './features/auth/SessionBootstrapProvider';
import { AppServicesProvider } from './services/AppServicesProvider';
import { LoveThemeProvider } from './theme/LoveThemeProvider';
import { AppearanceAccountSync } from './theme/AppearanceAccountSync';
import { AppRouter } from './router/AppRouter';
import { PwaInstallProvider } from './features/pwa/PwaInstallProvider';
import { PwaUpdateProvider } from './features/pwa/PwaUpdateProvider';
import { SupabaseAuthProvider } from './features/auth/SupabaseAuthProvider';

export function App() {
  return (
    <BrowserRouter>
      <LoveThemeProvider>
        <PwaInstallProvider>
          <SupabaseAuthProvider>
            <AppServicesProvider>
              <SessionBootstrapProvider>
                <PwaUpdateProvider>
                  <AppearanceAccountSync />
                  <AppRouter />
                </PwaUpdateProvider>
              </SessionBootstrapProvider>
            </AppServicesProvider>
          </SupabaseAuthProvider>
        </PwaInstallProvider>
      </LoveThemeProvider>
    </BrowserRouter>
  );
}
