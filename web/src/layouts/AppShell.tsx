import { AnimatePresence } from 'framer-motion';
import { Outlet, useLocation } from 'react-router-dom';

import { BottomNavigation } from '../components/navigation/BottomNavigation';

export function AppShell() {
  const location = useLocation();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <main className="app-shell__content" id="main-content">
        <AnimatePresence mode="wait" initial={false}>
          <Outlet key={location.pathname} />
        </AnimatePresence>
      </main>
      <BottomNavigation />
    </div>
  );
}
