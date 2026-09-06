import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { FetchedUserResponse } from '@/types/users';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

interface HomeHeaderProps {
  user: FetchedUserResponse | null;
  partner: FetchedUserResponse | null;
  onProfilePress: () => void;
}

function Avatar({ uri }: { uri?: string }) {
  const { accent } = useLoveTheme();
  const [imageFailed, setImageFailed] = useState(false);
  const normalizedUri = uri?.trim();

  useEffect(() => {
    setImageFailed(false);
  }, [normalizedUri]);

  return (
    <View style={[styles.avatar, { backgroundColor: accent.primarySoft }]}>
      {normalizedUri && !imageFailed ? (
        <Image
          onError={() => setImageFailed(true)}
          resizeMode="cover"
          source={{ uri: normalizedUri }}
          style={styles.avatarImage}
        />
      ) : (
        <Ionicons name="person" size={19} color={accent.primary} />
      )}
    </View>
  );
}

export function HomeHeader({ user, onProfilePress }: HomeHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <Text style={styles.brand}>Love JT</Text>

        <TouchableOpacity
          activeOpacity={0.72}
          accessibilityLabel="Abrir perfil"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onProfilePress}
          style={styles.avatarButton}
        >
          <Avatar uri={user?.photo_url} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    minHeight: 66,
    paddingBottom: 8,
    paddingTop: 12,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  brand: {
    color: '#302427',
    fontFamily: 'Poppins-Bold',
    fontSize: 25,
    letterSpacing: -0.4,
    lineHeight: 32,
  },
  avatarButton: {
    alignItems: 'center',
    alignSelf: 'center',
    flexShrink: 0,
    justifyContent: 'center',
    marginRight: 2,
  },
  avatar: {
    alignItems: 'center',
    borderColor: '#FFFDFC',
    borderRadius: 23,
    borderWidth: 2,
    height: 46,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 46,
  },
  avatarImage: {
    height: '100%',
    width: '100%',
  },
});
