import { Heart } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { PageTransition } from '../../components/motion/LoveMotion';
import { supabase } from '../../services/supabase';
import { privateRecoveryPath } from './privateEntryPath';

export function AuthPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) {
        setError(signInError.code === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar. Tente novamente.');
      }
    } catch {
      setError('Não foi possível entrar. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <main className="auth-layout">
        <section className="auth-intro" aria-labelledby="auth-heading">
          <Brand />
          <div>
            <h1 id="auth-heading">Acesso reservado</h1>
            <p>Entre com a conta autorizada para acessar o Love JT.</p>
          </div>
          <Link className="auth-help-link" to="/">Voltar</Link>
        </section>
        <section className="auth-panel" aria-label="Entrar">
          <div className="auth-card">
            <header className="auth-card__header">
              <span aria-hidden="true"><Heart fill="currentColor" /></span>
              <h2>Entrar no Love JT</h2>
            </header>
            <form className="form-stack" onSubmit={submit}>
              <label className="field">
                <span>E-mail</span>
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
              </label>
              <label className="field">
                <span>Senha</span>
                <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
              </label>
              <Link className="auth-form-link" to={privateRecoveryPath}>Esqueci minha senha</Link>
              {error ? <p className="form-error" role="alert">{error}</p> : null}
              <Button fullWidth type="submit" isLoading={isSubmitting}>Entrar</Button>
            </form>
          </div>
        </section>
      </main>
    </PageTransition>
  );
}
