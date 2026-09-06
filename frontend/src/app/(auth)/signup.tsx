import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useSignUp } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';

import {
  AuthButton,
  AuthField,
  AuthLink,
  StableAuthScreen,
} from '@/components/StableAuthScreen';

export default function SignUpScreen() {
  const { isLoaded, signUp } = useSignUp();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async () => {
    if (!isLoaded || !signUp || isSubmitting) return;
    if (!email.trim() || !password) {
      setError('Preencha o e-mail e crie uma senha.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await signUp.create({
        emailAddress: email.trim(),
        password,
      });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      router.replace({
        pathname: '/(auth)/verify-email',
        params: { emailAddress: email.trim() },
      });
    } catch {
      setError('Não foi possível criar a conta. Confira os dados e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <StableAuthScreen
      subtitle="Crie seu acesso para começar a guardar a história de vocês."
      title="Criar uma conta"
    >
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
        autoComplete="new-password"
        label="Senha"
        onChangeText={setPassword}
        onSubmitEditing={() => void submit()}
        placeholder="Crie uma senha segura"
        returnKeyType="done"
        secureTextEntry
        value={password}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <AuthButton
        disabled={!isLoaded}
        label="Continuar"
        loading={isSubmitting}
        onPress={() => void submit()}
      />
      <AuthLink
        label="Já tem uma conta? Entrar"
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
