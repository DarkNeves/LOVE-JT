import React, { ReactNode } from 'react';
import { StyleProp, ViewStyle } from 'react-native';

interface TabScreenMotionProps {
  children: ReactNode;
  variant?: 'tab' | 'sheet';
}

export function TabScreenMotion({ children }: TabScreenMotionProps) {
  return <>{children}</>;
}

interface EntranceMotionProps {
  children: ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}

export function EntranceMotion({ children }: EntranceMotionProps) {
  return <>{children}</>;
}
