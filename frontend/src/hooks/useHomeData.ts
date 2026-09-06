import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-expo';
import { useIsFocused } from '@react-navigation/native';

import { fetchUpcomingEvents, UpcomingEvent } from '@/apis/calendar';
import { CoupleNote, fetchNote } from '@/apis/notes';
import { CouplePost, fetchPosts, normalizePosts } from '@/apis/posts';
import { fetchUserIfExists } from '@/apis/user';
import { FetchedUserResponse } from '@/types/users';
import { FetchRoomResponse } from '@/types/rooms';
import {
  refreshSharedRoom,
  setResolvedPostAuthRoom,
  subscribeResolvedPostAuthRoom,
} from '@/utils/postAuthRouting';
import supabase from '@/utils/supabase';

export interface HomeEvent {
  id: string;
  title: string;
  dateLabel: string;
  timeLabel?: string;
}

export type HomePreviewStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface HomeDataState {
  user: FetchedUserResponse | null;
  partner: FetchedUserResponse | null;
  roomId: string | null;
  relationshipStartDate: string | null;
  recentPosts: CouplePost[];
  upcomingEvents: HomeEvent[];
  sharedNote: CoupleNote | null;
  photosStatus: HomePreviewStatus;
  eventsStatus: HomePreviewStatus;
  noteStatus: HomePreviewStatus;
  isLoading: boolean;
}

export interface HomeDataResult extends HomeDataState {
  isRefreshing: boolean;
  refresh: () => Promise<void>;
}

const initialState: HomeDataState = {
  user: null,
  partner: null,
  roomId: null,
  relationshipStartDate: null,
  recentPosts: [],
  upcomingEvents: [],
  sharedNote: null,
  photosStatus: 'idle',
  eventsStatus: 'idle',
  noteStatus: 'idle',
  isLoading: true,
};

function formatEvent(event: UpcomingEvent): HomeEvent | null {
  const startDate = new Date(event.start_time);
  if (Number.isNaN(startDate.getTime())) return null;

  const includeYear = startDate.getFullYear() !== new Date().getFullYear();
  const dateOptions: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  };
  const timeOptions: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };

  if (event.start_timezone) {
    dateOptions.timeZone = event.start_timezone;
    timeOptions.timeZone = event.start_timezone;
  }

  try {
    return {
      id: event.id,
      title: event.title,
      dateLabel: new Intl.DateTimeFormat('pt-BR', dateOptions).format(startDate),
      timeLabel: new Intl.DateTimeFormat('pt-BR', timeOptions).format(startDate),
    };
  } catch {
    delete dateOptions.timeZone;
    delete timeOptions.timeZone;
    return {
      id: event.id,
      title: event.title,
      dateLabel: new Intl.DateTimeFormat('pt-BR', dateOptions).format(startDate),
      timeLabel: new Intl.DateTimeFormat('pt-BR', timeOptions).format(startDate),
    };
  }
}

export function useHomeData(): HomeDataResult {
  const { userId } = useAuth();
  const isFocused = useIsFocused();
  const [state, setState] = useState<HomeDataState>(initialState);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshInFlightRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId || refreshInFlightRef.current) return;

    refreshInFlightRef.current = true;
    setIsRefreshing(true);
    try {
      const [userResult, roomResult] = await Promise.all([
        fetchUserIfExists(userId),
        refreshSharedRoom(userId),
      ]);
      const partnerId = [roomResult?.user_1, roomResult?.user_2].find(
        (candidate): candidate is string => Boolean(candidate && candidate !== userId),
      );
      const partner = partnerId ? await fetchUserIfExists(partnerId) : null;

      if (!roomResult?.room_id) {
        setState({ ...initialState, user: userResult, partner, isLoading: false });
        return;
      }

      const [postsResult, eventsResult, noteResult] = await Promise.allSettled([
        fetchPosts(roomResult.room_id, userId, 4),
        fetchUpcomingEvents(roomResult.room_id, userId, {
          from: new Date().toISOString(),
          limit: 3,
        }),
        fetchNote(roomResult.room_id, userId),
      ]);

      setState({
        user: userResult,
        partner,
        roomId: roomResult.room_id,
        relationshipStartDate: roomResult.relationship_start_date ?? null,
        recentPosts:
          postsResult.status === 'fulfilled' ? normalizePosts(postsResult.value, 4) : [],
        upcomingEvents:
          eventsResult.status === 'fulfilled'
            ? eventsResult.value.map(formatEvent).filter((event): event is HomeEvent => !!event)
            : [],
        sharedNote: noteResult.status === 'fulfilled' ? noteResult.value : null,
        photosStatus: postsResult.status === 'fulfilled' ? 'ready' : 'error',
        eventsStatus: eventsResult.status === 'fulfilled' ? 'ready' : 'error',
        noteStatus: noteResult.status === 'fulfilled' ? 'ready' : 'error',
        isLoading: false,
      });
    } catch {
      // Preserve the currently rendered Home data when a manual refresh fails.
    } finally {
      refreshInFlightRef.current = false;
      setIsRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    let isActive = true;

    if (!userId) {
      setState({ ...initialState, isLoading: false });
      return () => {
        isActive = false;
      };
    }

    const loadHomeData = async () => {
      setState(initialState);
      const [userResult, roomResult] = await Promise.all([
        fetchUserIfExists(userId),
        refreshSharedRoom(userId),
      ]);
      const partnerId = [roomResult?.user_1, roomResult?.user_2].find(
        (candidate): candidate is string => Boolean(candidate && candidate !== userId),
      );
      const partner = partnerId ? await fetchUserIfExists(partnerId) : null;

      if (!roomResult?.room_id) {
        if (isActive) {
          setState({ ...initialState, user: userResult, partner, isLoading: false });
        }
        return;
      }

      if (isActive) {
        setState({
          ...initialState,
          user: userResult,
          partner,
          roomId: roomResult.room_id,
          relationshipStartDate: roomResult.relationship_start_date ?? null,
          photosStatus: 'loading',
          eventsStatus: 'loading',
          noteStatus: 'loading',
          isLoading: false,
        });
      }

      const [postsResult, eventsResult, noteResult] = await Promise.allSettled([
        fetchPosts(roomResult.room_id, userId, 4),
        fetchUpcomingEvents(roomResult.room_id, userId, {
          from: new Date().toISOString(),
          limit: 3,
        }),
        fetchNote(roomResult.room_id, userId),
      ]);

      if (!isActive) return;
      setState((current) => ({
        ...current,
        recentPosts:
          postsResult.status === 'fulfilled'
            ? normalizePosts(postsResult.value, 4)
            : [],
        upcomingEvents:
          eventsResult.status === 'fulfilled'
            ? eventsResult.value.map(formatEvent).filter((event): event is HomeEvent => !!event)
            : [],
        sharedNote: noteResult.status === 'fulfilled' ? noteResult.value : null,
        photosStatus: postsResult.status === 'fulfilled' ? 'ready' : 'error',
        eventsStatus: eventsResult.status === 'fulfilled' ? 'ready' : 'error',
        noteStatus: noteResult.status === 'fulfilled' ? 'ready' : 'error',
      }));
    };

    refreshInFlightRef.current = true;
    void loadHomeData()
      .catch((error) => {
        if (!isActive) return;
        console.error('Unable to load Love JT Home:', error);
        setState({ ...initialState, isLoading: false });
      })
      .finally(() => {
        refreshInFlightRef.current = false;
      });

    return () => {
      isActive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    return subscribeResolvedPostAuthRoom(userId, (room) => {
      if (!room) return;
      setState((current) => ({
        ...current,
        roomId: room.room_id,
        relationshipStartDate: room.relationship_start_date ?? null,
      }));
    });
  }, [userId]);

  useEffect(() => {
    const roomId = state.roomId;
    if (!roomId || !userId || !isFocused) return;

    let isActive = true;

    const refreshPosts = async () => {
      try {
        const posts = await fetchPosts(roomId, userId, 4);
        if (!isActive) return;
        setState((current) => ({
          ...current,
          recentPosts: normalizePosts(posts, 4),
          photosStatus: 'ready',
        }));
      } catch {
        if (isActive) setState((current) => ({ ...current, photosStatus: 'error' }));
      }
    };

    const refreshEvents = async () => {
      try {
        const events = await fetchUpcomingEvents(roomId, userId, {
          from: new Date().toISOString(),
          limit: 3,
        });
        if (!isActive) return;
        setState((current) => ({
          ...current,
          upcomingEvents: events
            .map(formatEvent)
            .filter((event): event is HomeEvent => event !== null),
          eventsStatus: 'ready',
        }));
      } catch {
        if (isActive) setState((current) => ({ ...current, eventsStatus: 'error' }));
      }
    };

    const refreshNote = async () => {
      try {
        const note = await fetchNote(roomId, userId);
        if (isActive) {
          setState((current) => ({ ...current, sharedNote: note, noteStatus: 'ready' }));
        }
      } catch {
        if (isActive) setState((current) => ({ ...current, noteStatus: 'error' }));
      }
    };

    const refreshRoom = async () => {
      try {
        await refreshSharedRoom(userId);
      } catch {
        // Keep the last confirmed room while optional Home content remains usable.
      }
    };

    const channel = supabase
      .channel(`love-jt-home-${roomId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'couple_posts',
          filter: `room_id=eq.${roomId}`,
        },
        () => void refreshPosts(),
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'events', filter: `room_id=eq.${roomId}` },
        () => void refreshEvents(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'couple_notes', filter: `room_id=eq.${roomId}` },
        () => void refreshNote(),
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'room', filter: `room_id=eq.${roomId}` },
        (payload) => {
          const updatedRoom = payload.new as FetchRoomResponse;
          if (updatedRoom.room_id === roomId) {
            setResolvedPostAuthRoom(userId, updatedRoom);
          }
        },
      )
      .subscribe();

    // On first load the initial requests are already in flight. On later tab
    // returns, refresh once to cover changes made while Home was unfocused.
    if (state.photosStatus !== 'loading') void refreshPosts();
    if (state.eventsStatus !== 'loading') void refreshEvents();
    if (state.noteStatus !== 'loading') void refreshNote();
    void refreshRoom();

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [isFocused, state.roomId, userId]);

  return { ...state, isRefreshing, refresh };
}
