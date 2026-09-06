import React from 'react';
import { Stack } from 'expo-router';

export const unstable_settings = {
  initialRouteName: 'page',
};

export default function LibraryLayout() {
  return (
    <Stack
      initialRouteName="page"
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="page" />
      <Stack.Screen
        name="create-post"
        options={{
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: '#F7F3F1' },
        }}
      />
    </Stack>
  );
}
