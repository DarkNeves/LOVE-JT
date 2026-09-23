import { Heart, Send } from 'lucide-react';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { AppPageSkeleton } from '../../components/common/ContentSkeleton';
import { ErrorState, LoadingState } from '../../components/common/PageStatus';
import { useSessionBootstrap } from './SessionBootstrapProvider';
import { useSupabaseAuth } from './SupabaseAuthProvider';

const WAKE_HEARTS = Array.from({ length: 10 }, (_, index) => index + 1);

export function ServerWakeScreen({ isExiting = false }: { isExiting?: boolean }) {
  return (
    <main className={`center-screen server-wake-screen${isExiting ? ' is-exiting' : ''}`} role="status" aria-live="polite">
      <Brand />
      <div className="server-wake-screen__decorations" aria-hidden="true">
        <div className="server-wake-screen__floating-hearts">
          {WAKE_HEARTS.map((heart) => <Heart key={heart} fill="currentColor" />)}
        </div>
        <Send className="server-wake-screen__plane server-wake-screen__plane--one" fill="currentColor" strokeWidth={1.35} />
        <Send className="server-wake-screen__plane server-wake-screen__plane--two" fill="currentColor" strokeWidth={1.35} />
        <span className="server-wake-screen__dot server-wake-screen__dot--one" />
        <span className="server-wake-screen__dot server-wake-screen__dot--two" />
        <span className="server-wake-screen__dot server-wake-screen__dot--three" />
        <i className="server-wake-screen__sparkle server-wake-screen__sparkle--one">✦</i>
        <i className="server-wake-screen__sparkle server-wake-screen__sparkle--two">✧</i>
        <i className="server-wake-screen__sparkle server-wake-screen__sparkle--three">✦</i>
      </div>
      <div className="server-wake-screen__heart-stage" aria-hidden="true">
        <span className="server-wake-screen__heart-halo" />
        <svg className="server-wake-screen__heart" viewBox="0 0 128 116" focusable="false">
          <path
            className="server-wake-screen__heart-shape"
            d="M64 106C58.5 100.8 19.7 74.8 10.7 50.9C2.9 30.1 14.5 9.6 35.3 8.2C48.1 7.3 58.3 14.1 64 25C69.7 14.1 79.9 7.3 92.7 8.2C113.5 9.6 125.1 30.1 117.3 50.9C108.3 74.8 69.5 100.8 64 106Z"
          />
          <path
            className="server-wake-screen__heart-highlight"
            d="M29.5 25.8C35.8 19.4 47.8 18.8 54.2 27.2"
          />
        </svg>
      </div>
      <div className="server-wake-screen__copy">
        <h1>O amor de vocês está sendo ligado…</h1>
        <p>Preparando as memórias de vocês…</p>
      </div>
    </main>
  );
}

export function BootstrapScreen({ showWakeExperience = false }: { showWakeExperience?: boolean }) {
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
