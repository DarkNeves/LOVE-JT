import { BellOff, BellRing, CalendarDays, ChevronRight, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PageHeader } from '../../components/common/PageHeader';
import { Modal } from '../../components/common/Modal';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent } from '../../types/domain';
import { dateKeyInTimeZone, formatEventDate } from '../../utils/date';
import { loadSessionData, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { CalendarMonth } from './CalendarMonth';
import { EventComposerModal } from './EventComposerModal';
import { useAgendaReminders } from './useAgendaReminders';

function EventCard({ event, highlighted = false, onOpen }: { event: CalendarEvent; highlighted?: boolean; onOpen: () => void }) {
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
      id={`agenda-event-${event.id}`}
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
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedDateEvents, setSelectedDateEvents] = useState<CalendarEvent[]>([]);
  const [selectedDateStatus, setSelectedDateStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const [selectedDateError, setSelectedDateError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const handledDeepLinkRef = useRef<string | null>(null);
  const selectedDateRequestRef = useRef(0);
  const reminders = useAgendaReminders();
  const requestedEventId = new URLSearchParams(location.search).get('event');

  useEffect(() => {
    if (!openComposerFromNavigation) return;
    setIsComposerOpen(true);
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [location.pathname, location.search, navigate, openComposerFromNavigation]);

  const load = useCallback(async (refreshing = false, silent = false) => {
    if (!room?.room_id || !userId) return;
    if (refreshing && !silent) setIsRefreshing(true);
    else if (!readSessionData<CalendarEvent[]>(cacheKey).hit) setStatus('loading');
    setError(null);
    try {
      const data = await loadSessionData(
        cacheKey,
        () => calendar.listUpcoming(room.room_id, userId, { from: new Date().toISOString(), limit: 100 }),
        refreshing
      );
      setEvents(data);
      setStatus('ready');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar a agenda.');
      setStatus('error');
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  }, [cacheKey, calendar, room?.room_id, userId]);

  const loadSelectedDate = useCallback(async (date: string, refreshing = false) => {
    if (!room?.room_id || !userId) return;
    const requestId = ++selectedDateRequestRef.current;
    const dayCacheKey = `agenda-day:${room.room_id}:${userId}:${date}`;
    if (!readSessionData<CalendarEvent[]>(dayCacheKey).hit) setSelectedDateStatus('loading');
    setSelectedDateError(null);

    try {
      const startOfDay = new Date(`${date}T00:00:00`);
      const data = await loadSessionData(
        dayCacheKey,
        async () => {
          const candidates = await calendar.listUpcoming(room.room_id, userId, {
            from: startOfDay.toISOString(),
            limit: 100
          });
          return candidates.filter(
            (event) => dateKeyInTimeZone(event.start_time, event.start_timezone) === date
          );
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
    setSelectedDate(dateKeyInTimeZone(requestedEvent.start_time, requestedEvent.start_timezone));
  }, [events, requestedEventId]);

  const visibleEvents = useMemo(
    () => selectedDate
      ? selectedDateEvents
      : events.filter((event) => new Date(event.start_time).getTime() >= Date.now()),
    [events, selectedDate, selectedDateEvents]
  );
  const calendarEvents = useMemo(
    () => selectedDateEvents.length === 0
      ? events
      : [...new Map([...events, ...selectedDateEvents].map((event) => [event.id, event])).values()],
    [events, selectedDateEvents]
  );
  const selectedEventFormatted = useMemo(
    () => selectedEvent ? formatEventDate(selectedEvent.start_time, selectedEvent.start_timezone) : null,
    [selectedEvent]
  );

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
      const eventDate = dateKeyInTimeZone(selectedEvent.start_time, selectedEvent.start_timezone);
      setEvents((current) => {
        const next = current.filter((event) => event.id !== selectedEvent.id);
        writeSessionData(cacheKey, next);
        const homeCacheKey = `home-events:${room.room_id}:${userId ?? ''}`;
        const homeCached = readSessionData<CalendarEvent[]>(homeCacheKey);
        if (homeCached.hit) writeSessionData(homeCacheKey, next.slice(0, 3));
        return next;
      });
      setSelectedDateEvents((current) => {
        const next = current.filter((event) => event.id !== selectedEvent.id);
        writeSessionData(`agenda-day:${room.room_id}:${userId ?? ''}:${eventDate}`, next);
        return next;
      });
      setSelectedEvent(null);
      setIsConfirmingDelete(false);
    } catch {
      setDeleteError('Não foi possível excluir o evento. Tente novamente.');
    } finally {
      setIsDeletingEvent(false);
    }
  }, [cacheKey, calendar, room?.room_id, selectedEvent, userId]);

  return (
    <PageTransition>
      <div className="app-page agenda-page">
        <PageHeader
          eyebrow="MOMENTOS A DOIS"
          title="Agenda"
          action={<Button className="button--compact" icon={<Plus size={18} />} onClick={() => setIsComposerOpen(true)}>Novo</Button>}
        />

        <CalendarMonth
          month={month}
          events={calendarEvents}
          selectedDate={selectedDate}
          onMonthChange={setMonth}
          onSelectDate={(date) => setSelectedDate((current) => current === date ? null : date)}
        />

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
              action={<Button variant="secondary" icon={<Plus size={17} />} onClick={() => setIsComposerOpen(true)}>Planejar</Button>}
            />
          ) : (
            <div className="agenda-event-list">{visibleEvents.map((event) => (
              <EventCard
                key={event.id}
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
          onClose={() => setIsComposerOpen(false)}
          onCreated={(created) => {
            setEvents((current) => {
              const unique = new Map(current.map((event) => [event.id, event]));
              unique.set(created.id, created);
              const next = [...unique.values()].sort(
                (left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
              );
              writeSessionData(cacheKey, next);
              const homeCacheKey = `home-events:${room?.room_id ?? ''}:${userId ?? ''}`;
              const homeCached = readSessionData<CalendarEvent[]>(homeCacheKey);
              if (homeCached.hit) writeSessionData(homeCacheKey, [...next].slice(0, 3));
              return next;
            });

            const createdDate = dateKeyInTimeZone(created.start_time, created.start_timezone);
            if (createdDate === selectedDate) {
              setSelectedDateEvents((current) => {
                const unique = new Map(current.map((event) => [event.id, event]));
                unique.set(created.id, created);
                const next = [...unique.values()].sort(
                  (left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
                );
                writeSessionData(`agenda-day:${room?.room_id ?? ''}:${userId ?? ''}:${createdDate}`, next);
                return next;
              });
            }
          }}
        />

        <Modal
          isOpen={Boolean(selectedEvent)}
          onClose={closeEventDialog}
          backdropVariant="strong-blur"
          size="sm"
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
