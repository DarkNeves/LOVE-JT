import { DotLottieReact, type DotLottie } from '@lottiefiles/dotlottie-react';
import { Heart, Send } from 'lucide-react';
import { useCallback, useRef } from 'react';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { AppPageSkeleton } from '../../components/common/ContentSkeleton';
import { ErrorState, LoadingState } from '../../components/common/PageStatus';
import loadingAnimationUrl from '../../img/loading.lottie?url';
import { useSessionBootstrap } from './SessionBootstrapProvider';
import { useSupabaseAuth } from './SupabaseAuthProvider';

const WAKE_HEARTS = Array.from({ length: 10 }, (_, index) => index + 1);

export function ServerWakeScreen({ isExiting = false }: { isExiting?: boolean }) {
  const animationRef = useRef<DotLottie | null>(null);
  const bindAnimation = useCallback((animation: DotLottie | null) => {
    // Mantém a instância pronta para futura aplicação de Themes/Slots do casal.
    animationRef.current = animation;
  }, []);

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
      <div className="server-wake-screen__animation" aria-hidden="true">
        <DotLottieReact
          className="server-wake-screen__animation-canvas"
          src={loadingAnimationUrl}
          autoplay
          loop
          dotLottieRefCallback={bindAnimation}
        />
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
