import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchUpcomingEvents, UpcomingEvent } from '@/apis/calendar';
import { EventComposerModal } from '@/components/agenda/EventComposerModal';
import { TabScreenMotion } from '@/components/motion/LoveMotion';
import { MainTabSwipe } from '@/components/navigation/MainTabSwipe';
import { useSharedRoom } from '@/hooks/useSharedRoom';
import { useLoveTheme } from '@/theme/LoveThemeProvider';
import supabase from '@/utils/supabase';

function formatEventDate(value: string, timezone?: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { day: '—', month: '', details: 'Data indisponível' };

  const options: Intl.DateTimeFormatOptions = timezone ? { timeZone: timezone } : {};
  try {
    return {
      day: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', ...options }).format(date),
      month: new Intl.DateTimeFormat('pt-BR', { month: 'short', ...options }).format(date),
      details: new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        hour: 'numeric',
        minute: '2-digit',
        ...options,
      }).format(date),
    };
  } catch {
    return {
      day: new Intl.DateTimeFormat('pt-BR', { day: '2-digit' }).format(date),
      month: new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(date),
      details: new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        hour: 'numeric',
        minute: '2-digit',
      }).format(date),
    };
  }
}

export default function AgendaScreen() {
  const { accent } = useLoveTheme();
  const { userId } = useAuth();
  const isFocused = useIsFocused();
  const router = useRouter();
  const { create, from } = useLocalSearchParams<{ create?: string; from?: string }>();
  const { roomId, status: roomStatus } = useSharedRoom();
  const [events, setEvents] = useState<UpcomingEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const refreshInFlightRef = useRef(false);

  useEffect(() => {
    if (create === '1') {
      setIsCreating(true);
      router.setParams({ create: '' });
    }
  }, [create, router]);

  useEffect(() => {
    let isActive = true;
    if (!userId) return;

    if (roomStatus === 'loading') {
      setIsLoading(true);
      return;
    }
    if (roomStatus === 'unavailable') {
      setError('Conecte-se com seu amor antes de planejarem juntos.');
      setIsLoading(false);
      return;
    }
    if (roomStatus === 'error' || !roomId) {
      setError('Não foi possível carregar o espaço compartilhado.');
      setIsLoading(false);
      return;
    }

    const initialize = async () => {
      setIsLoading(true);
      try {
        const loadedEvents = await fetchUpcomingEvents(roomId, userId, {
          from: new Date().toISOString(),
          limit: 100,
        });
        if (!isActive) return;
        setEvents(loadedEvents);
        setError(null);
      } catch {
        if (isActive) {
          setError('Não foi possível carregar a agenda.');
        }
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

    const refreshEvents = async () => {
      try {
        const nextEvents = await fetchUpcomingEvents(roomId, userId, {
          from: new Date().toISOString(),
          limit: 100,
        });
        if (isActive) {
          setEvents(nextEvents);
          setError(null);
        }
      } catch {
        if (isActive) setError('Não foi possível atualizar a agenda.');
      }
    };

    const channel = supabase
      .channel(`love-jt-agenda-${roomId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'events', filter: `room_id=eq.${roomId}` },
        () => void refreshEvents(),
      )
      .subscribe();

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [isFocused, roomId, userId]);

  const refresh = async (showIndicator = true) => {
    if (!roomId || !userId || refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    if (showIndicator) setIsRefreshing(true);
    try {
      setEvents(
        await fetchUpcomingEvents(roomId, userId, {
          from: new Date().toISOString(),
          limit: 100,
        }),
      );
      setError(null);
    } catch {
      setError('Não foi possível atualizar a agenda.');
    } finally {
      refreshInFlightRef.current = false;
      if (showIndicator) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (isFocused && roomId && userId && !isLoading) void refresh(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused]);

  const closeComposer = () => {
    setIsCreating(false);
    if (from === 'add') router.replace('/(tabs)/add');
  };

  return (
    <TabScreenMotion>
      <MainTabSwipe tab="calendar">
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentWidth}>
          <View style={styles.header}>
            <View>
              <Text style={styles.eyebrow}>MOMENTOS A DOIS</Text>
              <Text style={styles.title}>Agenda</Text>
            </View>
            <Pressable
              accessibilityLabel="Adicionar compromisso à agenda"
              accessibilityRole="button"
              disabled={roomStatus !== 'ready'}
              onPress={() => setIsCreating(true)}
              style={({ pressed }) => [
                styles.addButton,
                { backgroundColor: accent.primary },
                pressed && styles.pressed,
                roomStatus !== 'ready' && styles.disabled,
              ]}
            >
              <Ionicons name="add" size={24} color="#FFFFFF" />
            </Pressable>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {isLoading || roomStatus === 'loading' ? (
            <View style={styles.centerState}>
              <ActivityIndicator color={accent.primary} />
              <Text style={styles.stateText}>Carregando seus planos…</Text>
            </View>
          ) : events.length > 0 ? (
            <View style={styles.eventList}>
              {events.map((event) => {
                const date = formatEventDate(event.start_time, event.start_timezone);
                return (
                  <View key={event.id} style={styles.eventCard}>
                    <View style={[styles.dateBadge, { backgroundColor: accent.primarySoft }]}>
                      <Text style={[styles.dateMonth, { color: accent.primaryMuted }]}>
                        {date.month}
                      </Text>
                      <Text style={[styles.dateDay, { color: accent.primary }]}>{date.day}</Text>
                    </View>
                    <View style={styles.eventCopy}>
                      <Text style={styles.eventTitle}>{event.title}</Text>
                      <Text style={styles.eventDetails}>{date.details}</Text>
                    </View>
                    <Ionicons name="heart-outline" size={18} color={accent.primaryMuted} />
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <View style={[styles.emptyIcon, { backgroundColor: accent.primarySoft }]}>
                <Ionicons name="calendar-clear-outline" size={28} color={accent.primary} />
              </View>
              <Text style={styles.emptyTitle}>Nada planejado ainda</Text>
              <Text style={styles.emptyDescription}>
                Adicione um jantar, uma caminhada ou qualquer momento especial que queiram
                compartilhar.
              </Text>
              <Pressable
                onPress={() => setIsCreating(true)}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: accent.primary },
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.primaryText}>Adicionar um plano</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>

      <EventComposerModal
        onClose={closeComposer}
        onCreated={(createdEvent) =>
          setEvents((current) =>
            [...current, createdEvent].sort(
              (left, right) =>
                new Date(left.start_time).getTime() - new Date(right.start_time).getTime(),
            ),
          )
        }
        visible={isCreating}
      />
        </SafeAreaView>
      </MainTabSwipe>
    </TabScreenMotion>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#F7F3F1', flex: 1 },
  content: { paddingBottom: 132, paddingHorizontal: 20, paddingTop: 20 },
  contentWidth: { alignSelf: 'center', maxWidth: 680, width: '100%' },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  eyebrow: { color: '#A06A78', fontFamily: 'Poppins-SemiBold', fontSize: 10, letterSpacing: 1.7 },
  title: { color: '#302427', fontFamily: 'Poppins-Bold', fontSize: 30, marginTop: 3 },
  addButton: {
    alignItems: 'center',
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  pressed: { opacity: 0.76, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.62 },
  error: {
    backgroundColor: '#FCE8EB',
    borderRadius: 14,
    color: '#8A344A',
    fontFamily: 'Poppins-Medium',
    fontSize: 12,
    marginTop: 18,
    padding: 12,
  },
  centerState: { alignItems: 'center', justifyContent: 'center', minHeight: 360 },
  stateText: { color: '#806F73', fontFamily: 'Poppins-Regular', fontSize: 12, marginTop: 12 },
  eventList: { gap: 12, marginTop: 28 },
  eventCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    flexDirection: 'row',
    padding: 15,
  },
  dateBadge: {
    alignItems: 'center',
    borderRadius: 17,
    height: 58,
    justifyContent: 'center',
    marginRight: 14,
    width: 58,
  },
  dateMonth: {
    color: '#A06677',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 9,
    textTransform: 'uppercase',
  },
  dateDay: { color: '#633044', fontFamily: 'Poppins-Bold', fontSize: 20, lineHeight: 24 },
  eventCopy: { flex: 1, paddingRight: 10 },
  eventTitle: { color: '#382D30', fontFamily: 'Poppins-SemiBold', fontSize: 14 },
  eventDetails: { color: '#8D7B80', fontFamily: 'Poppins-Regular', fontSize: 11, marginTop: 3 },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    marginTop: 28,
    paddingHorizontal: 28,
    paddingVertical: 42,
  },
  emptyIcon: {
    alignItems: 'center',
    borderRadius: 25,
    height: 58,
    justifyContent: 'center',
    width: 58,
  },
  emptyTitle: { color: '#3C2E32', fontFamily: 'Poppins-SemiBold', fontSize: 19, marginTop: 18 },
  emptyDescription: {
    color: '#837377',
    fontFamily: 'Poppins-Regular',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
    maxWidth: 300,
    textAlign: 'center',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 18,
    flexDirection: 'row',
    gap: 7,
    marginTop: 23,
    paddingHorizontal: 19,
    paddingVertical: 12,
  },
  primaryText: { color: '#FFFFFF', fontFamily: 'Poppins-SemiBold', fontSize: 12 },
});
