import { CalendarDays, Plus, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Button } from '../../components/common/Button';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PageHeader } from '../../components/common/PageHeader';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CalendarEvent } from '../../types/domain';
import { dateKeyInTimeZone, formatEventDate } from '../../utils/date';
import { loadSessionData, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { CalendarMonth } from './CalendarMonth';
import { EventComposerModal } from './EventComposerModal';

function EventCard({ event }: { event: CalendarEvent }) {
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
    <article className="agenda-event-card">
      <time dateTime={event.start_time} className="agenda-event-card__date">
        <span>{month.replace('.', '').toUpperCase()}</span>
        <strong>{day}</strong>
      </time>
      <div>
        <h3>{event.title}</h3>
        <p>{formatted.dateLabel} · {formatted.timeLabel}</p>
      </div>
    </article>
  );
}

export function AgendaPage() {
  const { calendar } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const cacheKey = `agenda:${room?.room_id ?? ''}:${userId ?? ''}`;
  const cached = readSessionData<CalendarEvent[]>(cacheKey);
  const [events, setEvents] = useState<CalendarEvent[]>(() => cached.hit ? cached.value : []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cached.hit ? 'ready' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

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

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-agenda',
      roomId: room.room_id,
      events: true,
      onEventsChanged: () => void load(true, true)
    });
  }, [load, room?.room_id]);

  const visibleEvents = useMemo(
    () => selectedDate
      ? events.filter((event) => dateKeyInTimeZone(event.start_time, event.start_timezone) === selectedDate)
      : events,
    [events, selectedDate]
  );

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
          events={events}
          selectedDate={selectedDate}
          onMonthChange={setMonth}
          onSelectDate={(date) => setSelectedDate((current) => current === date ? null : date)}
        />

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

          {status === 'loading' ? (
            <ContentSkeleton variant="agenda" label="Carregando seus planos…" />
          ) : status === 'error' ? (
            <ErrorState message={error ?? undefined} onRetry={() => void load()} />
          ) : visibleEvents.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={selectedDate ? 'Nada planejado neste dia' : 'Nada planejado ainda'}
              description={selectedDate ? 'Escolha outra data ou crie um novo momento.' : 'Quando vocês combinarem algo, ele aparece aqui.'}
              action={<Button variant="secondary" icon={<Plus size={17} />} onClick={() => setIsComposerOpen(true)}>Planejar</Button>}
            />
          ) : (
            <div className="agenda-event-list">{visibleEvents.map((event) => <EventCard key={event.id} event={event} />)}</div>
          )}
        </section>

        {status === 'ready' ? (
          <button className="refresh-button" type="button" onClick={() => void load(true)} disabled={isRefreshing}>
            <RefreshCw className={isRefreshing ? 'spin' : ''} size={16} />
            {isRefreshing ? 'Atualizando…' : 'Atualizar agenda'}
          </button>
        ) : null}

        <EventComposerModal
          isOpen={isComposerOpen}
          onClose={() => setIsComposerOpen(false)}
          onCreated={(created) => setEvents((current) => {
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
          })}
        />
      </div>
    </PageTransition>
  );
}
