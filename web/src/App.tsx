import { BrowserRouter } from 'react-router-dom';

import { NetworkStatus } from './components/common/NetworkStatus';
import { SessionBootstrapProvider } from './features/auth/SessionBootstrapProvider';
import { AppServicesProvider } from './services/AppServicesProvider';
import { LoveThemeProvider } from './theme/LoveThemeProvider';
import { AppRouter } from './router/AppRouter';

export function App() {
  return (
    <BrowserRouter>
      <LoveThemeProvider>
        <AppServicesProvider>
          <SessionBootstrapProvider>
            <NetworkStatus />
            <AppRouter />
          </SessionBootstrapProvider>
        </AppServicesProvider>
      </LoveThemeProvider>
    </BrowserRouter>
  );
}
