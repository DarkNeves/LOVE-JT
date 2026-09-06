import React, { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';

import { createEvent, UpcomingEvent } from '@/apis/calendar';
import { LoveDateTimePicker } from '@/components/LoveDateTimePicker';
import type { LoveDateTimePickerMode } from '@/components/LoveDateTimePicker';
import { PrimaryActionButton } from '@/components/PrimaryActionButton';
import { useSharedRoom } from '@/hooks/useSharedRoom';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

function nextRoundedHour() {
  const date = new Date();
  date.setSeconds(0, 0);
  date.setMinutes(0);
  date.setHours(date.getHours() + 1);
  return date;
}

interface EventComposerModalProps {
  onClose: () => void;
  onCreated?: (event: UpcomingEvent) => void;
  visible: boolean;
}

export function EventComposerModal({ onClose, onCreated, visible }: EventComposerModalProps) {
  const { accent } = useLoveTheme();
  const { userId } = useAuth();
  const { roomId, status: roomStatus } = useSharedRoom();
  const [isSaving, setIsSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState(nextRoundedHour);
  const [pickerMode, setPickerMode] = useState<LoveDateTimePickerMode | null>(null);

  const close = () => {
    if (isSaving) return;
    setTitle('');
    setStart(nextRoundedHour());
    setPickerMode(null);
    onClose();
  };

  const saveEvent = async () => {
    if (roomStatus === 'loading') return;
    if (roomStatus === 'error') {
      Alert.alert('Não foi possível carregar o espaço compartilhado', 'Tente novamente.');
      return;
    }
    if (roomStatus === 'unavailable' || !roomId || !userId) {
      Alert.alert(
        'Espaço compartilhado indisponível',
        'Conecte-se com seu amor antes de adicionar um compromisso.',
      );
      return;
    }
    if (!title.trim()) {
      Alert.alert('Adicione um título', 'O que vocês estão planejando?');
      return;
    }
    if (start.getTime() <= Date.now()) {
      Alert.alert('Escolha um horário futuro', 'Os compromissos precisam começar no futuro.');
      return;
    }

    setIsSaving(true);
    try {
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const createdEvent = await createEvent({
        room_id: roomId,
        author_user_id: userId,
        title: title.trim(),
        start_time: start.toISOString(),
        start_timezone: timezone,
        end_time: end.toISOString(),
        end_timezone: timezone,
      });
      onCreated?.(createdEvent);
      setTitle('');
      setStart(nextRoundedHour());
      setPickerMode(null);
      onClose();
    } catch {
      Alert.alert('Não foi possível adicionar este plano', 'Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Modal
        animationType="fade"
        navigationBarTranslucent
        onRequestClose={close}
        statusBarTranslucent
        transparent
        visible={visible}
      >
        <View style={styles.backdrop}>
          <BlurView
            blurReductionFactor={1}
            experimentalBlurMethod="dimezisBlurView"
            intensity={54}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            tint="dark"
          />
          <View pointerEvents="none" style={styles.backdropTint} />
          <Pressable accessibilityLabel="Fechar planejamento" onPress={close} style={StyleSheet.absoluteFill} />

          <Pressable onPress={(event) => event.stopPropagation()} style={styles.card}>
            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>PARA VOCÊS DOIS</Text>
                <Text style={styles.title}>Novo compromisso</Text>
              </View>
              <Pressable onPress={close} style={styles.closeButton}>
                <Ionicons name="close" size={20} color="#6B4A55" />
              </Pressable>
            </View>

            <Text style={styles.label}>TÍTULO</Text>
            <TextInput
              maxLength={120}
              onChangeText={setTitle}
              placeholder="Jantar juntos"
              placeholderTextColor="#AB989E"
              style={styles.input}
              value={title}
            />

            <View style={styles.pickerRow}>
              <Pressable onPress={() => setPickerMode('date')} style={styles.pickerButton}>
                <Ionicons name="calendar-outline" size={18} color={accent.primary} />
                <Text style={styles.pickerText}>
                  {start.toLocaleDateString('pt-BR', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </Text>
              </Pressable>
              <Pressable onPress={() => setPickerMode('time')} style={styles.pickerButton}>
                <Ionicons name="time-outline" size={18} color={accent.primary} />
                <Text style={styles.pickerText}>
                  {start.toLocaleTimeString('pt-BR', { hour: 'numeric', minute: '2-digit' })}
                </Text>
              </Pressable>
            </View>

            <PrimaryActionButton
              accessibilityLabel="Adicionar à agenda"
              disabled={isSaving || roomStatus !== 'ready'}
              label={roomStatus === 'loading' ? 'Carregando espaço…' : 'Adicionar à agenda'}
              loading={isSaving}
              loadingLabel="Salvando…"
              onPress={() => void saveEvent()}
              style={styles.saveButton}
            />
          </Pressable>
        </View>
      </Modal>

      <LoveDateTimePicker
        minimumDate={pickerMode === 'date' ? new Date() : undefined}
        mode={pickerMode ?? 'date'}
        onCancel={() => setPickerMode(null)}
        onConfirm={(nextValue) => {
          setStart(nextValue);
          setPickerMode(null);
        }}
        title={pickerMode === 'time' ? 'Escolher horário' : 'Escolher data'}
        value={start}
        visible={visible && pickerMode !== null}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(42, 27, 32, 0.24)',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  backdropTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(42, 27, 32, 0.26)',
  },
  card: {
    backgroundColor: '#FCF9F8',
    borderRadius: 28,
    maxWidth: 520,
    padding: 22,
    shadowColor: '#321B23',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.2,
    shadowRadius: 30,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  eyebrow: {
    color: '#A06A78',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 9,
    letterSpacing: 1.4,
  },
  title: { color: '#382D30', fontFamily: 'Poppins-Bold', fontSize: 22, marginTop: 2 },
  closeButton: {
    alignItems: 'center',
    backgroundColor: '#F2E8EA',
    borderRadius: 18,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  label: { color: '#A06A78', fontFamily: 'Poppins-SemiBold', fontSize: 10, letterSpacing: 1.4 },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: '#EFE4E6',
    borderRadius: 17,
    borderWidth: 1,
    color: '#382D30',
    fontFamily: 'Poppins-Regular',
    fontSize: 14,
    marginTop: 8,
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  pickerRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  pickerButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 13,
  },
  pickerText: { color: '#65434E', fontFamily: 'Poppins-Medium', fontSize: 11 },
  saveButton: { marginTop: 22 },
});
