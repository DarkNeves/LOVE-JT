import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent, CoupleNote, CouplePost, MonthlyGoal, ResourceStatus } from '../../types/domain';
import {
  HOME_ACTIVITY_WINDOW_MS,
  type HomeActivity,
  type HomeSectionId,
  markHomeActivity,
  readHomeActivity
} from '../../utils/homeActivity';
import { isSessionDataAccessDenied, loadSessionData, readSessionData } from '../../utils/sessionDataCache';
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
  ['memories', 'smart-summary', 'agenda', 'monthly-goal', 'note'],
  ['agenda', 'note', 'smart-summary', 'memories', 'monthly-goal'],
  ['smart-summary', 'monthly-goal', 'memories', 'note', 'agenda'],
  ['note', 'monthly-goal', 'agenda', 'smart-summary', 'memories'],
  ['memories', 'monthly-goal', 'agenda', 'note', 'smart-summary'],
  ['agenda', 'smart-summary', 'memories', 'note', 'monthly-goal'],
  ['note', 'agenda', 'smart-summary', 'monthly-goal', 'memories'],
  ['monthly-goal', 'note', 'memories', 'smart-summary', 'agenda']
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

function getInitialSectionOrder(roomId: string | undefined, state: HomeState, now = Date.now()) {
  const timeSlotOrder = getCurrentTimeSlotOrder(new Date(now));
  if (!roomId) return timeSlotOrder;
  const candidates: HomeActivity[] = [];
  const stored = readHomeActivity(roomId);
  if (stored) candidates.push(stored);
  const newestPost = state.posts.reduce((latest, post) => Math.max(latest, timestamp(post.created_at)), 0);
  if (newestPost) candidates.push({ section: 'memories', occurredAt: newestPost });
  const noteUpdatedAt = timestamp(state.note?.updated_at);
  if (noteUpdatedAt) candidates.push({ section: 'note', occurredAt: noteUpdatedAt });
  const goalUpdatedAt = timestamp(state.monthlyGoal?.updated_at);
  if (goalUpdatedAt) candidates.push({ section: 'monthly-goal', occurredAt: goalUpdatedAt });
  const recentActivity = candidates
    .filter((activity) => activity.occurredAt + HOME_ACTIVITY_WINDOW_MS > now)
    .sort((left, right) => right.occurredAt - left.occurredAt)[0] ?? null;
  return recentActivity
    ? [recentActivity.section, ...timeSlotOrder.filter((section) => section !== recentActivity.section)]
    : timeSlotOrder;
}

export function useHomeData() {
  const { posts, calendar, notes, monthlyGoals } = useAppServices();
  const { userId, room, refresh: refreshSession } = useSessionBootstrap();
  const versions = useRef({ posts: 0, events: 0, note: 0, goal: 0 });
  useEffect(() => () => {
    for (const key of ['posts', 'events', 'note', 'goal'] as const) versions.current[key]++;
  }, []);
  const [eventsWindow] = useState(createAgendaPrimaryDataWindow);
  const cachePrefix = `${room?.room_id ?? ''}:${userId ?? ''}`;
  const postsKey = `home-posts:${cachePrefix}`;
  const eventsKey = agendaEventCacheKey(room?.room_id ?? '', userId ?? '', eventsWindow.key);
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
  const [sectionOrder] = useState<HomeSectionId[]>(() => getInitialSectionOrder(room?.room_id, state));

  const loadPosts = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    const version = ++versions.current.posts;
    if (!force && !readSessionData<CouplePost[]>(postsKey).hit) {
      setState((current) => ({ ...current, postsStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(postsKey, () => posts.list(room.room_id, userId, 4), force);
      if (version !== versions.current.posts) return;
      setState((current) => ({ ...current, posts: data, postsStatus: 'ready' }));
    } catch (reason) {
      if (version !== versions.current.posts) return;
      setState((current) => ({ ...current, postsStatus: 'error', ...(isSessionDataAccessDenied(reason) ? { posts: [] } : {}) }));
    }
  }, [posts, postsKey, room?.room_id, userId]);

  const loadEvents = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    const version = ++versions.current.events;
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
      if (version !== versions.current.events) return;
      setState((current) => ({
        ...current,
        events: Array.isArray(data) ? data : [],
        eventsStatus: 'ready'
      }));
    } catch (reason) {
      if (version !== versions.current.events) return;
      setState((current) => ({ ...current, eventsStatus: 'error', ...(isSessionDataAccessDenied(reason) ? { events: [] } : {}) }));
    }
  }, [calendar, eventsKey, eventsWindow, room?.room_id, userId]);

  const loadNote = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    const version = ++versions.current.note;
    if (!force && !readSessionData<CoupleNote | null>(noteKey).hit) {
      setState((current) => ({ ...current, noteStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(noteKey, () => notes.get(room.room_id), force);
      if (version !== versions.current.note) return;
      setState((current) => ({ ...current, note: data, noteStatus: 'ready' }));
    } catch (reason) {
      if (version !== versions.current.note) return;
      setState((current) => ({ ...current, noteStatus: 'error', ...(isSessionDataAccessDenied(reason) ? { note: null } : {}) }));
    }
  }, [noteKey, notes, room?.room_id, userId]);

  const loadMonthlyGoal = useCallback(async (force = false) => {
    if (!room?.room_id || !userId) return;
    const version = ++versions.current.goal;
    if (!force && !readSessionData<MonthlyGoal | null>(monthlyGoalKey).hit) {
      setState((current) => ({ ...current, monthlyGoalStatus: 'loading' }));
    }
    try {
      const data = await loadSessionData(monthlyGoalKey, () => monthlyGoals.getCurrent(room.room_id), force);
      if (version !== versions.current.goal) return;
      setState((current) => ({ ...current, monthlyGoal: data, monthlyGoalStatus: 'ready' }));
    } catch (reason) {
      if (version !== versions.current.goal) return;
      setState((current) => ({ ...current, monthlyGoalStatus: 'error', ...(isSessionDataAccessDenied(reason) ? { monthlyGoal: null } : {}) }));
    }
  }, [monthlyGoalKey, monthlyGoals, room?.room_id, userId]);

  const loadContent = useCallback(async () => {
    await Promise.allSettled([loadPosts(), loadEvents(), loadNote(), loadMonthlyGoal()]);
  }, [loadEvents, loadMonthlyGoal, loadNote, loadPosts]);

  useEffect(() => {
    if (!room?.room_id) return;
    return monthlyGoals.subscribeToDeletions(room.room_id, (ids) => {
      versions.current.goal += 1;
      setState((current) => ({
        ...current,
        monthlyGoal: current.monthlyGoal && ids.has(current.monthlyGoal.id) ? null : current.monthlyGoal,
        events: current.events.filter((event) => !event.monthly_goal_id || !ids.has(event.monthly_goal_id))
      }));
      void loadMonthlyGoal(true);
      void loadEvents(true);
    });
  }, [loadEvents, loadMonthlyGoal, monthlyGoals, room?.room_id]);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setState((current) => ({ ...current, isRefreshing: true }));
    await Promise.allSettled([
      loadPosts(!silent),
      loadEvents(!silent),
      loadNote(!silent),
      loadMonthlyGoal(!silent),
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
    return subscribeToRoomChanges({
      name: 'love-jt-home',
      roomId: room.room_id,
      posts: true,
      postDeletes: true,
      notes: true,
      events: true,
      monthlyGoals: true,
      onPostsChanged: (change) => {
        if (change.eventType === 'INSERT') markHomeActivity(room.room_id, 'memories', change.occurredAt);
        void loadPosts(true);
      },
      onPostDeleted: () => void loadPosts(true),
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
    const refreshOnFocus = () => { if (document.visibilityState === 'visible') void refresh(true); };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    window.addEventListener('online', refreshOnFocus);
    return () => {
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnFocus);
      window.removeEventListener('online', refreshOnFocus);
    };
  }, [refresh]);

  return {
    ...state,
    refresh,
    sectionOrder,
    eventsWindowEnd: eventsWindow.end.toISOString()
  };
}
