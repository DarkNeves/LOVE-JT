import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent, CoupleNote, CouplePost, MonthlyGoal, ResourceStatus } from '../../types/domain';
import {
  HOME_ACTIVITY_WINDOW_MS,
  type HomeActivity,
  type HomeSectionId,
  markHomeActivity,
  readHomeActivity,
  subscribeToHomeActivity
} from '../../utils/homeActivity';
import { loadSessionData, readSessionData } from '../../utils/sessionDataCache';
import {
  agendaEventCacheKey,
  createAgendaPrimaryDataWindow,
  loadAgendaEventDataset
} from '../agenda/agendaData';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

interface HomeState {
  posts: CouplePost[];
  events: CalendarEvent[];
  note: CoupleNote | null;
  monthlyGoal: MonthlyGoal | null;
  postsStatus: ResourceStatus;
  eventsStatus: ResourceStatus;
  noteStatus: ResourceStatus;
  monthlyGoalStatus: ResourceStatus;
  isRefreshing: boolean;
}

const initialState: HomeState = {
  posts: [],
  events: [],
  note: null,
  monthlyGoal: null,
  postsStatus: 'loading',
  eventsStatus: 'loading',
  noteStatus: 'loading',
  monthlyGoalStatus: 'loading',
  isRefreshing: false
};

const curatedSectionOrders: readonly (readonly HomeSectionId[])[] = [
  ['memories', 'agenda', 'monthly-goal', 'note'],
  ['agenda', 'note', 'memories', 'monthly-goal'],
  ['monthly-goal', 'memories', 'note', 'agenda'],
  ['note', 'monthly-goal', 'agenda', 'memories'],
  ['memories', 'monthly-goal', 'agenda', 'note'],
  ['agenda', 'memories', 'note', 'monthly-goal'],
  ['note', 'agenda', 'monthly-goal', 'memories'],
  ['monthly-goal', 'note', 'memories', 'agenda']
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
  const { posts, calendar, notes, monthlyGoals } = useAppServices();
  const { userId, room, refresh: refreshSession } = useSessionBootstrap();
  const [eventsWindow] = useState(createAgendaPrimaryDataWindow);
  const cachePrefix = `${room?.room_id ?? ''}:${userId ?? ''}`;
  const postsKey = `home-posts:${cachePrefix}`;
  const eventsKey = agendaEventCacheKey(room?.room_id ?? '', userId ?? '');
  const noteKey = `note:${cachePrefix}`;
  const monthlyGoalKey = `monthly-goal:${cachePrefix}`;
  const [state, setState] = useState<HomeState>(() => {
    const cachedPosts = readSessionData<CouplePost[]>(postsKey);
    const cachedEvents = readSessionData<CalendarEvent[]>(eventsKey);
    const cachedNote = readSessionData<CoupleNote | null>(noteKey);
    const cachedMonthlyGoal = readSessionData<MonthlyGoal | null>(monthlyGoalKey);
    return {
      ...initialState,
      posts: cachedPosts.hit ? cachedPosts.value : [],
      events: cachedEvents.hit && Array.isArray(cachedEvents.value) ? cachedEvents.value : [],
      note: cachedNote.hit ? cachedNote.value : null,
      monthlyGoal: cachedMonthlyGoal.hit ? cachedMonthlyGoal.value : null,
      postsStatus: cachedPosts.hit ? 'ready' : 'loading',
      eventsStatus: cachedEvents.hit && Array.isArray(cachedEvents.value) ? 'ready' : 'loading',
      noteStatus: cachedNote.hit ? 'ready' : 'loading',
      monthlyGoalStatus: cachedMonthlyGoal.hit ? 'ready' : 'loading'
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
    const goalUpdatedAt = timestamp(state.monthlyGoal?.updated_at);
    if (goalUpdatedAt) candidates.push({ section: 'monthly-goal', occurredAt: goalUpdatedAt });
    return candidates
      .filter((activity) => activity.occurredAt + HOME_ACTIVITY_WINDOW_MS > activityNow)
      .sort((left, right) => right.occurredAt - left.occurredAt)[0] ?? null;
  }, [activityNow, activityVersion, room?.room_id, state.monthlyGoal?.updated_at, state.note?.updated_at, state.posts]);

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
      const data = await loadAgendaEventDataset(
        calendar,
        room.room_id,
        userId,
        eventsWindow,
        force
      );
      setState((current) => ({
        ...current,
        events: Array.isArray(data) ? data : [],
        eventsStatus: 'ready'
      }));
    } catch {
      setState((current) => ({ ...current, eventsStatus: 'error' }));
    }
  }, [calendar, eventsKey, eventsWindow, room?.room_id, userId]);

  const loadNote = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    if (!force && !readSessionData<CoupleNote | null>(noteKey).hit) {
      setState((current) => ({ ...current, noteStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(noteKey, () => notes.get(room.room_id), force);
      setState((current) => ({ ...current, note: data, noteStatus: 'ready' }));
    } catch {
      setState((current) => ({ ...current, noteStatus: 'error' }));
    }
  }, [noteKey, notes, room?.room_id, userId]);

  const loadMonthlyGoal = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    if (!force && !readSessionData<MonthlyGoal | null>(monthlyGoalKey).hit) {
      setState((current) => ({ ...current, monthlyGoalStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(monthlyGoalKey, () => monthlyGoals.getCurrent(room.room_id), force);
      setState((current) => ({ ...current, monthlyGoal: data, monthlyGoalStatus: 'ready' }));
    } catch {
      setState((current) => ({ ...current, monthlyGoalStatus: 'error' }));
    }
  }, [monthlyGoalKey, monthlyGoals, room?.room_id, userId]);

  const loadContent = useCallback(async () => {
    await Promise.allSettled([loadPosts(), loadEvents(), loadNote(), loadMonthlyGoal()]);
  }, [loadEvents, loadMonthlyGoal, loadNote, loadPosts]);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setState((current) => ({ ...current, isRefreshing: true }));
    await Promise.allSettled([
      loadPosts(true),
      loadEvents(true),
      loadNote(true),
      loadMonthlyGoal(true),
      refreshSession({ silent: true })
    ]);
    if (!silent) setState((current) => ({ ...current, isRefreshing: false }));
  }, [loadEvents, loadMonthlyGoal, loadNote, loadPosts, refreshSession]);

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
      monthlyGoals: true,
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
      },
      onMonthlyGoalsChanged: (change) => {
        if (change.eventType !== 'DELETE') markHomeActivity(room.room_id, 'monthly-goal', change.occurredAt);
        void loadMonthlyGoal(true);
      }
    });
  }, [loadEvents, loadMonthlyGoal, loadNote, loadPosts, room?.room_id]);

  useEffect(() => {
    const refreshOnFocus = () => void refresh(true);
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [refresh]);

  return {
    ...state,
    refresh,
    sectionOrder,
    eventsWindowEnd: eventsWindow.end.toISOString()
  };
}
