import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSignIn } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';

import {
  AuthButton,
  AuthField,
  AuthLink,
  StableAuthScreen,
} from '@/components/StableAuthScreen';

type SignInStep = 'credentials' | 'first-factor' | 'second-factor' | 'new-password';
type SecondFactorStrategy = 'phone_code' | 'totp' | 'backup_code';

export default function SignInScreen() {
  const { isLoaded, setActive, signIn } = useSignIn();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<SignInStep>('credentials');
  const [secondFactorStrategy, setSecondFactorStrategy] =
    useState<SecondFactorStrategy | null>(null);
  const [factorHint, setFactorHint] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activateSession = async (sessionId?: string | null) => {
    if (!setActive || !sessionId) throw new Error('Missing Clerk session');
    await setActive({ session: sessionId });
    router.replace('/');
  };

  const prepareSecondFactor = async (attempt: any) => {
    if (!signIn) throw new Error('Clerk is not ready');
    const factors = Array.isArray(attempt.supportedSecondFactors)
      ? attempt.supportedSecondFactors
      : [];
    const factor =
      factors.find((candidate: any) => candidate.strategy === 'phone_code') ??
      factors.find((candidate: any) => candidate.strategy === 'totp') ??
      factors.find((candidate: any) => candidate.strategy === 'backup_code');

    if (!factor) {
      throw new Error('Unsupported second factor');
    }

    if (factor.strategy === 'phone_code') {
      await signIn.prepareSecondFactor({
        phoneNumberId: factor.phoneNumberId,
        strategy: 'phone_code',
      } as any);
      setFactorHint(
        factor.safeIdentifier
          ? `Digite o código enviado para ${factor.safeIdentifier}.`
          : 'Digite o código enviado para seu telefone.',
      );
    } else if (factor.strategy === 'totp') {
      setFactorHint('Digite o código do seu aplicativo autenticador.');
    } else {
      setFactorHint('Digite um dos seus códigos de recuperação.');
    }

    setSecondFactorStrategy(factor.strategy as SecondFactorStrategy);
    setCode('');
    setStep('second-factor');
  };

  const handleSignInResult = async (result: any) => {
    if (!signIn) throw new Error('Clerk is not ready');
    if (result.status === 'complete') {
      await activateSession(result.createdSessionId);
      return;
    }

    if (result.status === 'needs_second_factor') {
      await prepareSecondFactor(result);
      return;
    }

    if (result.status === 'needs_first_factor') {
      const emailFactor = result.supportedFirstFactors?.find(
        (factor: any) => factor.strategy === 'email_code',
      );
      if (!emailFactor) throw new Error('Unsupported first factor');

      await signIn.prepareFirstFactor({
        emailAddressId: emailFactor.emailAddressId,
        strategy: 'email_code',
      } as any);
      setFactorHint(
        emailFactor.safeIdentifier
          ? `Digite o código enviado para ${emailFactor.safeIdentifier}.`
          : 'Digite o código enviado para seu e-mail.',
      );
      setCode('');
      setStep('first-factor');
      return;
    }

    if (result.status === 'needs_new_password') {
      setNewPassword('');
      setStep('new-password');
      return;
    }

    throw new Error('Incomplete Clerk sign-in');
  };

  const submitCredentials = async () => {
    if (!isLoaded || !signIn || isSubmitting) return;
    if (!email.trim() || !password) {
      setError('Preencha o e-mail e a senha.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const result = await signIn.create({
        identifier: email.trim(),
        password,
      });
      await handleSignInResult(result);
    } catch {
      setError('Não foi possível entrar. Confira seus dados e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitVerification = async () => {
    if (!isLoaded || !signIn || isSubmitting || !code.trim()) return;

    setError(null);
    setIsSubmitting(true);
    try {
      const result =
        step === 'first-factor'
          ? await signIn.attemptFirstFactor({ strategy: 'email_code', code: code.trim() } as any)
          : await signIn.attemptSecondFactor({
              strategy: secondFactorStrategy,
              code: code.trim(),
            } as any);
      await handleSignInResult(result);
    } catch {
      setError('Código inválido ou expirado. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitNewPassword = async () => {
    if (!isLoaded || !signIn || isSubmitting || !newPassword) return;

    setError(null);
    setIsSubmitting(true);
    try {
      const result = await signIn.resetPassword({ password: newPassword });
      await handleSignInResult(result);
    } catch {
      setError('Não foi possível definir a nova senha. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const returnToCredentials = () => {
    setStep('credentials');
    setCode('');
    setNewPassword('');
    setSecondFactorStrategy(null);
    setFactorHint('');
    setError(null);
  };

  const isCredentialsStep = step === 'credentials';
  const title = isCredentialsStep ? 'Bem-vindo de volta' : 'Confirmar acesso';
  const subtitle = isCredentialsStep
    ? 'Entre para continuar a história de vocês.'
    : factorHint || 'Conclua a verificação solicitada para entrar.';

  return (
    <StableAuthScreen subtitle={subtitle} title={title}>
      {isCredentialsStep ? (
        <>
          <AuthField
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            label="E-mail"
            onChangeText={setEmail}
            placeholder="seu@email.com"
            returnKeyType="next"
            value={email}
          />
          <AuthField
            autoCapitalize="none"
            autoComplete="current-password"
            label="Senha"
            onChangeText={setPassword}
            onSubmitEditing={() => void submitCredentials()}
            placeholder="Sua senha"
            returnKeyType="done"
            secureTextEntry
            value={password}
          />
        </>
      ) : step === 'new-password' ? (
        <AuthField
          autoCapitalize="none"
          autoComplete="new-password"
          label="Nova senha"
          onChangeText={setNewPassword}
          onSubmitEditing={() => void submitNewPassword()}
          placeholder="Crie uma nova senha"
          returnKeyType="done"
          secureTextEntry
          value={newPassword}
        />
      ) : (
        <AuthField
          autoCapitalize="none"
          autoComplete="one-time-code"
          keyboardType={secondFactorStrategy === 'backup_code' ? 'default' : 'number-pad'}
          label="Código de verificação"
          onChangeText={setCode}
          onSubmitEditing={() => void submitVerification()}
          placeholder="Digite o código"
          returnKeyType="done"
          value={code}
        />
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <AuthButton
        disabled={!isLoaded}
        label={
          isCredentialsStep ? 'Entrar' : step === 'new-password' ? 'Salvar senha' : 'Verificar'
        }
        loading={isSubmitting}
        onPress={() => {
          if (isCredentialsStep) void submitCredentials();
          else if (step === 'new-password') void submitNewPassword();
          else void submitVerification();
        }}
      />

      {isCredentialsStep ? (
        <View style={styles.links}>
          <AuthLink
            label="Esqueceu a senha?"
            onPress={() => router.push('/(auth)/forgot-password')}
          />
          <AuthLink
            label="Ainda não tem uma conta? Cadastre-se"
            onPress={() => router.push('/(auth)/signup')}
          />
        </View>
      ) : (
        <AuthLink label="Voltar para entrar" onPress={returnToCredentials} />
      )}
    </StableAuthScreen>
  );
}

const styles = StyleSheet.create({
  error: {
    color: '#A0445E',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
    textAlign: 'center',
  },
  links: {
    marginTop: 5,
  },
});
