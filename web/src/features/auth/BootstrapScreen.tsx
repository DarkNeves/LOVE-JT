import { Heart } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { AppPageSkeleton } from '../../components/common/ContentSkeleton';
import { ErrorState, LoadingState } from '../../components/common/PageStatus';
import { useSessionBootstrap } from './SessionBootstrapProvider';
import { useSupabaseAuth } from './SupabaseAuthProvider';

export function ServerWakeScreen() {
  return (
    <main className="center-screen server-wake-screen" role="status" aria-live="polite">
      <Brand />
      <div className="server-wake-screen__heart" aria-hidden="true">
        <span /><Heart fill="currentColor" />
      </div>
      <div className="server-wake-screen__copy">
        <h1>O amor de vocês está sendo ligado…</h1>
        <p>Preparando as memórias de vocês…</p>
      </div>
    </main>
  );
}

export function BootstrapScreen() {
  const { status, isInitialBootstrap } = useSessionBootstrap();
  const [showWakeExperience, setShowWakeExperience] = useState(false);

  useEffect(() => {
    if (status !== 'loading' || !isInitialBootstrap) {
      setShowWakeExperience(false);
      return;
    }
    const delay = window.setTimeout(() => setShowWakeExperience(true), 1250);
    return () => window.clearTimeout(delay);
  }, [isInitialBootstrap, status]);

  if (showWakeExperience) {
    return <ServerWakeScreen />;
  }

  const pathname = window.location.pathname;
  const page = pathname.startsWith('/app/memories') ? 'memories'
    : pathname === '/app/agenda' ? 'agenda'
      : pathname === '/app/profile' ? 'profile'
        : pathname === '/app/note' ? 'note'
          : pathname === '/app/home' || pathname === '/app' ? 'home-memories'
            : undefined;
  if (page) return <AppPageSkeleton variant={page} />;
  return (
    <main className="center-screen bootstrap-screen">
      <Brand />
      <LoadingState label="Preparando o espaço de vocês…" />
    </main>
  );
}

export function BootstrapErrorScreen() {
  const { error, refresh } = useSessionBootstrap();
  const { signOut } = useSupabaseAuth();
  return (
    <main className="center-screen bootstrap-screen">
      <Brand />
      <ErrorState
        title="O Love JT não conseguiu iniciar"
        message={error ?? 'Tente novamente em instantes.'}
        onRetry={() => void refresh()}
      />
      <Button variant="ghost" type="button" onClick={() => void signOut()}>
        Sair desta conta
      </Button>
    </main>
  );
}
