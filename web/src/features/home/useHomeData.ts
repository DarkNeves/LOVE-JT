import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent, CoupleNote, CouplePost, ResourceStatus } from '../../types/domain';
import {
  HOME_ACTIVITY_WINDOW_MS,
  type HomeActivity,
  type HomeSectionId,
  markHomeActivity,
  readHomeActivity,
  subscribeToHomeActivity
} from '../../utils/homeActivity';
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

const curatedSectionOrders: readonly (readonly HomeSectionId[])[] = [
  ['memories', 'agenda', 'note'],
  ['agenda', 'note', 'memories'],
  ['note', 'memories', 'agenda'],
  ['memories', 'note', 'agenda'],
  ['agenda', 'memories', 'note'],
  ['note', 'agenda', 'memories']
];

function getCurrentTimeSlotOrder(now = new Date()): HomeSectionId[] {
  const localDay = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
  const twoHourSlot = Math.floor(now.getHours() / 2);
  const order = curatedSectionOrders[(localDay + twoHourSlot) % curatedSectionOrders.length];
  return [...order];
}

function timestamp(value?: string | null) {
  const parsed = value ? new Date(value).getTime() : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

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
  const [activityVersion, setActivityVersion] = useState(0);
  const [activityNow, setActivityNow] = useState(Date.now);
  const [timeSlotOrder] = useState<HomeSectionId[]>(getCurrentTimeSlotOrder);

  const recentActivity = useMemo(() => {
    if (!room?.room_id) return null;
    const candidates: HomeActivity[] = [];
    const stored = readHomeActivity(room.room_id);
    if (stored) candidates.push(stored);
    const newestPost = state.posts.reduce((latest, post) => Math.max(latest, timestamp(post.created_at)), 0);
    if (newestPost) candidates.push({ section: 'memories', occurredAt: newestPost });
    const noteUpdatedAt = timestamp(state.note?.updated_at);
    if (noteUpdatedAt) candidates.push({ section: 'note', occurredAt: noteUpdatedAt });
    return candidates
      .filter((activity) => activity.occurredAt + HOME_ACTIVITY_WINDOW_MS > activityNow)
      .sort((left, right) => right.occurredAt - left.occurredAt)[0] ?? null;
  }, [activityNow, activityVersion, room?.room_id, state.note?.updated_at, state.posts]);

  const sectionOrder = useMemo(() => recentActivity
    ? [recentActivity.section, ...timeSlotOrder.filter((section) => section !== recentActivity.section)]
    : timeSlotOrder,
  [recentActivity, timeSlotOrder]);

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
    setActivityNow(Date.now());
    return subscribeToHomeActivity(room.room_id, () => {
      setActivityVersion((current) => current + 1);
      setActivityNow(Date.now());
    });
  }, [room?.room_id]);

  useEffect(() => {
    if (!recentActivity) return;
    const remaining = recentActivity.occurredAt + HOME_ACTIVITY_WINDOW_MS - Date.now();
    const timeout = window.setTimeout(() => setActivityNow(Date.now()), Math.max(0, remaining) + 25);
    return () => window.clearTimeout(timeout);
  }, [recentActivity]);

  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-home',
      roomId: room.room_id,
      posts: true,
      notes: true,
      events: true,
      onPostsChanged: (change) => {
        markHomeActivity(room.room_id, 'memories', change.occurredAt);
        void loadPosts(true);
      },
      onNotesChanged: (change) => {
        if (change.eventType !== 'DELETE') markHomeActivity(room.room_id, 'note', change.occurredAt);
        void loadNote(true);
      },
      onEventsChanged: (change) => {
        if (change.eventType !== 'DELETE') markHomeActivity(room.room_id, 'agenda', change.occurredAt);
        void loadEvents(true);
      }
    });
  }, [loadEvents, loadNote, loadPosts, room?.room_id]);

  useEffect(() => {
    const refreshOnFocus = () => void refresh(true);
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [refresh]);

  return { ...state, refresh, sectionOrder };
}
