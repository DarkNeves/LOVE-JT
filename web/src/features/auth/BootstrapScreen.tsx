import { useClerk } from '@clerk/clerk-react';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { AppPageSkeleton } from '../../components/common/ContentSkeleton';
import { ErrorState, LoadingState } from '../../components/common/PageStatus';
import { useSessionBootstrap } from './SessionBootstrapProvider';

export function BootstrapScreen() {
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
  const { signOut } = useClerk();
  return (
    <main className="center-screen bootstrap-screen">
      <Brand />
      <ErrorState
        title="O Love JT não conseguiu iniciar"
        message={error ?? 'Tente novamente em instantes.'}
        onRetry={() => void refresh()}
      />
      <Button variant="ghost" type="button" onClick={() => void signOut({ redirectUrl: '/login' })}>
        Sair desta conta
      </Button>
    </main>
  );
}
