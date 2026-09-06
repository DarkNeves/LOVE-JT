import { SignIn, SignUp } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';

import { Brand } from '../../components/common/Brand';
import { PageTransition } from '../../components/motion/LoveMotion';

const clerkAppearance = {
  variables: {
    colorPrimary: '#7A3148',
    colorBackground: '#FFFDFC',
    colorText: '#382D30',
    colorInputBackground: '#FFFFFF',
    colorInputText: '#382D30',
    borderRadius: '16px',
    fontFamily: 'Poppins, system-ui, sans-serif'
  },
  elements: {
    cardBox: 'clerk-card-box',
    card: 'clerk-card',
    headerTitle: 'clerk-title',
    headerSubtitle: 'clerk-subtitle',
    formButtonPrimary: 'clerk-primary-button',
    footerActionLink: 'clerk-link'
  }
} as const;

export function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  return (
    <PageTransition>
      <main className="auth-layout">
        <section className="auth-intro" aria-labelledby="auth-heading">
          <Brand />
          <div>
            <p className="eyebrow">UM ESPAÇO SÓ DE VOCÊS</p>
            <h1 id="auth-heading">
              {mode === 'sign-in' ? 'Que bom ter você de volta.' : 'Comece a guardar a história de vocês.'}
            </h1>
            <p>Memórias, planos e pequenos recados compartilhados com quem faz parte da sua vida.</p>
          </div>
          {mode === 'sign-in' ? (
            <Link className="auth-help-link" to="/forgot-password">
              Esqueci minha senha
            </Link>
          ) : null}
        </section>
        <section className="auth-clerk" aria-label={mode === 'sign-in' ? 'Entrar' : 'Criar conta'}>
          {mode === 'sign-in' ? (
            <SignIn
              routing="path"
              path="/login"
              signUpUrl="/signup"
              forceRedirectUrl="/"
              appearance={clerkAppearance}
            />
          ) : (
            <SignUp
              routing="path"
              path="/signup"
              signInUrl="/login"
              forceRedirectUrl="/"
              appearance={clerkAppearance}
            />
          )}
        </section>
      </main>
    </PageTransition>
  );
}
