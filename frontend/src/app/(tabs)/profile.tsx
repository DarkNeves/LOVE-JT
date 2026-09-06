import React from 'react';
import { View } from 'react-native';

import { TabScreenMotion } from '@/components/motion/LoveMotion';
import { MainTabSwipe } from '@/components/navigation/MainTabSwipe';
import Profile from '@/screens/Profile';

export default function ProfileTab() {
  return (
    <TabScreenMotion>
      <MainTabSwipe tab="profile">
        <View style={{ flex: 1 }}>
          <Profile />
        </View>
      </MainTabSwipe>
    </TabScreenMotion>
  );
}
