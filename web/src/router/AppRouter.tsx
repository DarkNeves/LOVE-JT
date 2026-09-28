import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';

import { AppShell } from '../layouts/AppShell';
import { AgendaPage } from '../features/agenda/AgendaPage';
import { BootstrapErrorScreen, BootstrapScreen, ServerWakeScreen } from '../features/auth/BootstrapScreen';
import { AuthPage } from '../features/auth/AuthPage';
import { PairingPage } from '../features/auth/PairingPage';
import { PasswordRecoveryPage } from '../features/auth/PasswordRecoveryPage';
import { ProfileOnboardingPage } from '../features/auth/ProfileOnboardingPage';
import { useSessionBootstrap } from '../features/auth/SessionBootstrapProvider';
import { CreateTogetherPage } from '../features/create/CreateTogetherPage';
import { HomePage } from '../features/home/HomePage';
import { MemoriesPage } from '../features/memories/MemoriesPage';
import { MemoryComposerPage } from '../features/memories/MemoryComposerPage';
import { MonthlyGoalPage } from '../features/monthlyGoals/MonthlyGoalPage';
import { SharedNotePage } from '../features/notes/SharedNotePage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { ProfileFeedPage } from '../features/profile/ProfileFeedPage';
import { UserProfilePage } from '../features/profile/UserProfilePage';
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
  const { status, isInitialBootstrap } = useSessionBootstrap();
  const { status: authStatus } = useSupabaseAuth();
  const pathname = location.pathname;
  const isBootstrapLoading = isInitialBootstrap
    && (authStatus === 'loading' || status === 'auth-loading' || status === 'loading');
  const [showWakeExperience, setShowWakeExperience] = useState(false);
  const [isWakeExiting, setIsWakeExiting] = useState(false);

  useEffect(() => {
    if (isBootstrapLoading) {
      setIsWakeExiting(false);
      if (showWakeExperience) return;
      const wakeDelay = window.setTimeout(() => setShowWakeExperience(true), 1250);
      return () => window.clearTimeout(wakeDelay);
    }
    if (!showWakeExperience) return;
    setIsWakeExiting(true);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const exitDuration = window.setTimeout(() => {
      setShowWakeExperience(false);
      setIsWakeExiting(false);
    }, reducedMotion ? 0 : 260);
    return () => window.clearTimeout(exitDuration);
  }, [isBootstrapLoading, showWakeExperience]);

  const wakeOverlay = showWakeExperience ? <ServerWakeScreen isExiting={isWakeExiting} /> : null;

  if (authStatus === 'loading' || status === 'auth-loading') return <BootstrapScreen showWakeExperience={showWakeExperience} />;
  if (pathname === '/reset-password') return <PasswordRecoveryPage />;
  if (status === 'loading') return <BootstrapScreen showWakeExperience={showWakeExperience} />;
  if (status === 'error') return <><BootstrapErrorScreen />{wakeOverlay}</>;

  if (status === 'signed-out' && !isAuthPath(pathname)) {
    return <><Navigate to="/login" replace state={{ from: pathname }} />{wakeOverlay}</>;
  }
  if (status === 'needs-profile' && pathname !== '/onboarding/profile') {
    return <><Navigate to="/onboarding/profile" replace />{wakeOverlay}</>;
  }
  if (status === 'needs-room' && pathname !== '/onboarding/pair') {
    return <><Navigate to="/onboarding/pair" replace />{wakeOverlay}</>;
  }
  if (
    status === 'ready' &&
    (pathname === '/' ||
      pathname === '/loading' ||
      pathname === '/app' ||
      pathname.startsWith('/onboarding/') ||
      isAuthPath(pathname))
  ) {
    return <><Navigate to="/app/home" replace />{wakeOverlay}</>;
  }

  return (
    <>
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
          <Route path="monthly-goal" element={<MonthlyGoalPage />} />
          <Route path="profile" element={<UserProfilePage mode="self" />} />
          <Route path="profile/feed" element={<ProfileFeedPage mode="self" />} />
          <Route path="profile/partner" element={<UserProfilePage mode="partner" />} />
          <Route path="profile/partner/feed" element={<ProfileFeedPage mode="partner" />} />
          <Route path="profile/settings" element={<ProfilePage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {wakeOverlay}
    </>
  );
}
