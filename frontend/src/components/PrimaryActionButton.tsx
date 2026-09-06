import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useLoveTheme } from '@/theme/LoveThemeProvider';

interface PrimaryActionButtonProps {
  accessibilityLabel: string;
  compact?: boolean;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  loading?: boolean;
  loadingLabel?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

export function PrimaryActionButton({
  accessibilityLabel,
  compact = false,
  disabled = false,
  icon = 'checkmark',
  label,
  loading = false,
  loadingLabel = 'Salvando…',
  onPress,
  style,
}: PrimaryActionButtonProps) {
  const { accent } = useLoveTheme();
  const isDisabled = disabled || loading;
  const surfaceStyle = loading
    ? { backgroundColor: accent.primaryPressed, borderColor: accent.primaryPressed }
    : disabled
    ? { backgroundColor: accent.primaryMuted, borderColor: accent.primaryMuted }
    : { backgroundColor: accent.primary, borderColor: accent.primaryBorder };

  return (
    <TouchableOpacity
      activeOpacity={0.82}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={[
        styles.button,
        compact && styles.compactButton,
        style,
        surfaceStyle,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={accent.onPrimary} size="small" />
      ) : (
        <Ionicons name={icon} size={compact ? 17 : 19} color={accent.onPrimary} />
      )}
      <Text style={[styles.label, { color: accent.onPrimary }, compact && styles.compactLabel]}>
        {loading ? loadingLabel : label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 54,
  },
  compactButton: {
    borderRadius: 15,
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 8,
  },
  label: {
    fontFamily: 'Poppins-SemiBold',
    fontSize: 14,
  },
  compactLabel: {
    fontSize: 11,
  },
});
