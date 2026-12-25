import { ArrowLeft, KeyRound, Mail } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { PageTransition } from '../../components/motion/LoveMotion';
import { supabase } from '../../services/supabase';
import { privateEntryPath } from './privateEntryPath';
import { useSupabaseAuth } from './SupabaseAuthProvider';

export function PasswordRecoveryPage() {
  const { session, isPasswordRecovery } = useSupabaseAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReturning, setIsReturning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const isReset = location.pathname === '/reset-password';

  const returnToSignIn = async () => {
    setIsReturning(true);
    setError(null);
    try {
      if (isPasswordRecovery) {
        const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
        if (signOutError) throw signOutError;
      }
      setEmailSent(false);
      setPassword('');
      setPasswordConfirmation('');
      navigate(privateEntryPath, { replace: true });
    } catch {
      setError('Não foi possível voltar para a entrada. Tente novamente.');
    } finally {
      setIsReturning(false);
    }
  };

  const requestCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`
      });
      if (resetError) throw resetError;
      setEmailSent(true);
    } catch {
      setError('Não foi possível enviar o link. Confira o e-mail e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!isPasswordRecovery || !session || !password) return;
    if (password !== passwordConfirmation) {
      setError('As senhas não coincidem.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      navigate('/', { replace: true });
    } catch {
      setError('Não foi possível atualizar a senha. Solicite um novo link e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <main className="auth-recovery center-screen">
        <section className="auth-recovery__card">
          <Brand />
          <span className="auth-recovery__icon" aria-hidden="true">
            {isReset ? <KeyRound /> : <Mail />}
          </span>
          <p className="eyebrow">RECUPERAR ACESSO</p>
          <h1>{isReset ? 'Crie uma nova senha' : 'Vamos encontrar sua conta'}</h1>
          <p>
            {isReset
              ? 'Escolha uma senha segura para voltar ao espaço de vocês.'
              : emailSent
                ? 'Confira seu e-mail e abra o link enviado para continuar.'
                : 'Enviaremos um link seguro para redefinir sua senha.'}
          </p>
          {!emailSent || isReset ? (
            <form className="form-stack" onSubmit={isReset ? resetPassword : requestCode}>
              {!isReset ? (
                <label className="field">
                  <span>E-mail</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                  />
                </label>
              ) : (
                <>
                  <label className="field">
                    <span>Nova senha</span>
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Confirmar nova senha</span>
                    <input
                      type="password"
                      value={passwordConfirmation}
                      onChange={(event) => setPasswordConfirmation(event.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </label>
                </>
              )}
              {error ? <p className="form-error" role="alert">{error}</p> : null}
              <Button fullWidth type="submit" isLoading={isSubmitting} disabled={isReset && !session}>
                {isReset ? 'Atualizar senha' : 'Enviar link'}
              </Button>
              {isReset && !session && !isPasswordRecovery ? (
                <p className="form-error" role="alert">Este link é inválido ou expirou. Solicite um novo link.</p>
              ) : null}
            </form>
          ) : null}
          <button className="back-link" type="button" disabled={isReturning} onClick={() => void returnToSignIn()}>
            <ArrowLeft size={16} /> Voltar para entrar
          </button>
        </section>
      </main>
    </PageTransition>
  );
}
