import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchNote, saveNote } from '@/apis/notes';
import { PrimaryActionButton } from '@/components/PrimaryActionButton';
import { useSharedRoom } from '@/hooks/useSharedRoom';
import supabase from '@/utils/supabase';

export default function SharedNoteScreen() {
  const { userId } = useAuth();
  const isFocused = useIsFocused();
  const router = useRouter();
  const { roomId, status: roomStatus } = useSharedRoom();
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isActive = true;
    if (!userId) return;

    if (roomStatus === 'loading') {
      setIsLoading(true);
      return;
    }
    if (roomStatus === 'unavailable') {
      Alert.alert(
        'Recado compartilhado indisponível',
        'Conecte-se com seu amor antes de deixar um recado.',
      );
      setIsLoading(false);
      return;
    }
    if (roomStatus === 'error' || !roomId) {
      Alert.alert(
        'Recado compartilhado indisponível',
        'Não foi possível carregar o espaço compartilhado.',
      );
      setIsLoading(false);
      return;
    }

    const initialize = async () => {
      setIsLoading(true);
      try {
        const note = await fetchNote(roomId, userId);
        if (!isActive) return;
        setMessage(note?.message ?? '');
      } catch {
        Alert.alert(
          'Recado compartilhado indisponível',
          'Tente novamente.',
        );
      } finally {
        if (isActive) setIsLoading(false);
      }
    };

    void initialize();
    return () => {
      isActive = false;
    };
  }, [roomId, roomStatus, userId]);

  useEffect(() => {
    if (!roomId || !userId || !isFocused) return;
    let isActive = true;

    const channel = supabase
      .channel(`love-jt-note-editor-${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'couple_notes', filter: `room_id=eq.${roomId}` },
        () => {
          void fetchNote(roomId, userId).then((note) => {
            if (isActive && note) setMessage(note.message);
          });
        },
      )
      .subscribe();

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [isFocused, roomId, userId]);

  const save = async () => {
    if (roomStatus === 'loading') return;
    if (roomStatus === 'error') {
      Alert.alert('Recado compartilhado indisponível', 'Tente novamente.');
      return;
    }
    if (roomStatus === 'unavailable' || !roomId || !userId) {
      Alert.alert(
        'Recado compartilhado indisponível',
        'Conecte-se com seu amor antes de deixar um recado.',
      );
      return;
    }
    if (!message.trim()) {
      Alert.alert('Escreva um recado', 'Escreva uma mensagem curta para vocês dois.');
      return;
    }

    setIsSaving(true);
    try {
      await saveNote({ room_id: roomId, author_user_id: userId, message: message.trim() });
      router.back();
    } catch {
      Alert.alert('Não foi possível salvar o recado', 'Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={styles.content}>
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.iconButton}>
              <Ionicons name="chevron-back" size={22} color="#633044" />
            </Pressable>
            <Text style={styles.headerTitle}>Recado compartilhado</Text>
            <View style={styles.iconPlaceholder} />
          </View>

          {isLoading || roomStatus === 'loading' ? (
            <View style={styles.loading}>
              <ActivityIndicator color="#7A3148" />
            </View>
          ) : (
            <>
              <View style={styles.noteCard}>
                <View style={styles.noteIcon}>
                  <Ionicons name="heart" size={22} color="#9D5268" />
                </View>
                <Text style={styles.eyebrow}>UM RECADO PARA NÓS</Text>
                <TextInput
                  autoFocus
                  maxLength={500}
                  multiline
                  onChangeText={setMessage}
                  placeholder="Não esquece que eu te amo…"
                  placeholderTextColor="#B19DA2"
                  style={styles.input}
                  textAlignVertical="top"
                  value={message}
                />
                <Text style={styles.counter}>{message.length}/500</Text>
              </View>

              <Text style={styles.helper}>
                Ao salvar, o recado atual será substituído para que vocês sempre vejam a mensagem
                mais recente.
              </Text>

              <PrimaryActionButton
                accessibilityLabel="Atualizar recado compartilhado"
                disabled={isSaving || roomStatus !== 'ready'}
                label="Atualizar recado"
                loading={isSaving}
                loadingLabel="Salvando…"
                onPress={() => void save()}
                style={styles.saveButtonLayout}
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { backgroundColor: '#F7F3F1', flex: 1 },
  content: {
    alignSelf: 'center',
    flex: 1,
    maxWidth: 680,
    paddingHorizontal: 20,
    paddingTop: 8,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  headerTitle: { color: '#382D30', fontFamily: 'Poppins-SemiBold', fontSize: 18 },
  iconButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 19,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  iconPlaceholder: { width: 40 },
  loading: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  noteCard: { backgroundColor: '#FFFFFF', borderRadius: 28, minHeight: 330, padding: 22 },
  noteIcon: {
    alignItems: 'center',
    backgroundColor: '#F6E5E9',
    borderRadius: 21,
    height: 46,
    justifyContent: 'center',
    marginBottom: 18,
    width: 46,
  },
  eyebrow: { color: '#A06A78', fontFamily: 'Poppins-SemiBold', fontSize: 10, letterSpacing: 1.5 },
  input: {
    color: '#3D2B31',
    flex: 1,
    fontFamily: 'Poppins-Medium',
    fontSize: 18,
    lineHeight: 29,
    minHeight: 190,
    paddingHorizontal: 0,
    paddingTop: 15,
  },
  counter: { color: '#A18D92', fontFamily: 'Poppins-Regular', fontSize: 9, textAlign: 'right' },
  helper: {
    color: '#8D7B80',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    lineHeight: 18,
    marginHorizontal: 6,
    marginTop: 14,
  },
  saveButtonLayout: {
    marginTop: 22,
  },
  pressed: { opacity: 0.76, transform: [{ scale: 0.985 }] },
});
