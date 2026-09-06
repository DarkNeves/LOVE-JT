import React from 'react';
import { Stack } from 'expo-router';

export default function AuthRoutesLayout() {
  return (
    <Stack
      screenOptions={{
        animation: 'none',
        contentStyle: { backgroundColor: '#F7F3F1' },
        headerShown: false,
      }}
    />
  );
}
