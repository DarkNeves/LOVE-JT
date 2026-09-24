import { BellOff, BellRing, CalendarDays, ChevronRight, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { Modal } from '../../components/common/Modal';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent } from '../../types/domain';
import { dateKeyInTimeZone, formatEventDate } from '../../utils/date';
import {
  expandCalendarEventOccurrences,
  type CalendarEventOccurrence
} from '../../utils/eventRecurrence';
import {
  clearSessionDataByPrefix,
  loadSessionData,
  readSessionData,
  writeSessionData
} from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { AgendaModePlaceholder, AgendaShell, type AgendaViewMode } from './AgendaShell';
import { CalendarMonth } from './CalendarMonth';
import { EventComposerModal } from './EventComposerModal';
import { useAgendaReminders } from './useAgendaReminders';

const MONTH_LABEL = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const DAY_LABEL = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const WEEK_MONTH_LABEL = new Intl.DateTimeFormat('pt-BR', { month: 'long' });
const DAY_MS = 86_400_000;
const UPCOMING_WINDOW_DAYS = 366;

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function dateAtLocalNoon(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

function startOfWeek(date: Date) {
  const start = dateAtLocalNoon(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function periodLabel(date: Date, mode: AgendaViewMode) {
  if (mode === 'month' || mode === 'list') return capitalize(MONTH_LABEL.format(date));
  if (mode === 'day') return capitalize(DAY_LABEL.format(date));

  const start = startOfWeek(date);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} de ${WEEK_MONTH_LABEL.format(start)} de ${start.getFullYear()}`;
  }
  return `${start.getDate()} de ${WEEK_MONTH_LABEL.format(start)} – ${end.getDate()} de ${WEEK_MONTH_LABEL.format(end)} de ${end.getFullYear()}`;
}

function shiftPeriod(date: Date, mode: AgendaViewMode, direction: -1 | 1) {
  if (mode === 'month' || mode === 'list') {
    return new Date(date.getFullYear(), date.getMonth() + direction, 1, 12);
  }
  const shifted = dateAtLocalNoon(date);
  shifted.setDate(shifted.getDate() + direction * (mode === 'week' ? 7 : 1));
  return shifted;
}

function occurrenceWindowForDate(date: string) {
  const localStart = new Date(`${date}T00:00:00`);
  return {
    start: new Date(localStart.getTime() - 2 * DAY_MS),
    end: new Date(localStart.getTime() + 3 * DAY_MS)
  };
}

function occurrencesOnDate(events: CalendarEvent[], date: string) {
  const range = occurrenceWindowForDate(date);
  return expandCalendarEventOccurrences(events, range.start, range.end, { maxOccurrences: 500 })
    .filter((event) => dateKeyInTimeZone(event.start_time, event.start_timezone) === date);
}

function EventCard({ event, highlighted = false, onOpen }: { event: CalendarEventOccurrence; highlighted?: boolean; onOpen: () => void }) {
  const date = new Date(event.start_time);
  const formatted = formatEventDate(event.start_time, event.start_timezone);
  let month = '';
  let day = '';
  try {
    const parts = new Intl.DateTimeFormat('pt-BR', {
      month: 'short', day: '2-digit', timeZone: event.start_timezone || undefined
    }).formatToParts(date);
    month = parts.find((part) => part.type === 'month')?.value ?? '';
    day = parts.find((part) => part.type === 'day')?.value ?? '';
  } catch {
    month = date.toLocaleDateString('pt-BR', { month: 'short' });
    day = String(date.getDate()).padStart(2, '0');
  }
  return (
    <button
      className={`agenda-event-card${highlighted ? ' is-highlighted' : ''}`}
      id={event.is_derived_occurrence
        ? `agenda-event-${event.occurrence_id.replace(/[^a-zA-Z0-9_-]/g, '-')}`
        : `agenda-event-${event.id}`}
      type="button"
      onClick={onOpen}
      aria-label={`Abrir evento ${event.title}`}
    >
      <time dateTime={event.start_time} className="agenda-event-card__date">
        <span>{month.replace('.', '').toUpperCase()}</span>
        <strong>{day}</strong>
      </time>
      <div className="agenda-event-card__details">
        <h3>{event.title}</h3>
        <p>{formatted.dateLabel} · {formatted.timeLabel}</p>
      </div>
      <ChevronRight className="agenda-event-card__chevron" size={17} aria-hidden="true" />
    </button>
  );
}

export function AgendaPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const openComposerFromNavigation = Boolean(
    (location.state as { openComposer?: boolean } | null)?.openComposer
  );
  const { calendar } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const cacheKey = `agenda:${room?.room_id ?? ''}:${userId ?? ''}`;
  const cached = readSessionData<CalendarEvent[]>(cacheKey);
  const [events, setEvents] = useState<CalendarEvent[]>(() => cached.hit ? cached.value : []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cached.hit ? 'ready' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isComposerOpen, setIsComposerOpen] = useState(openComposerFromNavigation);
  const [composerEvent, setComposerEvent] = useState<CalendarEvent | null>(null);
  const [mode, setMode] = useState<AgendaViewMode>('month');
  const [cursorDate, setCursorDate] = useState(() => dateAtLocalNoon(new Date()));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedDateEvents, setSelectedDateEvents] = useState<CalendarEventOccurrence[]>([]);
  const [selectedDateStatus, setSelectedDateStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const [selectedDateError, setSelectedDateError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventOccurrence | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const handledDeepLinkRef = useRef<string | null>(null);
  const eventsRequestRef = useRef(0);
  const selectedDateRequestRef = useRef(0);
  const reminders = useAgendaReminders();
  const requestedEventId = new URLSearchParams(location.search).get('event');

  useEffect(() => {
    if (!openComposerFromNavigation) return;
    setComposerEvent(null);
    setIsComposerOpen(true);
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [location.pathname, location.search, navigate, openComposerFromNavigation]);

  const load = useCallback(async (refreshing = false, silent = false) => {
    if (!room?.room_id || !userId) return;
    const requestId = ++eventsRequestRef.current;
    if (refreshing && !silent) setIsRefreshing(true);
    else if (!readSessionData<CalendarEvent[]>(cacheKey).hit) setStatus('loading');
    setError(null);
    try {
      const data = await loadSessionData(
        cacheKey,
        () => {
          const todayStart = new Date();
          todayStart.setHours(0, 0, 0, 0);
          return calendar.listUpcoming(room.room_id, userId, {
            from: todayStart.toISOString(),
            limit: 100,
            includeRecurringSources: true
          });
        },
        refreshing
      );
      if (eventsRequestRef.current !== requestId) return;
      setEvents(data);
      setStatus('ready');
    } catch (reason) {
      if (eventsRequestRef.current !== requestId) return;
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar a agenda.');
      setStatus('error');
    } finally {
      if (eventsRequestRef.current === requestId) setIsRefreshing(false);
    }
  }, [cacheKey, calendar, room?.room_id, userId]);

  const loadSelectedDate = useCallback(async (date: string, refreshing = false) => {
    if (!room?.room_id || !userId) return;
    const requestId = ++selectedDateRequestRef.current;
    const dayCacheKey = `agenda-day:${room.room_id}:${userId}:${date}`;
    if (!readSessionData<CalendarEventOccurrence[]>(dayCacheKey).hit) setSelectedDateStatus('loading');
    setSelectedDateError(null);

    try {
      const range = occurrenceWindowForDate(date);
      const data = await loadSessionData(
        dayCacheKey,
        async () => {
          const candidates = await calendar.listUpcoming(room.room_id, userId, {
            from: range.start.toISOString(),
            limit: 100,
            includeRecurringSources: true
          });
          return occurrencesOnDate(candidates, date);
        },
        refreshing
      );
      if (selectedDateRequestRef.current !== requestId) return;
      setSelectedDateEvents(data);
      setSelectedDateStatus('ready');
    } catch (reason) {
      if (selectedDateRequestRef.current !== requestId) return;
      setSelectedDateError(reason instanceof Error ? reason.message : 'Não foi possível carregar os planos deste dia.');
      setSelectedDateStatus('error');
    }
  }, [calendar, room?.room_id, userId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!selectedDate) {
      selectedDateRequestRef.current += 1;
      setSelectedDateEvents([]);
      setSelectedDateError(null);
      setSelectedDateStatus('ready');
      return;
    }
    void loadSelectedDate(selectedDate);
  }, [loadSelectedDate, selectedDate]);
  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-agenda',
      roomId: room.room_id,
      events: true,
      onEventsChanged: () => {
        void load(true, true);
        if (selectedDate) void loadSelectedDate(selectedDate, true);
      }
    });
  }, [load, loadSelectedDate, room?.room_id, selectedDate]);

  useEffect(() => {
    if (!requestedEventId || handledDeepLinkRef.current === requestedEventId) return;
    const requestedEvent = events.find((event) => String(event.id) === requestedEventId);
    if (!requestedEvent) return;
    handledDeepLinkRef.current = requestedEventId;
    const eventDate = dateKeyInTimeZone(requestedEvent.start_time, requestedEvent.start_timezone);
    setSelectedDate(eventDate);
    const parsedEventDate = new Date(`${eventDate}T12:00:00`);
    if (!Number.isNaN(parsedEventDate.getTime())) setCursorDate(parsedEventDate);
  }, [events, requestedEventId]);

  const upcomingEvents = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const rangeStart = new Date(todayStart.getTime() - 2 * DAY_MS);
    const rangeEnd = new Date(now.getTime() + UPCOMING_WINDOW_DAYS * DAY_MS);
    return expandCalendarEventOccurrences(events, rangeStart, rangeEnd, { maxOccurrences: 1000 })
      .filter((event) => {
        const start = new Date(event.start_time).getTime();
        const end = event.end_time ? new Date(event.end_time).getTime() : Number.NaN;
        if (start >= now.getTime() || (Number.isFinite(end) && end > now.getTime())) return true;
        if (!event.all_day) return false;
        const occurrenceDate = dateKeyInTimeZone(event.start_time, event.start_timezone);
        const currentDate = dateKeyInTimeZone(now.toISOString(), event.start_timezone);
        return occurrenceDate === currentDate;
      });
  }, [events]);
  const calendarEvents = useMemo(() => {
    const monthStart = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const monthEnd = new Date(cursorDate.getFullYear(), cursorDate.getMonth() + 1, 1);
    const expanded = expandCalendarEventOccurrences(
      events,
      new Date(monthStart.getTime() - 2 * DAY_MS),
      new Date(monthEnd.getTime() + 2 * DAY_MS),
      { maxOccurrences: 2000 }
    );
    const unique = new Map(expanded.map((event) => [event.occurrence_id, event]));
    for (const event of selectedDateEvents) unique.set(event.occurrence_id, event);
    return [...unique.values()];
  }, [cursorDate, events, selectedDateEvents]);
  const visibleEvents = selectedDate ? selectedDateEvents : upcomingEvents;
  const selectedEventFormatted = useMemo(
    () => selectedEvent ? formatEventDate(selectedEvent.start_time, selectedEvent.start_timezone) : null,
    [selectedEvent]
  );
  const currentPeriodLabel = useMemo(() => periodLabel(cursorDate, mode), [cursorDate, mode]);

  const navigatePeriod = useCallback((direction: -1 | 1) => {
    setCursorDate((current) => shiftPeriod(current, mode, direction));
    setSelectedDate(null);
  }, [mode]);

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
      selectedDateRequestRef.current += 1;
      clearSessionDataByPrefix(cacheKey);
      if (userId) {
        clearSessionDataByPrefix(`agenda-day:${room.room_id}:${userId}:`);
        clearSessionDataByPrefix(`home-events:${room.room_id}:${userId}`);
      }
      setEvents((current) => {
        const next = current.filter((event) => event.id !== selectedEvent.id);
        writeSessionData(cacheKey, next);
        return next;
      });
      setSelectedDateEvents((current) => {
        const next = current.filter((event) => event.id !== selectedEvent.id);
        if (selectedDate && userId) {
          writeSessionData(`agenda-day:${room.room_id}:${userId}:${selectedDate}`, next);
        }
        return next;
      });
      setSelectedEvent(null);
      setIsConfirmingDelete(false);
    } catch {
      setDeleteError('Não foi possível excluir o evento. Tente novamente.');
    } finally {
      setIsDeletingEvent(false);
    }
  }, [cacheKey, calendar, room?.room_id, selectedDate, selectedEvent, userId]);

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
    selectedDateRequestRef.current += 1;
    clearSessionDataByPrefix(cacheKey);
    if (room?.room_id && userId) {
      clearSessionDataByPrefix(`agenda-day:${room.room_id}:${userId}:`);
      clearSessionDataByPrefix(`home-events:${room.room_id}:${userId}`);
    }

    setEvents((current) => {
      const next = upsert(current);
      writeSessionData(cacheKey, next);
      return next;
    });

    setSelectedDateEvents((current) => {
      const withoutSaved = current.filter((item) => item.id !== saved.id);
      const savedOccurrences = selectedDate ? occurrencesOnDate([saved], selectedDate) : [];
      const unique = new Map(withoutSaved.map((item) => [item.occurrence_id, item]));
      for (const occurrence of savedOccurrences) unique.set(occurrence.occurrence_id, occurrence);
      const next = [...unique.values()].sort(
        (left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
      );
      if (selectedDate && room?.room_id && userId) {
        writeSessionData(`agenda-day:${room.room_id}:${userId}:${selectedDate}`, next);
      }
      return next;
    });
    setComposerEvent(null);
  }, [cacheKey, room?.room_id, selectedDate, userId]);

  return (
    <PageTransition>
      <div className="app-page agenda-page">
        <AgendaShell
          mode={mode}
          periodLabel={currentPeriodLabel}
          onModeChange={setMode}
          onPrevious={() => navigatePeriod(-1)}
          onNext={() => navigatePeriod(1)}
          onCreate={openCreateComposer}
        >
          {mode === 'month' ? (
            <CalendarMonth
              month={new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1)}
              events={calendarEvents}
              selectedDate={selectedDate}
              showHeader={false}
              onMonthChange={(nextMonth) => setCursorDate(dateAtLocalNoon(nextMonth))}
              onSelectDate={(date) => {
                const parsedDate = new Date(`${date}T12:00:00`);
                if (!Number.isNaN(parsedDate.getTime())) setCursorDate(parsedDate);
                setSelectedDate((current) => current === date ? null : date);
              }}
            />
          ) : <AgendaModePlaceholder mode={mode} />}
        </AgendaShell>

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
                <X size={15} /> Ver todos
              </button>
            ) : null}
          </header>

          {(selectedDate ? selectedDateStatus : status) === 'loading' ? (
            <ContentSkeleton variant="agenda" label="Carregando seus planos…" />
          ) : (selectedDate ? selectedDateStatus : status) === 'error' ? (
            <ErrorState
              message={(selectedDate ? selectedDateError : error) ?? undefined}
              onRetry={() => selectedDate ? void loadSelectedDate(selectedDate, true) : void load()}
            />
          ) : visibleEvents.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={selectedDate ? 'Nada planejado neste dia' : 'Nada planejado ainda'}
              description={selectedDate ? 'Escolha outra data ou crie um novo momento.' : 'Quando vocês combinarem algo, ele aparece aqui.'}
              action={<Button variant="secondary" icon={<Plus size={17} />} onClick={openCreateComposer}>Planejar</Button>}
            />
          ) : (
            <div className="agenda-event-list">{visibleEvents.map((event) => (
              <EventCard
                key={event.occurrence_id}
                event={event}
                highlighted={String(event.id) === requestedEventId}
                onOpen={() => {
                  setDeleteError(null);
                  setIsConfirmingDelete(false);
                  setSelectedEvent(event);
                }}
              />
            ))}</div>
          )}
        </section>

        {status === 'ready' ? (
          <button className="refresh-button" type="button" onClick={() => void load(true)} disabled={isRefreshing}>
            <RefreshCw className={isRefreshing ? 'spin' : ''} size={16} />
            {isRefreshing ? 'Atualizando…' : 'Atualizar agenda'}
          </button>
        ) : null}

        <EventComposerModal
          isOpen={isComposerOpen || openComposerFromNavigation}
          event={composerEvent}
          reminders={reminders}
          onClose={() => {
            setIsComposerOpen(false);
            setComposerEvent(null);
          }}
          onSaved={saveEventToAgenda}
        />

        <Modal
          isOpen={Boolean(selectedEvent)}
          onClose={closeEventDialog}
          backdropVariant="strong-blur"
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
                onClick={() => {
                  if (!selectedEvent) return;
                  const sourceEvent = events.find((event) => event.id === selectedEvent.source_event_id);
                  setComposerEvent(sourceEvent ?? {
                    ...selectedEvent,
                    start_time: selectedEvent.source_start_time,
                    end_time: selectedEvent.source_end_time
                  });
                  setSelectedEvent(null);
                  setIsComposerOpen(true);
                }}
              >Editar</Button>
              <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setIsConfirmingDelete(true)}>Excluir evento</Button>
            </>
          )}
        >
          {isConfirmingDelete ? (
            deleteError ? <p className="agenda-event-dialog__error" role="alert">{deleteError}</p> : null
          ) : selectedEvent ? (
            <div className="agenda-event-dialog__summary">
              <CalendarDays size={20} aria-hidden="true" />
              <div>
                <span>Quando</span>
                <strong>{selectedEventFormatted?.dateLabel}</strong>
                <small>{selectedEventFormatted?.timeLabel}</small>
              </div>
            </div>
          ) : null}
        </Modal>
      </div>
    </PageTransition>
  );
}
