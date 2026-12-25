import { Navigate, Route, Routes, useLocation, useNavigate, type Location } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { AppShell } from '../layouts/AppShell';
import { BootPresentationContext } from '../components/common/BootPresentationContext';
import { useRouteLayerFocus } from '../components/common/useDialogFocus';
import { useAnimatedRouteBack } from '../components/common/useAnimatedRouteBack';
import { AgendaPage } from '../features/agenda/AgendaPage';
import { FinancePage } from '../features/finance/FinancePage';
import { BootstrapErrorScreen, BootstrapScreen } from '../features/auth/BootstrapScreen';
import { AuthPage } from '../features/auth/AuthPage';
import { ClosedProjectPage } from '../features/auth/ClosedProjectPage';
import { PairingPage } from '../features/auth/PairingPage';
import { PasswordRecoveryPage } from '../features/auth/PasswordRecoveryPage';
import { ProfileOnboardingPage } from '../features/auth/ProfileOnboardingPage';
import { privateEntryPath } from '../features/auth/privateEntryPath';
import { useSessionBootstrap } from '../features/auth/SessionBootstrapProvider';
import { CreateTogetherPage } from '../features/create/CreateTogetherPage';
import { HomePage } from '../features/home/HomePage';
import { MemoriesPage } from '../features/memories/MemoriesPage';
import { MemoryComposerPage } from '../features/memories/MemoryComposerPage';
import { MonthlyGoalPage } from '../features/monthlyGoals/MonthlyGoalPage';
import { SharedNotePage } from '../features/notes/SharedNotePage';
import { ProfilePage, type ProfileSettingsView } from '../features/profile/ProfilePage';
import { ProfileFeedPage } from '../features/profile/ProfileFeedPage';
import { UserProfilePage } from '../features/profile/UserProfilePage';
import { NotFoundPage } from './NotFoundPage';
import { useSupabaseAuth } from '../features/auth/SupabaseAuthProvider';
import { CreationRouteOverlay, creationOverlayMode } from './CreationRouteOverlay';

function isAuthPath(pathname: string) {
  return (
    pathname === privateEntryPath ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/verify-email'
  );
}

type ProfileFeedOverlayState = {
  backgroundLocation?: Location;
  fromProfile?: boolean;
};

type UserProfileOverlayState = {
  backgroundLocation?: Location;
  fromHome?: boolean;
};

type SettingsSubpageView = Exclude<ProfileSettingsView, 'hub'>;

type SettingsSubpageOverlayState = {
  backgroundLocation?: Location;
  fromSettingsHub?: boolean;
};

type SettingsHubOverlayState = {
  backgroundLocation?: Location;
  fromProfile?: boolean;
};

const SETTINGS_SUBPAGE_VIEWS: Readonly<Record<string, SettingsSubpageView>> = {
  '/app/profile/settings/profile': 'profile',
  '/app/profile/settings/account': 'account',
  '/app/profile/settings/appearance': 'appearance',
  '/app/profile/settings/profile-gallery': 'profile-gallery',
  '/app/profile/settings/profile-card': 'profile-card',
  '/app/profile/settings/application': 'application'
};

function profileFeedOverlayMode(location: Location) {
  const state = location.state as ProfileFeedOverlayState | null;
  const backgroundLocation = state?.fromProfile ? state.backgroundLocation : undefined;
  if (location.pathname === '/app/profile/feed' && backgroundLocation?.pathname === '/app/profile') {
    return { mode: 'self' as const, backgroundLocation };
  }
  if (location.pathname === '/app/profile/partner/feed' && backgroundLocation?.pathname === '/app/profile/partner') {
    return { mode: 'partner' as const, backgroundLocation };
  }
  return null;
}

function settingsSubpageOverlayMode(location: Location) {
  const state = location.state as SettingsSubpageOverlayState | null;
  const backgroundLocation = state?.fromSettingsHub ? state.backgroundLocation : undefined;
  const view = SETTINGS_SUBPAGE_VIEWS[location.pathname];
  if (view && backgroundLocation?.pathname === '/app/profile/settings') {
    return { view, backgroundLocation };
  }
  return null;
}

function settingsHubOverlayMode(location: Location) {
  const state = location.state as SettingsHubOverlayState | null;
  const backgroundLocation = state?.fromProfile ? state.backgroundLocation : undefined;
  if (location.pathname === '/app/profile/settings' && backgroundLocation?.pathname === '/app/profile') {
    return { view: 'hub' as const, backgroundLocation };
  }
  return null;
}

function userProfileOverlayMode(location: Location) {
  const state = location.state as UserProfileOverlayState | null;
  const backgroundLocation = state?.fromHome ? state.backgroundLocation : undefined;
  if (location.pathname === '/app/profile' && backgroundLocation?.pathname === '/app/home') {
    return { backgroundLocation };
  }
  return null;
}

function ProfileRouteOverlay({
  view,
  covered = false
}: {
  view?: ProfileSettingsView;
  covered?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const layerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef(0);
  const closingRef = useRef(false);
  const closedRef = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const nativeFinishRef = useRef<() => boolean>(() => false);

  const finishClose = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = 0;
    }
    if (!nativeFinishRef.current()) navigate(-1);
  }, [navigate]);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (reduceMotion) {
      finishClose();
      return;
    }
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(finishClose, 440);
  }, [finishClose, reduceMotion]);

  useRouteLayerFocus(layerRef, requestClose, covered);
  nativeFinishRef.current = useAnimatedRouteBack(!covered, location.key, requestClose, () => {
    window.clearTimeout(closeTimerRef.current);
    closingRef.current = false;
    closedRef.current = false;
    setIsClosing(false);
  });

  useEffect(() => () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  }, []);

  return (
    <div
      ref={layerRef}
      className={`${view ? 'settings-subpage-route-layer' : 'user-profile-route-layer'}${isClosing ? ' is-closing' : ''}`}
      role="main"
      aria-hidden={covered ? true : undefined}
      aria-busy={isClosing}
      inert={covered ? true : undefined}
      tabIndex={-1}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && event.animationName === 'profile-route-layer-exit' && isClosing) finishClose();
      }}
    >
      {view ? <ProfilePage view={view} onRequestClose={requestClose} /> : <UserProfilePage mode="self" onRequestClose={requestClose} />}
    </div>
  );
}

export function AppRouter() {
  const location = useLocation();
  const navigate = useNavigate();
  const { status, isInitialBootstrap, user, partner, room, userId } = useSessionBootstrap();
  const { status: authStatus } = useSupabaseAuth();
  const pathname = location.pathname;
  const creationOverlay = creationOverlayMode(location);
  const creationBackground = creationOverlay?.backgroundLocation;
  const backgroundRoute = creationBackground ?? location;
  const profileFeedOverlay = profileFeedOverlayMode(backgroundRoute);
  const profileFeedOverlayActive = Boolean(profileFeedOverlay);
  const settingsSubpageOverlay = settingsSubpageOverlayMode(backgroundRoute);
  const settingsHubOverlay = settingsHubOverlayMode(backgroundRoute)
    ?? (settingsSubpageOverlay ? settingsHubOverlayMode(settingsSubpageOverlay.backgroundLocation) : null);
  const settingsRouteOverlayActive = Boolean(settingsHubOverlay || settingsSubpageOverlay);
  const routeOverlay = profileFeedOverlay ?? settingsHubOverlay ?? settingsSubpageOverlay;
  // Recover the Profile location from its child layers so Home and Profile stay mounted.
  const profileLocation = profileFeedOverlay?.backgroundLocation ?? settingsHubOverlay?.backgroundLocation ?? backgroundRoute;
  const userProfileOverlay = userProfileOverlayMode(profileLocation);
  const userProfileOverlayActive = Boolean(userProfileOverlay);
  const surfaceCovered = Boolean(routeOverlay || userProfileOverlay || creationOverlay);
  const [hiddenMenuOrigin, setHiddenMenuOrigin] = useState<string | null>(null);
  const menuOriginKey = creationBackground?.key;
  const hideCoveredMenu = useCallback(() => {
    if (menuOriginKey) setHiddenMenuOrigin(menuOriginKey);
  }, [menuOriginKey]);
  useLayoutEffect(() => {
    if (!creationOverlay) return;
    document.documentElement.classList.add('has-creation-route-overlay');
    return () => document.documentElement.classList.remove('has-creation-route-overlay');
  }, [Boolean(creationOverlay)]);
  const isBootstrapLoading = authStatus === 'loading' || status === 'auth-loading'
    || (status === 'loading' && pathname !== '/reset-password');
  const [showWakeExperience, setShowWakeExperience] = useState(isBootstrapLoading);
  const [isWakeExiting, setIsWakeExiting] = useState(false);
  const [homePrepared, setHomePrepared] = useState(false);
  const reduceMotion = useReducedMotion();
  const expectedRoom = room?.single_member_access === true || room?.invite_closed === true;
  const redirectsToHome = status === 'ready' && (pathname === '/' || pathname === '/loading'
    || pathname === '/app' || pathname.startsWith('/onboarding/') || isAuthPath(pathname));
  const isRedirecting = pathname !== '/reset-password' && (redirectsToHome
    || (status === 'needs-profile' && pathname !== '/onboarding/profile')
    || (status === 'needs-room' && !expectedRoom && pathname !== '/onboarding/pair'));
  const destinationReady = !isBootstrapLoading && !isRedirecting
    && (pathname !== '/app/home' || status !== 'ready' || homePrepared);
  const bootVisible = isBootstrapLoading || showWakeExperience;

  useLayoutEffect(() => {
    if (status !== 'ready' || pathname !== '/app/profile') return;
    // Preserve the existing Agenda links without changing the restored Profile components.
    const search = new URLSearchParams(location.search);
    if (search.get('section') === 'relationship') {
      search.delete('section');
      search.delete('person');
      navigate({ pathname: '/app/profile/settings/account', search: search.toString() }, { replace: true });
      return;
    }
    const person = search.get('person');
    if (!person || (person !== user?.user_id && person !== partner?.user_id)) return;
    search.delete('person');
    navigate({
      pathname: person === partner?.user_id ? '/app/profile/partner' : '/app/profile',
      search: search.toString()
    }, { replace: true });
  }, [location.search, navigate, partner?.user_id, pathname, status, user?.user_id]);

  useLayoutEffect(() => {
    if (isBootstrapLoading) {
      setIsWakeExiting(false);
      setShowWakeExperience(true);
      return;
    }
    if (!showWakeExperience) return;
    if (!destinationReady) {
      setIsWakeExiting(false);
      return;
    }
    let firstFrame = 0;
    let paintedFrame = 0;
    let exitTimer = 0;
    const reveal = () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(paintedFrame);
      window.clearTimeout(exitTimer);
      if (document.visibilityState !== 'visible') return;
      // The destination stays mounted under the SAME opaque overlay through redirects.
      // Two animation frames leave a paint of settled Home content before dissolving.
      firstFrame = window.requestAnimationFrame(() => {
        paintedFrame = window.requestAnimationFrame(() => {
          setIsWakeExiting(true);
          exitTimer = window.setTimeout(() => {
            setShowWakeExperience(false);
            setIsWakeExiting(false);
          }, reduceMotion ? 160 : 480);
        });
      });
    };
    reveal();
    document.addEventListener('visibilitychange', reveal);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(paintedFrame);
      window.clearTimeout(exitTimer);
      document.removeEventListener('visibilitychange', reveal);
    };
  }, [destinationReady, isBootstrapLoading, reduceMotion, showWakeExperience]);

  useLayoutEffect(() => {
    if (!profileFeedOverlayActive) return;
    document.documentElement.classList.add('has-profile-feed-overlay');
    return () => document.documentElement.classList.remove('has-profile-feed-overlay');
  }, [profileFeedOverlayActive]);

  useLayoutEffect(() => {
    if (!settingsRouteOverlayActive) return;
    document.documentElement.classList.add('has-settings-subpage-overlay');
    return () => document.documentElement.classList.remove('has-settings-subpage-overlay');
  }, [settingsRouteOverlayActive]);

  useLayoutEffect(() => {
    if (!userProfileOverlayActive) return;
    document.documentElement.classList.add('has-user-profile-overlay');
    return () => document.documentElement.classList.remove('has-user-profile-overlay');
  }, [userProfileOverlayActive]);

  const routeContent = (() => {
    if (authStatus === 'loading' || status === 'auth-loading') return null;
    if (status === 'closed') return <ClosedProjectPage hasSession />;
    if (status === 'signed-out' && pathname !== privateEntryPath
      && pathname !== '/forgot-password' && pathname !== '/reset-password') {
      return <ClosedProjectPage hasSession={false} />;
    }
    if (pathname === '/reset-password') return <PasswordRecoveryPage />;
    if (status === 'loading') return null;
    if (status === 'error') return <BootstrapErrorScreen />;
    if (status === 'needs-room' && expectedRoom) {
      return <BootstrapErrorScreen message="Não foi possível confirmar o acesso ao seu espaço. Tente novamente." />;
    }

    if (status === 'needs-profile' && pathname !== '/onboarding/profile') {
      return <Navigate to="/onboarding/profile" replace />;
    }
    if (status === 'needs-room' && pathname !== '/onboarding/pair') {
      return <Navigate to="/onboarding/pair" replace />;
    }
    if (redirectsToHome) {
      return <Navigate to="/app/home" replace />;
    }

    return (
      <>
        <div
          className={`app-route-surface${surfaceCovered ? ' is-covered' : ''}`}
          aria-hidden={surfaceCovered ? true : undefined}
          inert={surfaceCovered ? true : undefined}
        >
          <Routes location={userProfileOverlay?.backgroundLocation ?? routeOverlay?.backgroundLocation ?? creationBackground ?? location}>
            <Route path={privateEntryPath} element={<AuthPage />} />
            <Route path="/forgot-password" element={<PasswordRecoveryPage />} />
            <Route path="/reset-password" element={<PasswordRecoveryPage />} />
            <Route path="/onboarding/profile" element={<ProfileOnboardingPage />} />
            <Route path="/onboarding/pair" element={<PairingPage />} />

            <Route path="/app" element={<AppShell bootReady={status === 'ready' && authStatus === 'signed-in' && !isInitialBootstrap && !showWakeExperience} coveredByCreation={Boolean(creationOverlay)} hideQuickCreate={Boolean(creationOverlay && hiddenMenuOrigin === menuOriginKey)} quickCreateLocation={userProfileOverlay ? backgroundRoute : undefined} />}>
              <Route path="home" element={<HomePage bootReady={status === 'ready' && authStatus === 'signed-in' && !isInitialBootstrap && !showWakeExperience} />} />
              <Route path="memories" element={<MemoriesPage />} />
              <Route path="memories/new" element={<MemoryComposerPage />} />
              <Route path="create" element={<CreateTogetherPage />} />
              <Route path="agenda" element={<AgendaPage />} />
              <Route path="finance" element={<FinancePage />} />
              <Route path="note" element={<SharedNotePage />} />
              <Route path="monthly-goal" element={<MonthlyGoalPage />} />
              <Route path="profile" element={<UserProfilePage mode="self" />} />
              <Route path="profile/feed" element={<ProfileFeedPage mode="self" />} />
              <Route path="profile/partner" element={<UserProfilePage mode="partner" />} />
              <Route path="profile/partner/feed" element={<ProfileFeedPage mode="partner" />} />
              <Route path="profile/settings" element={<ProfilePage view="hub" />} />
              <Route path="profile/settings/profile" element={<ProfilePage view="profile" />} />
              <Route path="profile/settings/account" element={<ProfilePage view="account" />} />
              <Route path="profile/settings/appearance" element={<ProfilePage view="appearance" />} />
              <Route path="profile/settings/profile-gallery" element={<ProfilePage view="profile-gallery" />} />
              <Route path="profile/settings/profile-card" element={<ProfilePage view="profile-card" />} />
              <Route path="profile/settings/application" element={<ProfilePage view="application" />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </div>
        {userProfileOverlay ? (
          <Routes location={profileLocation}>
            <Route path="/app/profile" element={<ProfileRouteOverlay covered={Boolean(routeOverlay || creationOverlay)} />} />
          </Routes>
        ) : null}
        {profileFeedOverlay ? <Routes location={backgroundRoute}>
          <Route path="/app/profile/feed" element={<ProfileFeedPage mode={profileFeedOverlay.mode} overlay covered={Boolean(creationOverlay)} />} />
          <Route path="/app/profile/partner/feed" element={<ProfileFeedPage mode={profileFeedOverlay.mode} overlay covered={Boolean(creationOverlay)} />} />
        </Routes> : null}
        {settingsHubOverlay ? <ProfileRouteOverlay view="hub" covered={Boolean(settingsSubpageOverlay || creationOverlay)} /> : null}
        {settingsSubpageOverlay ? <ProfileRouteOverlay view={settingsSubpageOverlay.view} covered={Boolean(creationOverlay)} /> : null}
        {creationOverlay ? <CreationRouteOverlay key={creationOverlay.kind} kind={creationOverlay.kind} menuBehind={creationOverlay.menuBehind} onMenuCovered={hideCoveredMenu} /> : null}
      </>
    );
  })();

  return (
    <BootPresentationContext.Provider value={setHomePrepared}>
      <div key={JSON.stringify([userId, room?.room_id, room?.user_1, room?.user_2, room?.filled])}
        inert={bootVisible ? true : undefined} aria-hidden={bootVisible ? true : undefined}>
        {routeContent}
      </div>
      {bootVisible ? <BootstrapScreen
        phase={authStatus === 'loading' || status === 'auth-loading' ? 'session' : status === 'loading' ? 'connection' : 'memories'}
        isExiting={isWakeExiting}
      /> : null}
    </BootPresentationContext.Provider>
  );
}
