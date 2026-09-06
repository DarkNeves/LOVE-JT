import { useCallback, useEffect, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent, CoupleNote, CouplePost, ResourceStatus } from '../../types/domain';
import { loadSessionData, readSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

interface HomeState {
  posts: CouplePost[];
  events: CalendarEvent[];
  note: CoupleNote | null;
  postsStatus: ResourceStatus;
  eventsStatus: ResourceStatus;
  noteStatus: ResourceStatus;
  isRefreshing: boolean;
}

const initialState: HomeState = {
  posts: [],
  events: [],
  note: null,
  postsStatus: 'loading',
  eventsStatus: 'loading',
  noteStatus: 'loading',
  isRefreshing: false
};

export function useHomeData() {
  const { posts, calendar, notes } = useAppServices();
  const { userId, room, refresh: refreshSession } = useSessionBootstrap();
  const cachePrefix = `${room?.room_id ?? ''}:${userId ?? ''}`;
  const postsKey = `home-posts:${cachePrefix}`;
  const eventsKey = `home-events:${cachePrefix}`;
  const noteKey = `note:${cachePrefix}`;
  const [state, setState] = useState<HomeState>(() => {
    const cachedPosts = readSessionData<CouplePost[]>(postsKey);
    const cachedEvents = readSessionData<CalendarEvent[]>(eventsKey);
    const cachedNote = readSessionData<CoupleNote | null>(noteKey);
    return {
      ...initialState,
      posts: cachedPosts.hit ? cachedPosts.value : [],
      events: cachedEvents.hit ? cachedEvents.value : [],
      note: cachedNote.hit ? cachedNote.value : null,
      postsStatus: cachedPosts.hit ? 'ready' : 'loading',
      eventsStatus: cachedEvents.hit ? 'ready' : 'loading',
      noteStatus: cachedNote.hit ? 'ready' : 'loading'
    };
  });

  const loadPosts = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    if (!force && !readSessionData<CouplePost[]>(postsKey).hit) {
      setState((current) => ({ ...current, postsStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(postsKey, () => posts.list(room.room_id, userId, 4), force);
      setState((current) => ({ ...current, posts: data, postsStatus: 'ready' }));
    } catch {
      setState((current) => ({ ...current, postsStatus: 'error' }));
    }
  }, [posts, postsKey, room?.room_id, userId]);

  const loadEvents = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    if (!force && !readSessionData<CalendarEvent[]>(eventsKey).hit) {
      setState((current) => ({ ...current, eventsStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(eventsKey, () => calendar.listUpcoming(room.room_id, userId, {
          from: new Date().toISOString(),
          limit: 3
        }), force);
      setState((current) => ({ ...current, events: data, eventsStatus: 'ready' }));
    } catch {
      setState((current) => ({ ...current, eventsStatus: 'error' }));
    }
  }, [calendar, eventsKey, room?.room_id, userId]);

  const loadNote = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    if (!force && !readSessionData<CoupleNote | null>(noteKey).hit) {
      setState((current) => ({ ...current, noteStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(noteKey, () => notes.get(room.room_id, userId), force);
      setState((current) => ({ ...current, note: data, noteStatus: 'ready' }));
    } catch {
      setState((current) => ({ ...current, noteStatus: 'error' }));
    }
  }, [noteKey, notes, room?.room_id, userId]);

  const loadContent = useCallback(async () => {
    await Promise.allSettled([loadPosts(), loadEvents(), loadNote()]);
  }, [loadEvents, loadNote, loadPosts]);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setState((current) => ({ ...current, isRefreshing: true }));
    await Promise.allSettled([
      loadPosts(true),
      loadEvents(true),
      loadNote(true),
      refreshSession({ silent: true })
    ]);
    if (!silent) setState((current) => ({ ...current, isRefreshing: false }));
  }, [loadEvents, loadNote, loadPosts, refreshSession]);

  useEffect(() => {
    if (!room?.room_id || !userId) {
      setState(initialState);
      return;
    }
    void loadContent();
  }, [loadContent, room?.room_id, userId]);

  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-home',
      roomId: room.room_id,
      posts: true,
      notes: true,
      events: true,
      onPostsChanged: () => void loadPosts(true),
      onNotesChanged: () => void loadNote(true),
      onEventsChanged: () => void loadEvents(true)
    });
  }, [loadEvents, loadNote, loadPosts, room?.room_id]);

  useEffect(() => {
    const refreshOnFocus = () => void refresh(true);
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [refresh]);

  return { ...state, refresh };
}
