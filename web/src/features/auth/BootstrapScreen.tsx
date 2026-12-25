import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { LoveLoadingExperience, type LoveBootPhase } from '../../components/common/LoveLoadingExperience';
import { ErrorState } from '../../components/common/PageStatus';
import { useSessionBootstrap } from './SessionBootstrapProvider';
import { useSupabaseAuth } from './SupabaseAuthProvider';

export function BootstrapScreen({ phase, isExiting = false }: { phase: LoveBootPhase; isExiting?: boolean }) {
  return <LoveLoadingExperience phase={phase} isExiting={isExiting} />;
}

export function BootstrapErrorScreen({ message }: { message?: string } = {}) {
  const { error, refresh } = useSessionBootstrap();
  const { signOut } = useSupabaseAuth();
  return (
    <main className="center-screen bootstrap-screen">
      <Brand />
      <ErrorState
        title="O Love JT não conseguiu iniciar"
        message={message ?? error ?? 'Tente novamente em instantes.'}
        onRetry={() => void refresh()}
      />
      <Button variant="ghost" type="button" onClick={() => void signOut()}>
        Sair desta conta
      </Button>
    </main>
  );
}
