import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ClerkProvider } from '@clerk/clerk-expo';
import { tokenCache } from '@clerk/clerk-expo/token-cache';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ErrorBoundaryProps, Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import '@/app/globals.css';
import useFont from '@/hooks/useFont';
import { LoveThemeProvider } from '@/theme/LoveThemeProvider';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
    },
  },
});

export default function RootLayout() {
  useFont();

  return (
    <GestureHandlerRootView style={styles.root}>
      <ClerkProvider tokenCache={tokenCache}>
        <QueryClientProvider client={queryClient}>
          <LoveThemeProvider>
            <Stack
              screenOptions={{
                animation: 'none',
                contentStyle: styles.screen,
                headerShown: false,
              }}
            />
          </LoveThemeProvider>
        </QueryClientProvider>
      </ClerkProvider>
    </GestureHandlerRootView>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.errorScreen}>
      <Text style={styles.errorTitle}>Tivemos um problema ao carregar</Text>
      <Text style={styles.errorDescription}>Tente novamente para continuar.</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
      >
        <Text style={styles.retryText}>Tentar novamente</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  screen: {
    backgroundColor: '#F7F3F1',
  },
  errorScreen: {
    alignItems: 'center',
    backgroundColor: '#F7F3F1',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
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
    marginTop: 8,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: '#7A3148',
    borderRadius: 18,
    justifyContent: 'center',
    marginTop: 22,
    minHeight: 48,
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
