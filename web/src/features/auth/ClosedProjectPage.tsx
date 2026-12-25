import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { supabase } from '../../services/supabase';
import { privateEntryPath } from './privateEntryPath';

export function ClosedProjectPage({ hasSession }: { hasSession: boolean }) {
  const navigate = useNavigate();
  const [isSwitching, setIsSwitching] = useState(false);
  const [error, setError] = useState(false);

  const enter = async () => {
    setError(false);
    if (hasSession) {
      setIsSwitching(true);
      try {
        const result = await supabase.auth.signOut({ scope: 'local' });
        if (result.error) throw result.error;
      } catch {
        setError(true);
        return;
      } finally {
        setIsSwitching(false);
      }
    }
    navigate(privateEntryPath);
  };

  return (
    <main className="center-screen bootstrap-screen" aria-labelledby="closed-project-heading">
      <Brand />
      <section className="auth-card">
        <header className="auth-card__header">
          <span aria-hidden="true">😔</span>
          <h1 id="closed-project-heading">Este projeto foi encerrado</h1>
          <p>Obrigado por fazer parte dele enquanto esteve no ar.</p>
        </header>
        {error ? <p className="form-error" role="alert">Não foi possível trocar de conta. Tente novamente.</p> : null}
        <Button type="button" variant="ghost" isLoading={isSwitching} onClick={() => void enter()}>
          Acesso reservado
        </Button>
      </section>
    </main>
  );
}
