import { Heart, Mail } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { PageTransition } from '../../components/motion/LoveMotion';
import { supabase } from '../../services/supabase';

function authErrorMessage(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (normalized.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar.';
  if (normalized.includes('user already registered')) return 'Já existe uma conta com este e-mail.';
  if (normalized.includes('password')) return 'Use uma senha com pelo menos 8 caracteres.';
  return 'Não foi possível continuar. Confira os dados e tente novamente.';
}

export function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      if (mode === 'sign-in') {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) throw signInError;
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: name.trim() },
          emailRedirectTo: `${window.location.origin}/`
        }
      });
      if (signUpError) throw signUpError;
      if (!data.session) setConfirmationEmail(email.trim());
    } catch (reason) {
      setError(authErrorMessage(reason instanceof Error ? reason.message : ''));
    } finally {
      setIsSubmitting(false);
    }
  };

  const returnToSignIn = () => {
    setConfirmationEmail(null);
    setError(null);
    setPassword('');
    navigate('/login', { replace: true });
  };

  return (
    <PageTransition>
      <main className="auth-layout">
        <section className="auth-intro" aria-labelledby="auth-heading">
          <Brand />
          <div>
            <p className="eyebrow">UM ESPAÇO SÓ DE VOCÊS</p>
            <h1 id="auth-heading">
              {mode === 'sign-in' ? 'Que bom ter você aqui.' : 'Comece a guardar a história de vocês.'}
            </h1>
            <p>Memórias, planos e pequenos recados compartilhados com quem faz parte da sua vida.</p>
          </div>
          {mode === 'sign-in' ? <Link className="auth-help-link" to="/forgot-password">Esqueci minha senha</Link> : null}
        </section>
        <section className="auth-panel" aria-label={mode === 'sign-in' ? 'Entrar' : 'Criar conta'}>
          <div className="auth-card">
            {confirmationEmail ? (
              <div className="auth-confirmation" role="status">
                <span aria-hidden="true"><Mail /></span>
                <p className="eyebrow">CONFIRME SEU E-MAIL</p>
                <h2>Confira sua caixa de entrada</h2>
                <p>Enviamos um link de confirmação para {confirmationEmail}. Depois de confirmar, volte para entrar.</p>
                <Button fullWidth type="button" variant="secondary" onClick={returnToSignIn}>Voltar para entrar</Button>
              </div>
            ) : (
              <>
                <header className="auth-card__header">
                  <span aria-hidden="true"><Heart fill="currentColor" /></span>
                  <h2>{mode === 'sign-in' ? 'Entrar no Love JT' : 'Criar conta'}</h2>
                  <p>{mode === 'sign-in' ? 'Acesse o espaço compartilhado de vocês.' : 'Seu perfil será concluído na próxima etapa.'}</p>
                </header>
                <form className="form-stack" onSubmit={submit}>
                  {mode === 'sign-up' ? (
                    <label className="field">
                      <span>Nome</span>
                      <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} required />
                    </label>
                  ) : null}
                  <label className="field">
                    <span>E-mail</span>
                    <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
                  </label>
                  <label className="field">
                    <span>Senha</span>
                    <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} minLength={8} required />
                  </label>
                  {mode === 'sign-in' ? <Link className="auth-form-link" to="/forgot-password">Esqueci minha senha</Link> : null}
                  {error ? <p className="form-error" role="alert">{error}</p> : null}
                  <Button fullWidth type="submit" isLoading={isSubmitting}>Continuar</Button>
                </form>
                <p className="auth-switch">
                  {mode === 'sign-in' ? 'Ainda não tem uma conta? ' : 'Já tem uma conta? '}
                  <Link to={mode === 'sign-in' ? '/signup' : '/login'}>{mode === 'sign-in' ? 'Criar conta' : 'Entrar'}</Link>
                </p>
              </>
            )}
          </div>
        </section>
      </main>
    </PageTransition>
  );
}
