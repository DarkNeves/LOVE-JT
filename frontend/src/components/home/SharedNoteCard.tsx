import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { CoupleNote } from '@/apis/notes';
import { EmptyState, SectionCard } from './SectionCard';

interface SharedNoteCardProps {
  note: CoupleNote | null;
  authorName?: string;
  isLoading?: boolean;
  hasError?: boolean;
  onEditPress: () => void;
}

function formatUpdatedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('pt-BR', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SharedNoteCard({
  note,
  authorName,
  isLoading = false,
  hasError = false,
  onEditPress,
}: SharedNoteCardProps) {
  const updatedAt = note ? formatUpdatedAt(note.updated_at) : null;

  return (
    <SectionCard
      title="Um recado para nós"
      icon="heart-outline"
      actionIcon={note ? 'create-outline' : 'add'}
      onActionPress={onEditPress}
    >
      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#9D6271" />
        </View>
      ) : note ? (
        <Pressable
          accessibilityLabel="Editar recado compartilhado"
          accessibilityRole="button"
          onPress={onEditPress}
          style={({ pressed }) => [styles.note, pressed && styles.pressed]}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={20} color="#A15E71" />
          <Text style={styles.message}>{note.message}</Text>
          {authorName || updatedAt ? (
            <Text style={styles.meta}>{[authorName, updatedAt].filter(Boolean).join(' · ')}</Text>
          ) : null}
        </Pressable>
      ) : hasError ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Recado indisponível"
          description="Não foi possível carregar o recado compartilhado agora."
        />
      ) : (
        <EmptyState
          icon="heart-outline"
          title="Deixe um recadinho"
          description="Escreva algo para seu amor ver aqui."
        />
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 110,
  },
  note: {
    backgroundColor: 'transparent',
    borderRadius: 20,
    minHeight: 126,
    padding: 18,
  },
  pressed: {
    opacity: 0.72,
  },
  message: {
    color: '#3D2B31',
    fontFamily: 'Poppins-Medium',
    fontSize: 16,
    lineHeight: 25,
    marginTop: 12,
  },
  meta: {
    color: '#947D84',
    fontFamily: 'Poppins-Regular',
    fontSize: 10,
    marginTop: 13,
  },
});
