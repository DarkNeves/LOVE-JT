import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useSignIn } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';

import {
  AuthButton,
  AuthField,
  AuthLink,
  StableAuthScreen,
} from '@/components/StableAuthScreen';

type ResetStep = 'request' | 'reset';

export default function ForgotPasswordScreen() {
  const { isLoaded, setActive, signIn } = useSignIn();
  const router = useRouter();
  const [step, setStep] = useState<ResetStep>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sendCode = async () => {
    if (!isLoaded || !signIn || isSubmitting || !email.trim()) {
      if (!email.trim()) setError('Informe seu e-mail.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await signIn.create({
        identifier: email.trim(),
        strategy: 'reset_password_email_code',
      });
      setStep('reset');
    } catch {
      setError('Não foi possível enviar o código. Confira o e-mail e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPassword = async () => {
    if (!isLoaded || !signIn || !setActive || isSubmitting || !code.trim() || !newPassword) {
      if (!code.trim() || !newPassword) setError('Preencha o código e a nova senha.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const result = await signIn.attemptFirstFactor({
        code: code.trim(),
        password: newPassword,
        strategy: 'reset_password_email_code',
      });

      if (result.status === 'complete' && result.createdSessionId) {
        await setActive({ session: result.createdSessionId });
        router.replace('/');
        return;
      }

      if (result.status === 'needs_second_factor') {
        router.replace('/(auth)/signin');
        return;
      }

      throw new Error('Incomplete password reset');
    } catch {
      setError('Não foi possível redefinir a senha. Confira o código e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isRequestStep = step === 'request';

  return (
    <StableAuthScreen
      subtitle={
        isRequestStep
          ? 'Informe seu e-mail para receber um código de recuperação.'
          : 'Digite o código recebido e escolha uma nova senha.'
      }
      title="Redefinir senha"
    >
      {isRequestStep ? (
        <AuthField
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          label="E-mail"
          onChangeText={setEmail}
          onSubmitEditing={() => void sendCode()}
          placeholder="seu@email.com"
          returnKeyType="done"
          value={email}
        />
      ) : (
        <>
          <AuthField
            autoCapitalize="none"
            autoComplete="one-time-code"
            keyboardType="number-pad"
            label="Código de verificação"
            onChangeText={setCode}
            placeholder="Digite o código recebido"
            returnKeyType="next"
            value={code}
          />
          <AuthField
            autoCapitalize="none"
            autoComplete="new-password"
            label="Nova senha"
            onChangeText={setNewPassword}
            onSubmitEditing={() => void resetPassword()}
            placeholder="Crie uma nova senha"
            returnKeyType="done"
            secureTextEntry
            value={newPassword}
          />
        </>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <AuthButton
        disabled={!isLoaded}
        label={isRequestStep ? 'Enviar código' : 'Redefinir senha'}
        loading={isSubmitting}
        onPress={() => void (isRequestStep ? sendCode() : resetPassword())}
      />
      <AuthLink
        label="Voltar para entrar"
        onPress={() => router.replace('/(auth)/signin')}
      />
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
});
