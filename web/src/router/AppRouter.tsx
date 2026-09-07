import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { AppShell } from '../layouts/AppShell';
import { AgendaPage } from '../features/agenda/AgendaPage';
import { BootstrapErrorScreen, BootstrapScreen } from '../features/auth/BootstrapScreen';
import { AuthPage } from '../features/auth/AuthPage';
import { PairingPage } from '../features/auth/PairingPage';
import { PasswordRecoveryPage } from '../features/auth/PasswordRecoveryPage';
import { ProfileOnboardingPage } from '../features/auth/ProfileOnboardingPage';
import { useSessionBootstrap } from '../features/auth/SessionBootstrapProvider';
import { CreateTogetherPage } from '../features/create/CreateTogetherPage';
import { HomePage } from '../features/home/HomePage';
import { MemoriesPage } from '../features/memories/MemoriesPage';
import { MemoryComposerPage } from '../features/memories/MemoryComposerPage';
import { SharedNotePage } from '../features/notes/SharedNotePage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { NotFoundPage } from './NotFoundPage';
import { useSupabaseAuth } from '../features/auth/SupabaseAuthProvider';

function isAuthPath(pathname: string) {
  return (
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/verify-email'
  );
}

export function AppRouter() {
  const location = useLocation();
  const { status } = useSessionBootstrap();
  const { status: authStatus } = useSupabaseAuth();
  const pathname = location.pathname;

  if (authStatus === 'loading' || status === 'auth-loading') return <BootstrapScreen />;
  if (pathname === '/reset-password') return <PasswordRecoveryPage />;
  if (status === 'loading') return <BootstrapScreen />;
  if (status === 'error') return <BootstrapErrorScreen />;

  if (status === 'signed-out' && !isAuthPath(pathname)) {
    return <Navigate to="/login" replace state={{ from: pathname }} />;
  }
  if (status === 'needs-profile' && pathname !== '/onboarding/profile') {
    return <Navigate to="/onboarding/profile" replace />;
  }
  if (status === 'needs-room' && pathname !== '/onboarding/pair') {
    return <Navigate to="/onboarding/pair" replace />;
  }
  if (
    status === 'ready' &&
    (pathname === '/' ||
      pathname === '/loading' ||
      pathname === '/app' ||
      pathname.startsWith('/onboarding/') ||
      isAuthPath(pathname))
  ) {
    return <Navigate to="/app/home" replace />;
  }

  return (
    <Routes>
      <Route path="/login/*" element={<AuthPage mode="sign-in" />} />
      <Route path="/signup/*" element={<AuthPage mode="sign-up" />} />
      <Route path="/forgot-password" element={<PasswordRecoveryPage />} />
      <Route path="/reset-password" element={<PasswordRecoveryPage />} />
      <Route path="/verify-email" element={<Navigate to="/signup" replace />} />
      <Route path="/onboarding/profile" element={<ProfileOnboardingPage />} />
      <Route path="/onboarding/pair" element={<PairingPage />} />

      <Route path="/app" element={<AppShell />}>
        <Route path="home" element={<HomePage />} />
        <Route path="memories" element={<MemoriesPage />} />
        <Route path="memories/new" element={<MemoryComposerPage />} />
        <Route path="create" element={<CreateTogetherPage />} />
        <Route path="agenda" element={<AgendaPage />} />
        <Route path="note" element={<SharedNotePage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
