import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import React, { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';

import { useLoveTheme } from '@/theme/LoveThemeProvider';

interface FormInputProps extends TextInputProps {
  appearance?: 'legacy' | 'love';
  label?: string;
  borderColor?: string;
}

export default function FormInput({
  appearance = 'legacy',
  label,
  borderColor,
  secureTextEntry,
  ...props
}: FormInputProps) {
  const { accent } = useLoveTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  if (appearance === 'love') {
    const showPasswordToggle = Boolean(secureTextEntry);
    return (
      <View style={styles.loveFieldGroup}>
        {label ? <Text style={styles.loveLabel}>{label}</Text> : null}
        <View
          style={[
            styles.loveInputShell,
            { borderColor: isFocused ? accent.primary : 'rgba(122, 49, 72, 0.16)' },
            isFocused && { backgroundColor: '#FFFFFF', shadowColor: accent.primary },
          ]}
        >
          <TextInput
            {...props}
            onBlur={(event) => {
              setIsFocused(false);
              props.onBlur?.(event);
            }}
            onFocus={(event) => {
              setIsFocused(true);
              props.onFocus?.(event);
            }}
            placeholderTextColor="#AA989E"
            secureTextEntry={showPasswordToggle && !isPasswordVisible}
            style={[styles.loveInput, showPasswordToggle && styles.loveInputWithAction, props.style]}
          />
          {showPasswordToggle ? (
            <Pressable
              accessibilityLabel={isPasswordVisible ? 'Ocultar senha' : 'Mostrar senha'}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setIsPasswordVisible((current) => !current)}
              style={styles.passwordAction}
            >
              <Ionicons
                color={isFocused ? accent.primary : '#9B898F'}
                name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'}
                size={20}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View className="mb-2.5 w-full">
      {label && (
        <Text
          className="text-left mb-2.5 text-base text-black font-bold"
          style={{ fontFamily: 'Poppins-Regular' }}
        >
          {label}
        </Text>
      )}
      <TextInput
        {...props}
        secureTextEntry={secureTextEntry}
        className="text-base border-2 rounded mb-2.5 text-black bg-[#F3EEFF]"
        style={[
          {
            borderColor: borderColor || '#D1D5DB',
            fontFamily: 'Poppins-Regular',
            minHeight: 48,
            paddingHorizontal: 12,
            paddingVertical: 14, // Increased to prevent cutting
            fontSize: 16,
            lineHeight: 20,
            textAlignVertical: 'center',
            includeFontPadding: false, // Android: removes extra font padding
          },
          props.style,
        ]}
        placeholderTextColor="#A1A1AA"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loveFieldGroup: {
    marginBottom: 14,
    width: '100%',
  },
  loveLabel: {
    color: '#57464C',
    fontFamily: 'Poppins-Medium',
    fontSize: 12,
    marginBottom: 7,
    marginLeft: 3,
  },
  loveInputShell: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.68)',
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 54,
    overflow: 'hidden',
    shadowOffset: { height: 4, width: 0 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
  },
  loveInput: {
    color: '#3E3035',
    flex: 1,
    fontFamily: 'Poppins-Regular',
    fontSize: 14,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  loveInputWithAction: {
    paddingRight: 6,
  },
  passwordAction: {
    alignItems: 'center',
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
});
