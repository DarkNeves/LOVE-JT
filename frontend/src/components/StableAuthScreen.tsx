import React, { type ReactNode, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import images from '@/constants/images';

interface StableAuthScreenProps {
  children: ReactNode;
  subtitle: string;
  title: string;
}

interface AuthFieldProps extends TextInputProps {
  label: string;
}

interface AuthButtonProps {
  disabled?: boolean;
  label: string;
  loading?: boolean;
  onPress: () => void;
}

export function StableAuthScreen({ children, subtitle, title }: StableAuthScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <Image resizeMode="contain" source={images.logo} style={styles.logo} />
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
            <View style={styles.form}>{children}</View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthField({ label, secureTextEntry, style, ...props }: AuthFieldProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const hasPasswordToggle = Boolean(secureTextEntry);

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputShell}>
        <TextInput
          {...props}
          placeholderTextColor="#A9969D"
          secureTextEntry={hasPasswordToggle && !passwordVisible}
          style={[styles.input, hasPasswordToggle && styles.passwordInput, style]}
        />
        {hasPasswordToggle ? (
          <Pressable
            accessibilityLabel={passwordVisible ? 'Ocultar senha' : 'Mostrar senha'}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setPasswordVisible((visible) => !visible)}
            style={styles.passwordButton}
          >
            <Ionicons
              color="#7A5F68"
              name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
              size={21}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function AuthButton({ disabled = false, label, loading = false, onPress }: AuthButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        isDisabled && styles.primaryButtonDisabled,
        pressed && !isDisabled && styles.pressed,
      ]}
    >
      {loading ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

export function AuthLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    backgroundColor: '#F7F3F1',
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  card: {
    alignSelf: 'center',
    backgroundColor: '#FFFDFC',
    borderColor: '#EADDE1',
    borderRadius: 28,
    borderWidth: 1,
    maxWidth: 440,
    paddingHorizontal: 22,
    paddingVertical: 28,
    width: '100%',
  },
  logo: {
    alignSelf: 'center',
    height: 60,
    marginBottom: 15,
    width: 130,
  },
  title: {
    color: '#432E35',
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    color: '#806E74',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
    textAlign: 'center',
  },
  form: {
    marginTop: 24,
  },
  fieldGroup: {
    marginBottom: 15,
    width: '100%',
  },
  label: {
    color: '#57464C',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 7,
    marginLeft: 2,
  },
  inputShell: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DCCBD0',
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 54,
  },
  input: {
    color: '#382A2F',
    flex: 1,
    fontSize: 15,
    minHeight: 52,
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  passwordInput: {
    paddingRight: 4,
  },
  passwordButton: {
    alignItems: 'center',
    height: 50,
    justifyContent: 'center',
    width: 50,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#7A3148',
    borderRadius: 18,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
  },
  primaryButtonDisabled: {
    backgroundColor: '#B997A2',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  linkButton: {
    alignItems: 'center',
    minHeight: 40,
    justifyContent: 'center',
    marginTop: 7,
  },
  linkText: {
    color: '#7A3148',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.76,
  },
});
