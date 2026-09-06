import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';

import images from '@/constants/images';
import type { FetchRoomResponse } from '@/types/rooms';
import type { FetchedUserResponse } from '@/types/users';

type BootstrapPhase =
  | 'booting'
  | 'auth_ready'
  | 'resolving_account'
  | 'navigating'
  | 'error';

type BootstrapDestination =
  | '/(auth)/signin'
  | '/(onboard)/onboarding-flow'
  | '/(onboard)/join-room'
  | '/(tabs)/home';

function hasValidDate(value?: string) {
  return Boolean(value?.trim() && !Number.isNaN(new Date(value).getTime()));
}

function isProfileComplete(user: FetchedUserResponse | null) {
  return Boolean(user?.username?.trim() && hasValidDate(user.birthdate));
}

function isValidSharedRoom(room: FetchRoomResponse | null, userId: string) {
  if (!room?.room_id?.trim() || room.filled !== true) return false;
  const members = [room.user_1, room.user_2].filter(
    (member): member is string => typeof member === 'string' && member.trim().length > 0,
  );
  return members.length === 2 && members.includes(userId);
}

const phaseCopy: Record<Exclude<BootstrapPhase, 'error'>, string> = {
  booting: 'Carregando...',
  auth_ready: 'Confirmando seu acesso...',
  resolving_account: 'Preparando seu cantinho...',
  navigating: 'Abrindo o Love JT...',
};

export default function AppEntryScreen() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const router = useRouter();
  const [phase, setPhase] = useState<BootstrapPhase>('booting');
  const [retryCycle, setRetryCycle] = useState(0);
  const resolutionCycleRef = useRef(0);
  const navigationCycleKeyRef = useRef('');
  const navigationTargetRef = useRef<BootstrapDestination | null>(null);

  useEffect(() => {
    let isActive = true;
    const resolutionCycle = ++resolutionCycleRef.current;
    const navigationCycleKey = `${isLoaded}:${Boolean(isSignedIn)}:${userId ?? ''}:${retryCycle}`;
    if (navigationCycleKeyRef.current !== navigationCycleKey) {
      navigationCycleKeyRef.current = navigationCycleKey;
      navigationTargetRef.current = null;
    }

    if (navigationTargetRef.current) {
      setPhase('navigating');
      return () => {
        isActive = false;
      };
    }

    const replaceOnce = (destination: BootstrapDestination) => {
      if (
        !isActive ||
        resolutionCycleRef.current !== resolutionCycle ||
        navigationTargetRef.current
      ) {
        return;
      }

      navigationTargetRef.current = destination;
      setPhase('navigating');
      router.replace(destination);
    };

    if (!isLoaded) {
      setPhase('booting');
      return () => {
        isActive = false;
      };
    }

    setPhase('auth_ready');

    if (!isSignedIn || !userId) {
      replaceOnce('/(auth)/signin');
      return () => {
        isActive = false;
      };
    }

    setPhase('resolving_account');

    const resolveAccount = async () => {
      try {
        const [{ fetchUserIfExists }, { fetchRoomIfExists }] = await Promise.all([
          import('@/apis/user'),
          import('@/apis/room'),
        ]);
        const user = await fetchUserIfExists(userId);
        if (!isActive || resolutionCycleRef.current !== resolutionCycle) return;

        if (!isProfileComplete(user)) {
          replaceOnce('/(onboard)/onboarding-flow');
          return;
        }

        const room = await fetchRoomIfExists({ user_id: userId });
        if (!isActive || resolutionCycleRef.current !== resolutionCycle) return;

        replaceOnce(
          isValidSharedRoom(room, userId) ? '/(tabs)/home' : '/(onboard)/join-room',
        );
      } catch {
        if (!isActive || resolutionCycleRef.current !== resolutionCycle) return;
        navigationTargetRef.current = null;
        setPhase('error');
      }
    };

    void resolveAccount();

    return () => {
      isActive = false;
    };
  }, [isLoaded, isSignedIn, retryCycle, router, userId]);

  const retry = useCallback(() => {
    navigationTargetRef.current = null;
    setPhase(isLoaded ? 'auth_ready' : 'booting');
    setRetryCycle((current) => current + 1);
  }, [isLoaded]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <Image resizeMode="contain" source={images.logo} style={styles.logo} />

        {phase === 'error' ? (
          <>
            <Text style={styles.errorTitle}>Tivemos um problema ao carregar</Text>
            <Text style={styles.errorDescription}>
              Verifique sua conexão e tente novamente.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={retry}
              style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>Tentar novamente</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color="#7A3148" size="small" />
            <Text style={styles.loadingText}>{phaseCopy[phase]}</Text>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F7F3F1',
    flex: 1,
  },
  content: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  logo: {
    height: 68,
    marginBottom: 24,
    width: 146,
  },
  loadingText: {
    color: '#765F67',
    fontSize: 14,
    marginTop: 14,
    textAlign: 'center',
  },
  errorTitle: {
    color: '#4A3039',
    fontSize: 21,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorDescription: {
    color: '#806E73',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    textAlign: 'center',
  },
  retryButton: {
    alignItems: 'center',
    backgroundColor: '#7A3148',
    borderRadius: 18,
    justifyContent: 'center',
    marginTop: 22,
    minHeight: 50,
    paddingHorizontal: 24,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
});
