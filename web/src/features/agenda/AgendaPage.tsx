import { BellOff, BellRing, CalendarDays, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { Modal } from '../../components/common/Modal';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent } from '../../types/domain';
import { dateKeyInTimeZone, formatEventDate, localDateInputValue } from '../../utils/date';
import {
  expandCalendarEventOccurrences,
  type CalendarEventOccurrence
} from '../../utils/eventRecurrence';
import {
  clearSessionDataByPrefix,
  isSessionDataAccessDenied,
  loadSessionData,
  readSessionData,
  writeSessionData
} from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { AgendaEventCard } from './AgendaEventCard';
import { AgendaListView } from './AgendaListView';
import { bucketAgendaOccurrences, bucketUpcomingSummaryOccurrences } from './agendaFilters';
import { deriveBoundedAgendaListOccurrences } from './agendaOccurrenceSelectors';
import {
  AgendaShell,
  type AgendaFilterId,
  type AgendaViewMode
} from './AgendaShell';
import { AgendaDayView, AgendaWeekView } from './AgendaTimelineViews';
import { CalendarMonth } from './CalendarMonth';
import { EventComposerModal } from './EventComposerModal';
import { useAgendaReminders } from './useAgendaReminders';
import { AgendaMemoriesSection, AgendaSpecialDatesSection } from './AgendaDomainSections';
import { deriveAgendaSpecialDates, filterAgendaSpecialDates, groupAgendaMemories } from './agendaDomainSelectors';
import { AGENDA_MEMORY_LIMIT, useAgendaMemories } from './useAgendaMemories';
import {
  AGENDA_EVENT_QUERY_LIMIT,
  agendaEventCacheKey,
  createAgendaPrimaryDataWindow,
  loadAgendaEventDataset
} from './agendaData';

interface OccurrenceWindow {
  start: Date;
  end: Date;
  key: string;
}

interface AgendaNavigationState {
  agendaOrigin?: 'home';
  openComposer?: boolean;
  openAgendaEvent?: CalendarEventOccurrence;
  agendaDate?: string;
  agendaMode?: AgendaViewMode;
}

function dateAtLocalNoon(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

function navigationDate(value?: string) {
  if (!value) return dateAtLocalNoon(new Date());
  const parsed = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? dateAtLocalNoon(new Date()) : parsed;
}

function startOfWeek(date: Date) {
  const start = dateAtLocalNoon(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function monthOccurrenceWindow(month: Date): OccurrenceWindow {
  const start = new Date(month.getFullYear(), month.getMonth(), -1);
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 3);
  return {
    start,
    end,
    key: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
  };
}

function dayOccurrenceWindow(date: Date): OccurrenceWindow {
  const day = dateAtLocalNoon(date);
  // The small guard keeps event-timezone calendar dates complete; rendering
  // below still retains only the requested day.
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1);
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 2);
  return { start, end, key: `day:${localDateInputValue(day)}` };
}

function weekOccurrenceWindow(date: Date): OccurrenceWindow {
  const firstDay = startOfWeek(date);
  // Match the Month view's bounded timezone guard at both period edges.
  const start = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() - 1);
  const end = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + 8);
  return { start, end, key: `week:${localDateInputValue(firstDay)}` };
}

function periodOccurrenceWindow(date: Date, mode: AgendaViewMode) {
  if (mode === 'day') return dayOccurrenceWindow(date);
  if (mode === 'week') return weekOccurrenceWindow(date);
  return monthOccurrenceWindow(new Date(date.getFullYear(), date.getMonth(), 1));
}

function weekDateKeys(date: Date) {
  const firstDay = startOfWeek(date);
  return new Set(Array.from({ length: 7 }, (_, index) => {
    const day = new Date(firstDay);
    day.setDate(day.getDate() + index);
    return localDateInputValue(day);
  }));
}

function windowContains(container: OccurrenceWindow, candidate: OccurrenceWindow) {
  return candidate.start >= container.start && candidate.end <= container.end;
}

export function AgendaPage({ active = true, initialComposerOpen = false, onComposerClosed }: { active?: boolean; initialComposerOpen?: boolean; onComposerClosed?: () => void }) {
  const presentationId = useId();
  // The + presentation can coexist with a mounted/cached Agenda tab.
  // Give its subscriptions separate ownership without changing the tab's channels.
  const subscriptionName = initialComposerOpen ? `love-jt-agenda:${presentationId}` : 'love-jt-agenda';
  const memoriesSubscriptionName = initialComposerOpen ? `love-jt-agenda-memories:${presentationId}` : undefined;
  const location = useLocation();
  const navigate = useNavigate();
  const navigationState = location.state as AgendaNavigationState | null;
  const fromHome = active && navigationState?.agendaOrigin === 'home';
  const openComposerFromNavigation = active && Boolean(navigationState?.openComposer);
  const openEventFromNavigation = active ? navigationState?.openAgendaEvent ?? null : null;
  const { calendar } = useAppServices();
  const { room, userId, user, partner } = useSessionBootstrap();
  const [dataWindow] = useState(createAgendaPrimaryDataWindow);
  const cacheKey = agendaEventCacheKey(room?.room_id ?? '', userId ?? '', dataWindow.key);
  const cached = readSessionData<CalendarEvent[]>(cacheKey);
  const [events, setEvents] = useState<CalendarEvent[]>(() => cached.hit ? cached.value : []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cached.hit ? 'ready' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isComposerOpen, setIsComposerOpen] = useState(initialComposerOpen || openComposerFromNavigation);
  const composerWasOpen = useRef(false);
  useEffect(() => {
    if (!onComposerClosed) return;
    if (isComposerOpen || openComposerFromNavigation) composerWasOpen.current = true;
    else if (composerWasOpen.current) onComposerClosed();
  }, [isComposerOpen, openComposerFromNavigation, onComposerClosed]);
  const [composerEvent, setComposerEvent] = useState<CalendarEvent | null>(null);
  const [mode, setMode] = useState<AgendaViewMode>(navigationState?.agendaMode ?? 'month');
  const [activeFilter, setActiveFilter] = useState<AgendaFilterId>('all');
  const [cursorDate, setCursorDate] = useState(() => navigationDate(navigationState?.agendaDate));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [periodEvents, setPeriodEvents] = useState<CalendarEvent[]>([]);
  const [periodEventsWindow, setPeriodEventsWindow] = useState<OccurrenceWindow | null>(null);
  const [periodRequestKey, setPeriodRequestKey] = useState<string | null>(null);
  const [periodStatus, setPeriodStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventOccurrence | null>(openEventFromNavigation);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const handledDeepLinkRef = useRef<string | null>(null);
  const consumedNavigationRef = useRef<string | null>(null);
  const wasActiveRef = useRef(false);
  const eventsRequestRef = useRef(0);
  const periodRequestRef = useRef(0);
  const periodEventsWindowRef = useRef<OccurrenceWindow | null>(null);
  const periodPendingWindowRef = useRef<OccurrenceWindow | null>(null);
  const reminders = useAgendaReminders();
  const requestedEventId = new URLSearchParams(location.search).get('event');
  const displayedMonth = useMemo(
    () => new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1),
    [cursorDate]
  );
  const currentMonthWindow = useMemo(() => monthOccurrenceWindow(displayedMonth), [displayedMonth]);
  const activePeriodWindow = useMemo(
    () => periodOccurrenceWindow(cursorDate, mode),
    [cursorDate, mode]
  );
  const memoryRange = useMemo(() => {
    if (mode === 'week') {
      const start = startOfWeek(cursorDate);
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      return { from: localDateInputValue(start), to: localDateInputValue(end) };
    }
    if (mode === 'day') {
      const day = localDateInputValue(cursorDate);
      return { from: day, to: day };
    }
    return {
      from: localDateInputValue(displayedMonth),
      to: localDateInputValue(new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() + 1, 0))
    };
  }, [cursorDate, displayedMonth, mode]);
  const todayDateKey = localDateInputValue(new Date());
  const yesterdayDateKey = useMemo(() => {
    const yesterday = new Date(`${todayDateKey}T12:00:00`);
    yesterday.setDate(yesterday.getDate() - 1);
    return localDateInputValue(yesterday);
  }, [todayDateKey]);
  const domainMemories = useAgendaMemories(memoryRange.from, memoryRange.to < todayDateKey ? memoryRange.to : yesterdayDateKey,
    mode !== 'list' && memoryRange.from < todayDateKey, memoriesSubscriptionName);
  const memoriesByDate = useMemo(() => groupAgendaMemories(domainMemories.items, todayDateKey), [domainMemories.items, todayDateKey]);
  const memoryDateKeys = useMemo(() => new Set(memoriesByDate.keys()), [memoriesByDate]);
  const memoryFocusDate = mode === 'day' ? localDateInputValue(cursorDate) : mode === 'month' ? selectedDate : null;
  const pastMemoryFocusDate = memoryFocusDate && memoryFocusDate < todayDateKey ? memoryFocusDate : null;

  useLayoutEffect(() => {
    const entering = active && !wasActiveRef.current;
    wasActiveRef.current = active;
    // A cached tab must not reopen an old week; explicit date links still win.
    if (entering && mode === 'week' && !(navigationState?.agendaDate && consumedNavigationRef.current !== location.key)) {
      setCursorDate(dateAtLocalNoon(new Date()));
      setSelectedDate(null);
    }
  }, [active, location.key, mode, navigationState?.agendaDate]);

  useEffect(() => {
    if (!active || consumedNavigationRef.current === location.key || !navigationState
      || !(navigationState.agendaMode || navigationState.agendaDate || openComposerFromNavigation || openEventFromNavigation)) return;
    consumedNavigationRef.current = location.key;
    if (navigationState.agendaMode) setMode(navigationState.agendaMode);
    if (navigationState.agendaDate) setCursorDate(navigationDate(navigationState.agendaDate));
    if (openComposerFromNavigation) {
      setComposerEvent(null);
      setIsComposerOpen(true);
    }
    if (openEventFromNavigation) {
      handledDeepLinkRef.current = String(
        openEventFromNavigation.source_event_id || openEventFromNavigation.id
      );
      setDeleteError(null);
      setIsConfirmingDelete(false);
      setSelectedEvent(openEventFromNavigation);
    }
    // Only the active route may consume instructions. Cached tab locations can
    // still hold old parameters after system back has already returned to Home.
    const { agendaMode: _mode, agendaDate: _date, openComposer: _composer, openAgendaEvent: _event, ...retainedState } = navigationState;
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true,
      state: Object.keys(retainedState).length ? retainedState : null });
  }, [
    active,
    location.key,
    location.pathname,
    location.search,
    location.hash,
    navigate,
    navigationState,
    openComposerFromNavigation,
    openEventFromNavigation
  ]);

  useEffect(() => {
    if (active) return;
    setIsComposerOpen(false);
    setSelectedEvent(null);
    setIsConfirmingDelete(false);
  }, [active]);

  const load = useCallback(async (refreshing = false, silent = false) => {
    if (!room?.room_id || !userId) return;
    const requestId = ++eventsRequestRef.current;
    if (refreshing && !silent) setIsRefreshing(true);
    else if (!readSessionData<CalendarEvent[]>(cacheKey).hit) setStatus('loading');
    setError(null);
    try {
      const data = await loadAgendaEventDataset(
        calendar,
        room.room_id,
        userId,
        dataWindow,
        refreshing
      );
      if (eventsRequestRef.current !== requestId) return;
      setEvents(data);
      setStatus('ready');
    } catch (reason) {
      if (eventsRequestRef.current !== requestId) return;
      if (isSessionDataAccessDenied(reason)) setEvents([]);
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar a agenda.');
      setStatus('error');
    } finally {
      if (eventsRequestRef.current === requestId) setIsRefreshing(false);
    }
  }, [cacheKey, calendar, dataWindow, room?.room_id, userId]);

  const loadPeriodWindow = useCallback(async (range: OccurrenceWindow, refreshing = false) => {
    if (!room?.room_id || !userId) return;
    if (windowContains(dataWindow, range)) {
      periodRequestRef.current += 1;
      setPeriodEvents([]);
      periodEventsWindowRef.current = null;
      periodPendingWindowRef.current = null;
      setPeriodEventsWindow(null);
      setPeriodRequestKey(null);
      setPeriodError(null);
      setPeriodStatus('ready');
      return;
    }
    const loadedPeriodWindow = periodEventsWindowRef.current;
    if (!refreshing && loadedPeriodWindow && windowContains(loadedPeriodWindow, range)) {
      setPeriodRequestKey(range.key);
      setPeriodError(null);
      setPeriodStatus('ready');
      return;
    }
    const pendingPeriodWindow = periodPendingWindowRef.current;
    if (!refreshing && pendingPeriodWindow && windowContains(pendingPeriodWindow, range)) {
      setPeriodRequestKey(range.key);
      setPeriodError(null);
      setPeriodStatus('loading');
      return;
    }

    const requestId = ++periodRequestRef.current;
    periodPendingWindowRef.current = range;
    const cacheScope = range.key.startsWith('day:') || range.key.startsWith('week:')
      ? 'period'
      : 'month';
    const periodCacheKey = `${cacheKey}:${cacheScope}:${range.key}`;
    const cachedPeriod = readSessionData<CalendarEvent[]>(periodCacheKey);
    setPeriodRequestKey(range.key);
    if (cachedPeriod.hit) {
      setPeriodEvents(cachedPeriod.value);
      periodEventsWindowRef.current = range;
      setPeriodEventsWindow(range);
      setPeriodStatus('ready');
    } else {
      setPeriodEvents([]);
      setPeriodStatus('loading');
    }
    setPeriodError(null);

    try {
      const data = await loadSessionData(
        periodCacheKey,
        () => calendar.listUpcoming(room.room_id, userId, {
          from: range.start.toISOString(),
          to: range.end.toISOString(),
          limit: AGENDA_EVENT_QUERY_LIMIT,
          includeRecurringSources: true
        }),
        refreshing
      );
      if (periodRequestRef.current !== requestId) return;
      periodPendingWindowRef.current = null;
      setPeriodEvents(data);
      periodEventsWindowRef.current = range;
      setPeriodEventsWindow(range);
      setPeriodStatus('ready');
    } catch (reason) {
      if (periodRequestRef.current !== requestId) return;
      if (isSessionDataAccessDenied(reason)) setPeriodEvents([]);
      periodPendingWindowRef.current = null;
      setPeriodError(reason instanceof Error ? reason.message : 'Não foi possível carregar este período.');
      setPeriodStatus('error');
    }
  }, [cacheKey, calendar, dataWindow, room?.room_id, userId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const resume = () => {
      if (!active || document.visibilityState !== 'visible') return;
      void load(false, true);
      if (mode !== 'list') void loadPeriodWindow(activePeriodWindow);
    };
    resume();
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [active, activePeriodWindow, load, loadPeriodWindow, mode]);
  useEffect(() => {
    if (mode !== 'list') void loadPeriodWindow(activePeriodWindow);
  }, [activePeriodWindow, loadPeriodWindow, mode]);
  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: subscriptionName,
      roomId: room.room_id,
      events: true,
      onEventsChanged: () => {
        void load(true, true);
        if (mode !== 'list') void loadPeriodWindow(activePeriodWindow, true);
      }
    });
  }, [activePeriodWindow, load, loadPeriodWindow, mode, room?.room_id, subscriptionName]);

  useEffect(() => {
    if (!active || !requestedEventId || handledDeepLinkRef.current === requestedEventId) return;
    const requestedEvent = events.find((event) => String(event.id) === requestedEventId);
    if (!requestedEvent) return;
    handledDeepLinkRef.current = requestedEventId;
    const eventDate = dateKeyInTimeZone(requestedEvent.start_time, requestedEvent.start_timezone);
    setSelectedDate(eventDate);
    const parsedEventDate = new Date(`${eventDate}T12:00:00`);
    if (!Number.isNaN(parsedEventDate.getTime())) setCursorDate(parsedEventDate);
  }, [active, events, requestedEventId]);

  const currentMonthUsesPrimaryWindow = windowContains(dataWindow, currentMonthWindow);
  const currentMonthUsesExtendedWindow = Boolean(
    periodEventsWindow && windowContains(periodEventsWindow, currentMonthWindow)
  );
  const shouldExpandMonth = mode === 'month';
  const primaryMonthOccurrences = useMemo(() => (
    shouldExpandMonth && currentMonthUsesPrimaryWindow
      ? expandCalendarEventOccurrences(
          events,
          currentMonthWindow.start,
          currentMonthWindow.end,
          { maxOccurrences: 2000 }
        )
      : []
  ), [currentMonthUsesPrimaryWindow, currentMonthWindow, events, shouldExpandMonth]);
  const extendedMonthOccurrences = useMemo(() => (
    shouldExpandMonth && currentMonthUsesExtendedWindow
      ? expandCalendarEventOccurrences(
        periodEvents,
        currentMonthWindow.start,
        currentMonthWindow.end,
        { maxOccurrences: 2000 }
        )
      : []
  ), [currentMonthUsesExtendedWindow, currentMonthWindow, periodEvents, shouldExpandMonth]);
  const monthOccurrences = useMemo(() => {
    const monthPrefix = currentMonthWindow.key;
    const source = currentMonthUsesPrimaryWindow ? primaryMonthOccurrences : extendedMonthOccurrences;
    return source.filter((event) => (
      dateKeyInTimeZone(event.start_time, event.start_timezone).startsWith(monthPrefix)
    ));
  }, [currentMonthUsesPrimaryWindow, currentMonthWindow.key, extendedMonthOccurrences, primaryMonthOccurrences]);
  const monthOccurrenceBuckets = useMemo(
    () => bucketAgendaOccurrences(monthOccurrences, userId),
    [monthOccurrences, userId]
  );
  const calendarEvents = monthOccurrenceBuckets[activeFilter];
  const selectedDateEvents = useMemo(
    () => selectedDate
      ? calendarEvents.filter((event) => dateKeyInTimeZone(event.start_time, event.start_timezone) === selectedDate)
      : [],
    [calendarEvents, selectedDate]
  );
  const isTimelineMode = mode === 'day' || mode === 'week';
  const activePeriodUsesPrimaryWindow = windowContains(dataWindow, activePeriodWindow);
  const activePeriodUsesExtendedWindow = Boolean(
    periodEventsWindow && windowContains(periodEventsWindow, activePeriodWindow)
  );
  const timelineOccurrences = useMemo(() => {
    if (!isTimelineMode) return [];
    const source = activePeriodUsesPrimaryWindow
      ? events
      : activePeriodUsesExtendedWindow ? periodEvents : [];
    return expandCalendarEventOccurrences(
      source,
      activePeriodWindow.start,
      activePeriodWindow.end,
      { maxOccurrences: mode === 'day' ? 400 : 1200 }
    );
  }, [
    activePeriodUsesExtendedWindow,
    activePeriodUsesPrimaryWindow,
    activePeriodWindow,
    events,
    isTimelineMode,
    mode,
    periodEvents
  ]);
  const timelineOccurrenceBuckets = useMemo(
    () => bucketAgendaOccurrences(timelineOccurrences, userId),
    [timelineOccurrences, userId]
  );
  const filteredTimelineOccurrences = timelineOccurrenceBuckets[activeFilter];
  const focusedDateKey = localDateInputValue(cursorDate);
  const focusedDayEvents = useMemo(
    () => filteredTimelineOccurrences.filter((event) => (
      dateKeyInTimeZone(event.start_time, event.start_timezone) === focusedDateKey
    )),
    [filteredTimelineOccurrences, focusedDateKey]
  );
  const visibleWeekDateKeys = useMemo(() => weekDateKeys(cursorDate), [cursorDate]);
  const focusedWeekEvents = useMemo(
    () => filteredTimelineOccurrences.filter((event) => (
      visibleWeekDateKeys.has(dateKeyInTimeZone(event.start_time, event.start_timezone))
    )),
    [filteredTimelineOccurrences, visibleWeekDateKeys]
  );
  const agendaReferenceTime = useMemo(() => new Date(), [events]);
  const listOccurrences = useMemo(
    () => deriveBoundedAgendaListOccurrences(events, agendaReferenceTime, dataWindow.end),
    [agendaReferenceTime, dataWindow.end, events]
  );
  const upcomingSummaryBuckets = useMemo(
    () => bucketUpcomingSummaryOccurrences(listOccurrences, userId, agendaReferenceTime),
    [agendaReferenceTime, listOccurrences, userId]
  );
  const upcomingEvents = upcomingSummaryBuckets[mode === 'list' ? 'list' : 'default'][activeFilter];
  const specialDateOccurrences = mode === 'month' ? monthOccurrences : mode === 'list' ? listOccurrences : timelineOccurrences;
  const specialDateStart = useMemo(() => mode === 'list' ? new Date(`${todayDateKey}T00:00:00`) : activePeriodWindow.start,
    [activePeriodWindow, mode, todayDateKey]);
  const specialDateEnd = mode === 'list' ? dataWindow.end : activePeriodWindow.end;
  const derivedSpecialDates = useMemo(() => deriveAgendaSpecialDates({
    room, user, partner, start: specialDateStart, end: specialDateEnd,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', events: specialDateOccurrences
  }), [partner, room, specialDateOccurrences, specialDateStart, specialDateEnd, user]);
  const filteredSpecialDates = useMemo(() => filterAgendaSpecialDates(derivedSpecialDates, activeFilter), [activeFilter, derivedSpecialDates]);
  const visibleSpecialDates = useMemo(() => {
    if (mode === 'month') return filteredSpecialDates.filter((item) => selectedDate
      ? item.date === selectedDate : item.date.startsWith(currentMonthWindow.key));
    if (mode === 'week') return filteredSpecialDates.filter((item) => visibleWeekDateKeys.has(item.date));
    if (mode === 'day') return filteredSpecialDates.filter((item) => item.date === focusedDateKey);
    const seen = new Set<string>();
    return filteredSpecialDates.filter((item) => {
      const sourceId = item.source.kind === 'relationship' ? item.source.roomId : item.source.userId;
      if (item.date < todayDateKey || seen.has(sourceId)) return false;
      seen.add(sourceId);
      return true;
    });
  }, [currentMonthWindow.key, filteredSpecialDates, focusedDateKey, mode, selectedDate, todayDateKey, visibleWeekDateKeys]);
  const visibleEvents = selectedDate ? selectedDateEvents : upcomingEvents;
  const currentMonthStatus = currentMonthUsesPrimaryWindow
    ? status
    : periodRequestKey === currentMonthWindow.key ? periodStatus : 'loading';
  const currentMonthError = currentMonthUsesPrimaryWindow ? error : periodError;
  const activePeriodStatus = activePeriodUsesPrimaryWindow
    ? status
    : periodRequestKey === activePeriodWindow.key ? periodStatus : 'loading';
  const activePeriodError = activePeriodUsesPrimaryWindow ? error : periodError;
  const selectedEventFormatted = useMemo(
    () => selectedEvent ? formatEventDate(selectedEvent.start_time, selectedEvent.start_timezone) : null,
    [selectedEvent]
  );
  const selectCalendarDate = useCallback((date: string) => {
    setSelectedDate((current) => current === date ? null : date);
  }, []);

  const changeCalendarMonth = useCallback((nextMonth: Date) => {
    setCursorDate(dateAtLocalNoon(nextMonth));
    setSelectedDate(null);
  }, []);

  const changeAgendaMode = useCallback((nextMode: AgendaViewMode) => {
    if (nextMode === 'week') {
      setCursorDate(dateAtLocalNoon(new Date()));
    } else if (nextMode === 'day' && selectedDate) {
      const selected = new Date(`${selectedDate}T12:00:00`);
      if (!Number.isNaN(selected.getTime())) setCursorDate(selected);
    }
    if (nextMode !== 'month') setSelectedDate(null);
    setMode(nextMode);
  }, [selectedDate]);

  const selectWeekDay = useCallback((date: string) => {
    const selected = new Date(`${date}T12:00:00`);
    if (!Number.isNaN(selected.getTime())) setCursorDate(selected);
    setSelectedDate(null);
    setMode('day');
  }, []);

  const retryActivePeriod = useCallback(() => {
    if (activePeriodUsesPrimaryWindow) void load(true);
    else void loadPeriodWindow(activePeriodWindow, true);
  }, [activePeriodUsesPrimaryWindow, activePeriodWindow, load, loadPeriodWindow]);

  const refreshAgenda = useCallback(() => {
    void load(true);
    void domainMemories.refresh();
    if (mode !== 'list' && !activePeriodUsesPrimaryWindow) {
      void loadPeriodWindow(activePeriodWindow, true);
    }
  }, [activePeriodUsesPrimaryWindow, activePeriodWindow, domainMemories.refresh, load, loadPeriodWindow, mode]);

  const openEvent = useCallback((event: CalendarEventOccurrence) => {
    setDeleteError(null);
    setIsConfirmingDelete(false);
    setSelectedEvent(event);
  }, []);

  const openCreateComposer = useCallback(() => {
    setComposerEvent(null);
    setIsComposerOpen(true);
  }, []);

  const closeEventDialog = useCallback(() => {
    if (isDeletingEvent) return;
    setSelectedEvent(null);
    setIsConfirmingDelete(false);
    setDeleteError(null);
  }, [isDeletingEvent]);

  const deleteSelectedEvent = useCallback(async () => {
    if (!selectedEvent || !room?.room_id) return;
    setIsDeletingEvent(true);
    setDeleteError(null);
    try {
      await calendar.remove(selectedEvent.id, room.room_id);
      eventsRequestRef.current += 1;
      periodRequestRef.current += 1;
      clearSessionDataByPrefix(agendaEventCacheKey(room.room_id, userId ?? ''));
      setEvents((current) => {
        const next = current.filter((event) => event.id !== selectedEvent.id);
        writeSessionData(cacheKey, next);
        return next;
      });
      setPeriodEvents((current) => current.filter((event) => event.id !== selectedEvent.id));
      setSelectedEvent(null);
      setIsConfirmingDelete(false);
    } catch {
      setDeleteError('Não foi possível excluir o evento. Tente novamente.');
    } finally {
      setIsDeletingEvent(false);
    }
  }, [cacheKey, calendar, room?.room_id, selectedEvent, userId]);

  const saveEventToAgenda = useCallback((saved: CalendarEvent) => {
    const sortEvents = (items: CalendarEvent[]) => [...items].sort(
      (left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
    );
    const upsert = (items: CalendarEvent[]) => {
      const unique = new Map(items.map((item) => [item.id, item]));
      unique.set(saved.id, saved);
      return sortEvents([...unique.values()]);
    };
    eventsRequestRef.current += 1;
    periodRequestRef.current += 1;
    clearSessionDataByPrefix(agendaEventCacheKey(room?.room_id ?? '', userId ?? ''));
    setEvents((current) => {
      const next = upsert(current);
      writeSessionData(cacheKey, next);
      return next;
    });

    setPeriodEvents((current) => upsert(current));
    setComposerEvent(null);
  }, [cacheKey, room?.room_id, userId]);

  return (
    <PageTransition>
      <div className="app-page agenda-page">
        <AgendaShell
          mode={mode}
          activeFilter={activeFilter}
          onModeChange={changeAgendaMode}
          onFilterChange={setActiveFilter}
          onCreate={openCreateComposer}
          onBack={fromHome ? () => navigate(-1) : undefined}
        >
          {mode === 'month' ? (
            <>
              {currentMonthStatus === 'loading' ? <p className="agenda-period-state" role="status">Carregando eventos do mês…</p> : null}
              {currentMonthStatus === 'error' ? (
                <button
                  className="agenda-period-state is-error"
                  type="button"
                  onClick={retryActivePeriod}
                >
                  {currentMonthError ?? 'Não foi possível carregar este mês.'} Tentar novamente
                </button>
              ) : null}
              <CalendarMonth
                month={displayedMonth}
                events={calendarEvents}
                selectedDate={selectedDate}
                onMonthChange={changeCalendarMonth}
                onSelectDate={selectCalendarDate}
                specialDates={filteredSpecialDates}
                memoryDates={memoryDateKeys}
              />
            </>
          ) : mode === 'list' ? (
            status === 'loading' ? (
              <ContentSkeleton variant="agenda" label="Organizando seus eventos…" />
            ) : status === 'error' ? (
              <ErrorState message={error ?? undefined} onRetry={() => void load()} />
            ) : (
              <AgendaListView
                events={listOccurrences}
                referenceTime={agendaReferenceTime}
                activeFilter={activeFilter}
                userId={userId}
                requestedEventId={requestedEventId}
                onOpenEvent={openEvent}
              />
            )
          ) : activePeriodStatus === 'loading' ? (
            <ContentSkeleton variant="agenda" label={mode === 'day' ? 'Organizando este dia…' : 'Organizando esta semana…'} />
          ) : activePeriodStatus === 'error' ? (
            <ErrorState message={activePeriodError ?? undefined} onRetry={retryActivePeriod} />
          ) : mode === 'day' ? (
            <AgendaDayView
              key={focusedDateKey}
              active={active}
              date={focusedDateKey}
              events={focusedDayEvents}
              onOpenEvent={openEvent}
            />
          ) : (
            <AgendaWeekView
              active={active}
              anchorDate={cursorDate}
              events={focusedWeekEvents}
              onOpenEvent={openEvent}
              onSelectDay={selectWeekDay}
            />
          )}
        </AgendaShell>

        <AgendaSpecialDatesSection items={visibleSpecialDates} />
        <AgendaMemoriesSection items={pastMemoryFocusDate ? memoriesByDate.get(pastMemoryFocusDate) ?? [] : []}
          date={pastMemoryFocusDate} status={domainMemories.status} onRetry={() => void domainMemories.refresh()}
          user={user} partner={partner} userId={userId} limited={domainMemories.items.length >= AGENDA_MEMORY_LIMIT} />

        {reminders.status === 'available' || reminders.status === 'activating' || reminders.status === 'error' ? (
          <section className="agenda-reminder-prompt" aria-labelledby="agenda-reminder-title">
            <span aria-hidden="true"><BellRing /></span>
            <div>
              <h2 id="agenda-reminder-title">Receba lembretes dos nossos momentos</h2>
              <p>Recebam um carinho 2 dias antes e na véspera dos próximos planos, mesmo com o Love JT fechado.</p>
              {reminders.error ? <small role="alert">{reminders.error}</small> : null}
            </div>
            <div className="agenda-reminder-prompt__actions">
              <Button icon={<BellRing size={16} />} onClick={() => void reminders.activate()} isLoading={reminders.isActivating}>
                {reminders.status === 'error' ? 'Tentar novamente' : 'Ativar notificações'}
              </Button>
            </div>
          </section>
        ) : reminders.status === 'subscribed' ? null : reminders.status === 'denied' ? (
          <section className="agenda-reminder-prompt is-blocked" aria-labelledby="agenda-reminder-blocked-title">
            <span aria-hidden="true"><BellOff /></span>
            <div>
              <h2 id="agenda-reminder-blocked-title">Permissão de notificações bloqueada</h2>
              <p>Para receber os lembretes, permita notificações para o Love JT nas configurações deste navegador.</p>
            </div>
          </section>
        ) : reminders.status === 'unsupported' ? (
          <p className="agenda-reminder-state" role="status"><BellOff size={15} /> Notificações não são compatíveis com este navegador.</p>
        ) : null}

        <section className="agenda-list-section">
          <header>
            <div>
              <p className="eyebrow">{selectedDate ? 'DATA SELECIONADA' : 'A SEGUIR'}</p>
              <h2>{selectedDate ? 'Planos deste dia' : 'Próximos momentos'}</h2>
            </div>
            {selectedDate ? (
              <button className="text-button" type="button" onClick={() => setSelectedDate(null)}>
                <X size={15} aria-hidden="true" /> Ver todos
              </button>
            ) : null}
          </header>

          {(selectedDate ? currentMonthStatus : status) === 'loading' ? (
            <ContentSkeleton variant="agenda" label="Carregando seus planos…" />
          ) : (selectedDate ? currentMonthStatus : status) === 'error' ? (
            <ErrorState
              message={(selectedDate ? currentMonthError : error) ?? undefined}
              onRetry={() => selectedDate ? retryActivePeriod() : void load()}
            />
          ) : visibleEvents.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={activeFilter !== 'all'
                ? 'Nenhum evento neste filtro'
                : selectedDate ? 'Nada planejado neste dia' : 'Nada planejado ainda'}
              description={activeFilter !== 'all'
                ? 'Tente outro filtro para ver mais momentos.'
                : selectedDate ? 'Escolha outra data ou crie um novo momento.' : 'Quando vocês combinarem algo, ele aparece aqui.'}
              action={<Button variant="secondary" icon={<Plus size={17} />} onClick={openCreateComposer}>Planejar</Button>}
            />
          ) : (
            <div className="agenda-event-list">{visibleEvents.map((event) => (
              <AgendaEventCard
                key={event.occurrence_id}
                event={event}
                highlighted={String(event.id) === requestedEventId}
                onOpen={openEvent}
              />
            ))}</div>
          )}
        </section>

        {status === 'ready' ? (
          <button className="refresh-button" type="button" onClick={refreshAgenda} disabled={isRefreshing} aria-busy={isRefreshing}>
            <RefreshCw className={isRefreshing ? 'spin' : ''} size={16} aria-hidden="true" />
            {isRefreshing ? 'Atualizando…' : 'Atualizar agenda'}
          </button>
        ) : null}

        <EventComposerModal
          presentation={initialComposerOpen ? 'bottom-sheet' : 'modal'}
          isOpen={active && (isComposerOpen || openComposerFromNavigation)}
          event={composerEvent}
          reminders={reminders}
          onClose={() => {
            setIsComposerOpen(false);
            setComposerEvent(null);
          }}
          onSaved={saveEventToAgenda}
        />

        <Modal
          isOpen={active && Boolean(selectedEvent)}
          onClose={closeEventDialog}
          backdropVariant="light-blur"
          motionPreset="fast"
          size="sm"
          className="agenda-event-details-modal"
          title={isConfirmingDelete ? 'Excluir evento?' : selectedEvent?.title ?? 'Evento'}
          description={isConfirmingDelete
            ? 'Esse evento será removido da Agenda.'
            : selectedEventFormatted
              ? `${selectedEventFormatted.dateLabel} · ${selectedEventFormatted.timeLabel}`
              : undefined}
          footer={isConfirmingDelete ? (
            <>
              <Button variant="ghost" onClick={() => { setDeleteError(null); setIsConfirmingDelete(false); }} disabled={isDeletingEvent}>Cancelar</Button>
              <Button variant="danger" onClick={() => void deleteSelectedEvent()} isLoading={isDeletingEvent}>Excluir</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={closeEventDialog}>Fechar</Button>
              <Button
                variant="secondary"
                icon={<Pencil size={16} />}
                disabled={Boolean(selectedEvent?.monthly_goal_id)}
                onClick={() => {
                  if (!selectedEvent) return;
                  const sourceEvent = [...events, ...periodEvents]
                    .find((event) => event.id === selectedEvent.source_event_id);
                  setComposerEvent(sourceEvent ?? {
                    ...selectedEvent,
                    start_time: selectedEvent.source_start_time,
                    end_time: selectedEvent.source_end_time
                  });
                  setSelectedEvent(null);
                  setIsComposerOpen(true);
                }}
              >Editar</Button>
              <Button variant="danger" icon={<Trash2 size={16} />} disabled={Boolean(selectedEvent?.monthly_goal_id)} onClick={() => setIsConfirmingDelete(true)}>Excluir evento</Button>
            </>
          )}
        >
          {isConfirmingDelete ? (
            deleteError ? <p className="agenda-event-dialog__error" role="alert">{deleteError}</p> : null
          ) : selectedEvent ? (
            <div className="agenda-event-dialog__summary">
              {selectedEvent.monthly_goal_id ? <p>Esta conclusão acompanha a meta. Alterações devem ser feitas pela meta.</p> : null}
              <CalendarDays size={20} aria-hidden="true" />
              <div>
                <span>Quando</span>
                <strong>{selectedEventFormatted?.dateLabel}</strong>
                <small>{selectedEventFormatted?.timeLabel}</small>
                {selectedEvent.recurrence ? <small>Recorrente · editar altera a série</small> : null}
              </div>
            </div>
          ) : null}
        </Modal>
      </div>
    </PageTransition>
  );
}
