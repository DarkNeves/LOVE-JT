import React, { ReactElement } from 'react';
import { Href, useRouter } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

type MainTabName = 'home' | 'library' | 'add' | 'calendar' | 'profile';

const MAIN_TABS: ReadonlyArray<{ name: MainTabName; href: Href }> = [
  { name: 'home', href: '/(tabs)/home' },
  { name: 'library', href: '/(tabs)/library/page' },
  { name: 'add', href: '/(tabs)/add' },
  { name: 'calendar', href: '/(tabs)/calendar' },
  { name: 'profile', href: '/(tabs)/profile' },
];

interface MainTabSwipeProps {
  children: ReactElement;
  tab: MainTabName;
}

export function MainTabSwipe({ children, tab }: MainTabSwipeProps) {
  const router = useRouter();
  const currentIndex = MAIN_TABS.findIndex((item) => item.name === tab);
  const swipeGesture = Gesture.Pan()
    .activeOffsetX([-28, 28])
    .failOffsetY([-18, 18])
    .runOnJS(true)
    .onEnd(({ translationX, velocityX }) => {
      const direction =
        translationX <= -64 || velocityX <= -600
          ? 1
          : translationX >= 64 || velocityX >= 600
            ? -1
            : 0;
      const nextTab = MAIN_TABS[currentIndex + direction];
      if (direction !== 0 && nextTab) router.navigate(nextTab.href);
    });

  return <GestureDetector gesture={swipeGesture}>{children}</GestureDetector>;
}
