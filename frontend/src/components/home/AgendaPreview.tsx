import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { EmptyState, PreviewSkeleton, SectionCard } from './SectionCard';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

export interface AgendaItem {
  id: string;
  title: string;
  dateLabel: string;
  timeLabel?: string;
}

interface AgendaPreviewProps {
  events?: AgendaItem[];
  isLoading?: boolean;
  hasError?: boolean;
  onOpenPress: () => void;
  onAddPress: () => void;
}

export function AgendaPreview({
  events = [],
  isLoading = false,
  hasError = false,
  onOpenPress,
  onAddPress,
}: AgendaPreviewProps) {
  const { accent } = useLoveTheme();
  return (
    <SectionCard
      title="Agenda"
      icon="calendar-outline"
      actionIcon="add"
      onActionPress={onAddPress}
      onTitlePress={onOpenPress}
    >
      {isLoading ? (
        <PreviewSkeleton variant="rows" />
      ) : events.length > 0 ? (
        <View style={styles.list}>
          {events.slice(0, 3).map((event) => (
            <TouchableOpacity
              activeOpacity={0.74}
              accessibilityLabel={`Abrir ${event.title} na Agenda`}
              accessibilityRole="button"
              key={event.id}
              onPress={onOpenPress}
              style={styles.event}
            >
              <View style={[styles.eventAccent, { backgroundColor: accent.primarySoft }]}>
                <Ionicons name="calendar-outline" size={14} color={accent.primary} />
              </View>
              <View style={styles.eventCopy}>
                <Text numberOfLines={1} style={styles.eventTitle}>
                  {event.title}
                </Text>
                <Text style={styles.eventDate}>
                  {event.dateLabel}
                  {event.timeLabel ? ` · ${event.timeLabel}` : ''}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      ) : hasError ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Agenda indisponível"
          description="Não foi possível carregar a agenda de vocês agora."
        />
      ) : (
        <EmptyState
          icon="calendar-clear-outline"
          title="Sua agenda está livre"
          description="Datas importantes e planos a dois aparecerão aqui."
        />
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 8,
  },
  event: {
    alignItems: 'center',
    backgroundColor: 'rgba(250, 245, 246, 0.92)',
    borderColor: 'rgba(145, 82, 101, 0.12)',
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    minHeight: 62,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  eventAccent: {
    alignItems: 'center',
    borderRadius: 10,
    height: 30,
    justifyContent: 'center',
    marginRight: 11,
    width: 30,
  },
  eventCopy: {
    flex: 1,
  },
  eventTitle: {
    color: '#382D30',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 13,
  },
  eventDate: {
    color: '#817477',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    marginTop: 1,
  },
});
