import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { createPost } from '@/apis/posts';
import { PrimaryActionButton } from '@/components/PrimaryActionButton';
import { useSharedRoom } from '@/hooks/useSharedRoom';
import { useLoveTheme } from '@/theme/LoveThemeProvider';
import { uploadToCloudinary } from '@/utils/cloudinaryUpload';

const IMAGE_MEDIA_TYPES: ImagePicker.MediaType[] = ['images'];

export default function CreatePostScreen() {
  const { accent } = useLoveTheme();
  const { userId } = useAuth();
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { roomId, status: roomStatus } = useSharedRoom();
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isMountedRef = useRef(true);
  const isFocusedRef = useRef(false);
  const pickerInFlightRef = useRef(false);
  const publishInFlightRef = useRef(false);
  const didNavigateRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const resetComposerState = useCallback(() => {
    pickerInFlightRef.current = false;
    publishInFlightRef.current = false;
    didNavigateRef.current = false;

    if (!isMountedRef.current) return;
    setCaption('');
    setPhotoUri(null);
    setIsPicking(false);
    setIsSaving(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      didNavigateRef.current = false;

      return () => {
        isFocusedRef.current = false;
        resetComposerState();
      };
    }, [resetComposerState]),
  );

  const discardAndClose = useCallback(() => {
    resetComposerState();
    didNavigateRef.current = true;
    if (from === 'add') {
      router.replace('/(tabs)/add');
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/library/page');
  }, [from, resetComposerState, router]);

  useFocusEffect(
    useCallback(() => {
      if (from !== 'add') return;

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (pickerInFlightRef.current || publishInFlightRef.current) return true;
        discardAndClose();
        return true;
      });
      return () => subscription.remove();
    }, [discardAndClose, from]),
  );

  const choosePhoto = useCallback(async (source: 'camera' | 'library') => {
    if (!isFocusedRef.current || pickerInFlightRef.current || publishInFlightRef.current) return;

    pickerInFlightRef.current = true;
    if (isMountedRef.current) setIsPicking(true);

    try {
      const currentPermission =
        source === 'camera'
          ? await ImagePicker.getCameraPermissionsAsync()
          : await ImagePicker.getMediaLibraryPermissionsAsync();
      const permission = currentPermission.granted
        ? currentPermission
        : source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!isMountedRef.current || !isFocusedRef.current) return;
      if (!permission.granted) {
        Alert.alert(
          'Permissão necessária',
          source === 'camera'
            ? 'Permita o acesso à câmera para tirar uma foto para a memória.'
            : 'Permita o acesso às fotos para escolher uma imagem para a memória.',
        );
        return;
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: IMAGE_MEDIA_TYPES,
        allowsEditing: false,
        quality: 0.72,
        base64: false,
        exif: false,
      };
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);

      if (!isMountedRef.current || !isFocusedRef.current || result.canceled) return;
      const selectedAsset = result.assets?.[0];
      if (selectedAsset?.uri) setPhotoUri(selectedAsset.uri);
    } catch {
      if (isMountedRef.current && isFocusedRef.current) {
        Alert.alert(
          'Não foi possível abrir as fotos',
          'Tente novamente.',
        );
      }
    } finally {
      pickerInFlightRef.current = false;
      if (isMountedRef.current && isFocusedRef.current) setIsPicking(false);
    }
  }, []);

  const publish = useCallback(async () => {
    if (
      !isFocusedRef.current ||
      publishInFlightRef.current ||
      pickerInFlightRef.current ||
      didNavigateRef.current
    )
      return;
    if (roomStatus === 'loading') return;
    if (roomStatus === 'error') {
      Alert.alert('Não foi possível carregar o espaço compartilhado', 'Tente novamente.');
      return;
    }
    if (!userId || roomStatus === 'unavailable' || !roomId) {
      Alert.alert(
        'Espaço compartilhado indisponível',
        'Conecte-se com seu amor antes de adicionar uma memória.',
      );
      return;
    }
    if (!photoUri || !caption.trim()) {
      Alert.alert('Complete sua memória', 'Escreva uma legenda curta e escolha uma foto.');
      return;
    }

    publishInFlightRef.current = true;
    if (isMountedRef.current) setIsSaving(true);

    try {
      const mediaUrl = await uploadToCloudinary(photoUri, 'image');
      await createPost({
        room_id: roomId,
        author_user_id: userId,
        caption: caption.trim(),
        media_url: mediaUrl,
      });

      if (isMountedRef.current && isFocusedRef.current && !didNavigateRef.current) {
        resetComposerState();
        didNavigateRef.current = true;
        router.dismissTo('/(tabs)/library/page');
      }
    } catch {
      publishInFlightRef.current = false;
      if (isMountedRef.current && isFocusedRef.current) {
        setIsSaving(false);
        Alert.alert(
          'Não foi possível publicar a memória',
          'Tente novamente.',
        );
      }
    }
  }, [caption, photoUri, resetComposerState, roomId, roomStatus, router, userId]);

  const actionsDisabled = isPicking || isSaving;
  const publishDisabled = actionsDisabled || roomStatus !== 'ready';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.contentWidth}>
            <View style={styles.header}>
              <Pressable
                accessibilityLabel="Fechar nova memória"
                accessibilityRole="button"
                disabled={actionsDisabled}
                onPress={discardAndClose}
                style={({ pressed }) => [
                  styles.iconButton,
                  pressed && styles.pressed,
                  actionsDisabled && styles.disabled,
                ]}
              >
                <Ionicons name="chevron-back" size={21} color="#633044" />
              </Pressable>
              <Text style={styles.headerTitle}>Nova memória</Text>
              <View style={styles.iconButtonPlaceholder} />
            </View>

            <View style={[styles.cardBounds, styles.captionField]}>
              <TextInput
                maxLength={280}
                multiline
                onChangeText={setCaption}
                placeholder="Escreva uma legenda curta…"
                placeholderTextColor="#A8949A"
                style={styles.captionInput}
                textAlignVertical="top"
                value={caption}
              />
              <Text style={styles.counter}>{caption.length}/280</Text>
            </View>

            {roomStatus === 'loading' ? (
              <View style={styles.roomStatus}>
                <ActivityIndicator color={accent.primary} size="small" />
                <Text style={styles.roomStatusText}>Carregando seu espaço compartilhado…</Text>
              </View>
            ) : roomStatus === 'unavailable' ? (
              <Text style={styles.roomError}>Espaço compartilhado indisponível.</Text>
            ) : roomStatus === 'error' ? (
              <Text style={styles.roomError}>Não foi possível carregar o espaço compartilhado.</Text>
            ) : null}

            <View style={[styles.cardBounds, styles.preview]}>
              {photoUri ? (
                <Image resizeMode="cover" source={{ uri: photoUri }} style={styles.photo} />
              ) : (
                <View style={styles.previewEmpty}>
                  {isPicking ? (
                    <ActivityIndicator color={accent.primaryMuted} />
                  ) : (
                    <Ionicons name="image-outline" size={28} color={accent.primaryMuted} />
                  )}
                  <Text style={styles.previewText}>
                    {isPicking ? 'Abrindo fotos…' : 'Prévia da sua foto'}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.actions}>
              <Pressable
                accessibilityLabel="Escolher foto"
                accessibilityRole="button"
                disabled={actionsDisabled}
                onPress={() => void choosePhoto('library')}
                style={({ pressed }) => [
                  styles.actionButton,
                  pressed && styles.pressed,
                  actionsDisabled && styles.disabled,
                ]}
              >
                <View style={[styles.actionButtonSurface, { borderColor: accent.primary }]}>
                  {isPicking ? (
                    <ActivityIndicator color={accent.primary} size="small" />
                  ) : (
                    <Ionicons name="images-outline" size={19} color={accent.primary} />
                  )}
                </View>
              </Pressable>

              <Pressable
                accessibilityLabel="Tirar foto"
                accessibilityRole="button"
                disabled={actionsDisabled}
                onPress={() => void choosePhoto('camera')}
                style={({ pressed }) => [
                  styles.actionButton,
                  pressed && styles.pressed,
                  actionsDisabled && styles.disabled,
                ]}
              >
                <View style={[styles.actionButtonSurface, { borderColor: accent.primary }]}>
                  <Ionicons name="camera-outline" size={19} color={accent.primary} />
                </View>
              </Pressable>

              <PrimaryActionButton
                accessibilityLabel="Publicar memória"
                compact
                disabled={publishDisabled}
                icon="arrow-up"
                label="Publicar"
                loading={isSaving}
                loadingLabel="Publicando…"
                onPress={() => void publish()}
                style={styles.publishButtonLayout}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { backgroundColor: '#F7F3F1', flex: 1 },
  content: { paddingBottom: 28, paddingHorizontal: 18, paddingTop: 6 },
  contentWidth: { alignSelf: 'center', maxWidth: 560, width: '100%' },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: { color: '#382D30', fontFamily: 'Poppins-SemiBold', fontSize: 17 },
  iconButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 18,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  iconButtonPlaceholder: { width: 38 },
  cardBounds: {
    alignSelf: 'stretch',
    marginHorizontal: 0,
    width: '100%',
  },
  captionField: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderColor: 'rgba(255,255,255,0.95)',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  captionInput: {
    color: '#382D30',
    fontFamily: 'Poppins-Regular',
    fontSize: 14,
    lineHeight: 20,
    maxHeight: 76,
    minHeight: 48,
    padding: 0,
  },
  counter: {
    color: '#A18D92',
    fontFamily: 'Poppins-Regular',
    fontSize: 9,
    marginTop: 3,
    textAlign: 'right',
  },
  roomStatus: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  roomStatusText: { color: '#806F73', fontFamily: 'Poppins-Regular', fontSize: 11 },
  roomError: {
    color: '#8A344A',
    fontFamily: 'Poppins-Medium',
    fontSize: 11,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  preview: {
    aspectRatio: 1.24,
    backgroundColor: '#EEE5E5',
    borderRadius: 20,
    marginTop: 14,
    overflow: 'hidden',
  },
  photo: { height: '100%', width: '100%' },
  previewEmpty: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  previewText: {
    color: '#937D83',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    marginTop: 8,
  },
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 14,
    width: '100%',
  },
  actionButton: {
    flexGrow: 0,
    flexShrink: 0,
    height: 58,
    width: 86,
  },
  actionButtonSurface: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderRadius: 19,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    width: '100%',
  },
  publishButtonLayout: {
    flex: 1,
    height: 58,
    minHeight: 58,
    minWidth: 0,
  },
  pressed: { opacity: 0.74, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
});
