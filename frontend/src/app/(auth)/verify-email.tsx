import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSignUp } from '@clerk/clerk-expo';
import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  AuthButton,
  AuthField,
  AuthLink,
  StableAuthScreen,
} from '@/components/StableAuthScreen';

interface PendingAccount {
  email: string;
  sessionId: string;
  userId: string;
}

export default function VerifyEmailScreen() {
  const params = useLocalSearchParams<{ emailAddress?: string | string[] }>();
  const email = Array.isArray(params.emailAddress)
    ? params.emailAddress[0] ?? ''
    : params.emailAddress ?? '';
  const { isLoaded, setActive, signUp } = useSignUp();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [pendingAccount, setPendingAccount] = useState<PendingAccount | null>(null);
  const [error, setError] = useState<string | null>(
    email ? null : 'Não encontramos o e-mail do cadastro. Volte e tente novamente.',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const finishAccountCreation = async (account: PendingAccount) => {
    if (!setActive) throw new Error('Clerk is not ready');
    const { createUser } = await import('@/apis/user');
    await createUser({ email: account.email, user_id: account.userId });
    await setActive({ session: account.sessionId });
    router.replace('/');
  };

  const verify = async () => {
    if (!isLoaded || !signUp || isSubmitting || (!pendingAccount && !code.trim())) return;

    setError(null);
    setIsSubmitting(true);
    let accountToProvision = pendingAccount;
    try {
      if (accountToProvision) {
        await finishAccountCreation(accountToProvision);
        return;
      }

      const result = await signUp.attemptEmailAddressVerification({ code: code.trim() });
      if (result.status !== 'complete' || !result.createdSessionId || !result.createdUserId) {
        throw new Error('Incomplete Clerk verification');
      }

      accountToProvision = {
        email,
        sessionId: result.createdSessionId,
        userId: result.createdUserId,
      };
      setPendingAccount(accountToProvision);
      await finishAccountCreation(accountToProvision);
    } catch {
      setError(
        accountToProvision
          ? 'Sua conta foi verificada, mas não conseguimos concluir o cadastro. Tente novamente.'
          : 'Código inválido ou expirado. Confira e tente novamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const resend = async () => {
    if (!isLoaded || !signUp || isResending || pendingAccount) return;

    setError(null);
    setIsResending(true);
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
    } catch {
      setError('Não foi possível reenviar o código. Tente novamente.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <StableAuthScreen
      subtitle={email ? `Digite o código enviado para ${email}.` : 'Confirme seu e-mail.'}
      title="Verificar e-mail"
    >
      {!pendingAccount ? (
        <AuthField
          autoCapitalize="none"
          autoComplete="one-time-code"
          keyboardType="number-pad"
          label="Código de verificação"
          onChangeText={setCode}
          onSubmitEditing={() => void verify()}
          placeholder="Digite o código recebido"
          returnKeyType="done"
          value={code}
        />
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <AuthButton
        disabled={!isLoaded || !email}
        label={pendingAccount ? 'Tentar novamente' : 'Verificar'}
        loading={isSubmitting}
        onPress={() => void verify()}
      />

      <View style={styles.links}>
        {!pendingAccount ? (
          <AuthLink
            label={isResending ? 'Reenviando código...' : 'Reenviar código'}
            onPress={() => void resend()}
          />
        ) : null}
        <AuthLink
          label="Voltar ao cadastro"
          onPress={() => router.replace('/(auth)/signup')}
        />
      </View>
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
