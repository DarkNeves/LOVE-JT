import { useSignIn } from '@clerk/clerk-react';
import { ArrowLeft, KeyRound, Mail } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Brand } from '../../components/common/Brand';
import { Button } from '../../components/common/Button';
import { PageTransition } from '../../components/motion/LoveMotion';

type RecoveryStep = 'email' | 'reset';

export function PasswordRecoveryPage() {
  const { isLoaded, signIn, setActive } = useSignIn();
  const navigate = useNavigate();
  const [step, setStep] = useState<RecoveryStep>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!isLoaded || !signIn || !email.trim()) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await signIn.create({
        identifier: email.trim(),
        strategy: 'reset_password_email_code'
      });
      setStep('reset');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível enviar o código.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!isLoaded || !signIn || !setActive || !code.trim() || !password) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const result = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code: code.trim(),
        password
      });
      if (result.status === 'complete' && result.createdSessionId) {
        await setActive({ session: result.createdSessionId });
        navigate('/', { replace: true });
        return;
      }
      if (result.status === 'needs_second_factor') {
        navigate('/login', { replace: true });
        return;
      }
      setError('Ainda falta uma etapa de verificação. Volte para entrar e concluir.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar a senha.');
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
            {step === 'email' ? <Mail /> : <KeyRound />}
          </span>
          <p className="eyebrow">RECUPERAR ACESSO</p>
          <h1>{step === 'email' ? 'Vamos encontrar sua conta' : 'Crie uma nova senha'}</h1>
          <p>
            {step === 'email'
              ? 'Enviaremos um código de verificação para o seu e-mail.'
              : `Digite o código enviado para ${email}.`}
          </p>
          <form className="form-stack" onSubmit={step === 'email' ? requestCode : resetPassword}>
            {step === 'email' ? (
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
                  <span>Código</span>
                  <input
                    inputMode="numeric"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    autoComplete="one-time-code"
                    required
                  />
                </label>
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
              </>
            )}
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <Button fullWidth type="submit" isLoading={isSubmitting}>
              {step === 'email' ? 'Enviar código' : 'Atualizar senha'}
            </Button>
          </form>
          {step === 'reset' ? (
            <button className="text-button" type="button" onClick={() => setStep('email')}>
              Usar outro e-mail
            </button>
          ) : null}
          <Link className="back-link" to="/login">
            <ArrowLeft size={16} /> Voltar para entrar
          </Link>
        </section>
      </main>
    </PageTransition>
  );
}
