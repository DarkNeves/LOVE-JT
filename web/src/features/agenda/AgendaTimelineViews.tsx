import { UserRound, Users } from 'lucide-react';
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from 'react';

import {
  dateKeyInTimeZone,
  formatDateOnly,
  localDateInputValue,
  parseDateOnly
} from '../../utils/date';
import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import { eventCategoryDetails } from './AgendaEventVisual';
import { layoutTimelineEvents, type PositionedTimelineEvent } from './agendaTimelineLayout';

const TIMELINE_TOP_GUTTER = 12;
const DAY_HOUR_HEIGHT = 62;
const WEEK_HOUR_HEIGHT = 54;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const MAX_WEEK_ALL_DAY = 2;

interface TimelineViewProps {
  active?: boolean;
  events: CalendarEventOccurrence[];
  onOpenEvent: (event: CalendarEventOccurrence) => void;
}

interface AgendaDayViewProps extends TimelineViewProps {
  date: string;
}

interface AgendaWeekViewProps extends TimelineViewProps {
  anchorDate: Date;
  onSelectDay: (date: string) => void;
}

function dateFromKey(value: string) {
  const parsed = parseDateOnly(value);
  return parsed ? new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12)) : null;
}

function addLocalDays(value: Date, amount: number) {
  const next = new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12);
  next.setDate(next.getDate() + amount);
  return next;
}

function weekDates(anchorDate: Date) {
  const start = addLocalDays(anchorDate, -((anchorDate.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const date = addLocalDays(start, index);
    const key = localDateInputValue(date);
    return { date: dateFromKey(key) ?? date, key };
  });
}

function useMinuteClock(enabled: boolean) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return undefined;
    const refresh = () => setNow(new Date());
    const refreshVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshVisible);
    let interval = 0;
    const delay = 60_050 - (Date.now() % 60_000);
    const timeout = window.setTimeout(() => {
      setNow(new Date());
      interval = window.setInterval(() => setNow(new Date()), 60_000);
    }, delay);
    return () => {
      window.clearTimeout(timeout);
      if (interval) window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [enabled]);

  return now;
}

function timelineStyle(hourHeight: number) {
  return {
    '--agenda-hour-height': `${hourHeight}px`,
    '--agenda-timeline-top-gutter': `${TIMELINE_TOP_GUTTER}px`,
    '--agenda-timeline-height': `${TIMELINE_TOP_GUTTER + hourHeight * 24}px`
  } as CSSProperties;
}

function timelineOffset(minute: number, hourHeight: number) {
  return TIMELINE_TOP_GUTTER + (minute / 60) * hourHeight;
}

function positionTimelineAtCurrentTime(
  scrollContainer: HTMLDivElement,
  hourHeight: number,
  timelineStartOffset = 0
) {
  const currentTime = new Date();
  const currentMinute = currentTime.getHours() * 60 + currentTime.getMinutes();
  const currentTimeOffset = timelineStartOffset + timelineOffset(currentMinute, hourHeight);
  const contextAbove = scrollContainer.clientHeight / 3;
  const maxScrollTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
  const targetScrollTop = Math.min(
    Math.max(0, currentTimeOffset - contextAbove),
    maxScrollTop
  );
  const previousScrollBehavior = scrollContainer.style.scrollBehavior;

  scrollContainer.style.scrollBehavior = 'auto';
  scrollContainer.scrollTop = targetScrollTop;
  scrollContainer.style.scrollBehavior = previousScrollBehavior;
}

function positionStyle(position: PositionedTimelineEvent, hourHeight: number) {
  const columnWidth = 100 / position.columnCount;
  return {
    '--agenda-event-top': `${timelineOffset(position.startMinute, hourHeight)}px`,
    '--agenda-event-height': `${Math.max(28, ((position.endMinute - position.startMinute) / 60) * hourHeight)}px`,
    '--agenda-event-left': `${position.column * columnWidth}%`,
    '--agenda-event-width': `${columnWidth}%`
  } as CSSProperties;
}

function HourAxis({ hourHeight }: { hourHeight: number }) {
  return (
    <div className="agenda-time-axis" aria-hidden="true">
      {HOURS.map((hour) => (
        <span key={hour} style={{ top: timelineOffset(hour * 60, hourHeight) }}>
          {String(hour).padStart(2, '0')}:00
        </span>
      ))}
    </div>
  );
}

function TimelineEventBlock({
  position,
  hourHeight,
  density,
  onOpenEvent
}: {
  position: PositionedTimelineEvent;
  hourHeight: number;
  density: 'day' | 'week';
  onOpenEvent: (event: CalendarEventOccurrence) => void;
}) {
  const { event } = position;
  const category = eventCategoryDetails(event.category_id);
  const CategoryIcon = category.Icon;
  const ScopeIcon = event.scope === 'personal' ? UserRound : Users;
  const style = {
    ...positionStyle(position, hourHeight),
    '--agenda-event-category': category.color
  } as CSSProperties;
  const roomy = ((position.endMinute - position.startMinute) / 60) * hourHeight >= 90;

  return (
    <button
      type="button"
      className={`agenda-timeline-event is-${density}${roomy ? ' is-roomy' : ''}${position.isCompact ? ' is-compact' : ''}${event.status === 'completed' ? ' is-completed' : ''}${event.status === 'cancelled' ? ' is-cancelled' : ''}`}
      style={style}
      onClick={() => onOpenEvent(event)}
      aria-label={`Abrir ${event.title}, ${position.timeLabel}, ${event.scope === 'personal' ? 'pessoal' : 'do casal'}`}
      title={`${event.title} · ${position.timeLabel}`}
    >
      <span className="agenda-timeline-event__icons" aria-hidden="true">
        <CategoryIcon size={12} />
        <ScopeIcon size={11} />
      </span>
      <strong>{event.title}</strong>
      <small>{position.timeLabel}</small>
    </button>
  );
}

function AllDayChip({
  event,
  compact = false,
  onOpenEvent
}: {
  event: CalendarEventOccurrence;
  compact?: boolean;
  onOpenEvent: (event: CalendarEventOccurrence) => void;
}) {
  const category = eventCategoryDetails(event.category_id);
  const CategoryIcon = category.Icon;
  const ScopeIcon = event.scope === 'personal' ? UserRound : Users;
  const style = { '--agenda-event-category': category.color } as CSSProperties;
  return (
    <button
      type="button"
      className={`agenda-all-day-event${compact ? ' is-compact' : ''}${event.status === 'completed' ? ' is-completed' : ''}${event.status === 'cancelled' ? ' is-cancelled' : ''}`}
      style={style}
      onClick={() => onOpenEvent(event)}
      title={`${event.title} · ${event.scope === 'personal' ? 'Pessoal' : 'Casal'}`}
      aria-label={`Abrir ${event.title}, dia inteiro, ${event.scope === 'personal' ? 'pessoal' : 'do casal'}`}
    >
      <CategoryIcon size={12} aria-hidden="true" />
      <strong>{event.title}</strong>
      <ScopeIcon size={11} aria-hidden="true" />
    </button>
  );
}

export const AgendaDayView = memo(function AgendaDayView({
  active = true,
  date,
  events,
  onOpenEvent
}: AgendaDayViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const todayAtMount = date === localDateInputValue(new Date());
  const now = useMinuteClock(active && todayAtMount);
  const isToday = date === localDateInputValue(now);
  const allDayEvents = useMemo(() => events.filter((event) => event.all_day), [events]);
  const timedLayout = useMemo(() => layoutTimelineEvents(events), [events]);
  const dateLabel = formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long' });
  const nowMinute = now.getHours() * 60 + now.getMinutes();

  useLayoutEffect(() => {
    if (!active) return;
    const currentTime = new Date();
    if (date !== localDateInputValue(currentTime)) return;

    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    positionTimelineAtCurrentTime(scrollContainer, DAY_HOUR_HEIGHT);
    // Safari may finish sizing a cached/animated panel on the next frame.
    const frame = window.requestAnimationFrame(() => positionTimelineAtCurrentTime(scrollContainer, DAY_HOUR_HEIGHT));
    return () => window.cancelAnimationFrame(frame);
  }, [active, date]);

  return (
    <section className="agenda-day-view" aria-label={`Agenda de ${dateLabel ?? date}`}>
      <header className="agenda-timeline-heading">
        <div>
          <p className="eyebrow">DIA SELECIONADO</p>
          <h2>{dateLabel}</h2>
        </div>
        {isToday ? <span>Hoje</span> : null}
      </header>

      {allDayEvents.length ? (
        <section className="agenda-day-view__all-day" aria-label="Eventos de dia inteiro">
          <span>Dia inteiro</span>
          <div>{allDayEvents.map((event) => (
            <AllDayChip key={event.occurrence_id} event={event} onOpenEvent={onOpenEvent} />
          ))}</div>
        </section>
      ) : null}

      {events.length === 0 ? <p className="agenda-timeline-empty" role="status">Sem eventos neste dia.</p> : null}
      <div ref={scrollContainerRef} className="agenda-day-view__scroll" tabIndex={0} role="region" aria-label="Linha do tempo do dia" data-tab-swipe-ignore>
        <div className="agenda-day-view__timeline" style={timelineStyle(DAY_HOUR_HEIGHT)}>
          <HourAxis hourHeight={DAY_HOUR_HEIGHT} />
          {isToday ? (
            <div
              className="agenda-current-time"
              style={{ top: timelineOffset(nowMinute, DAY_HOUR_HEIGHT) }}
              role="img"
              aria-label={`Agora, ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`}
            ><span>{String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}</span></div>
          ) : null}
          <div className="agenda-timeline-lane">
            {timedLayout.map((position) => (
              <TimelineEventBlock
                key={position.event.occurrence_id}
                position={position}
                hourHeight={DAY_HOUR_HEIGHT}
                density="day"
                onOpenEvent={onOpenEvent}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
});

export const AgendaWeekView = memo(function AgendaWeekView({
  active = true,
  anchorDate,
  events,
  onOpenEvent,
  onSelectDay
}: AgendaWeekViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const todayColumnRef = useRef<HTMLButtonElement>(null);
  const timeGridRef = useRef<HTMLDivElement>(null);
  const positionedWeekRef = useRef<string | null>(null);
  const days = useMemo(() => weekDates(anchorDate), [anchorDate]);
  const today = localDateInputValue(new Date());
  const eventsByDay = useMemo(() => {
    const grouped = new Map<string, CalendarEventOccurrence[]>();
    for (const event of events) {
      const key = dateKeyInTimeZone(event.start_time, event.start_timezone);
      const dayEvents = grouped.get(key) ?? [];
      dayEvents.push(event);
      grouped.set(key, dayEvents);
    }
    return grouped;
  }, [events]);
  const layouts = useMemo(() => new Map(days.map(({ key }) => [
    key,
    layoutTimelineEvents((eventsByDay.get(key) ?? []).filter((event) => !event.all_day))
  ])), [days, eventsByDay]);
  const hasAllDay = days.some(({ key }) => (eventsByDay.get(key) ?? []).some((event) => event.all_day));

  useLayoutEffect(() => {
    if (!active) { positionedWeekRef.current = null; return; }
    const weekKey = days[0]?.key ?? null;
    if (!weekKey || !days.some(({ key }) => key === today)) {
      positionedWeekRef.current = null;
      return;
    }
    if (positionedWeekRef.current === weekKey) return;
    const scrollContainer = scrollContainerRef.current;
    const todayColumn = todayColumnRef.current;
    const timeGrid = timeGridRef.current;
    const leadingColumn = todayColumn?.parentElement?.firstElementChild;
    if (!scrollContainer || !todayColumn || !timeGrid || !(leadingColumn instanceof HTMLElement)) return;

    const position = () => {
      const targetLeft = Math.min(
        Math.max(0, todayColumn.offsetLeft - leadingColumn.offsetWidth),
        Math.max(0, scrollContainer.scrollWidth - scrollContainer.clientWidth)
      );
      scrollContainer.scrollLeft = targetLeft;
      positionTimelineAtCurrentTime(scrollContainer, WEEK_HOUR_HEIGHT, timeGrid.offsetTop);
    };
    position();
    const frame = window.requestAnimationFrame(position);
    positionedWeekRef.current = weekKey;
    return () => window.cancelAnimationFrame(frame);
  }, [active, anchorDate, days, today]);

  return (
    <section className="agenda-week-view" aria-label="Agenda da semana">
      {events.length === 0 ? <p className="agenda-timeline-empty" role="status">Sem eventos nesta semana.</p> : null}
      <div ref={scrollContainerRef} className="agenda-week-view__scroll" tabIndex={0} role="region" aria-label="Linha do tempo da semana" data-tab-swipe-ignore>
        <div className="agenda-week-view__canvas" style={timelineStyle(WEEK_HOUR_HEIGHT)}>
          <header className="agenda-week-view__header">
            <span aria-hidden="true" />
            {days.map(({ date, key }) => (
              <button
                type="button"
                key={key}
                ref={key === today ? todayColumnRef : undefined}
                className={key === today ? 'is-today' : ''}
                onClick={() => onSelectDay(key)}
                aria-current={key === today ? 'date' : undefined}
                aria-label={`Abrir ${formatDateOnly(key, { weekday: 'long', day: 'numeric', month: 'long' })} na visão diária`}
              >
                <span>{WEEKDAY.format(date).replace('.', '').toUpperCase()}</span>
                <strong>{date.getUTCDate()}</strong>
              </button>
            ))}
          </header>

          {hasAllDay ? (
            <div className="agenda-week-view__all-day">
              <span>Dia inteiro</span>
              {days.map(({ key }) => {
                const allDay = (eventsByDay.get(key) ?? []).filter((event) => event.all_day);
                const hidden = Math.max(0, allDay.length - MAX_WEEK_ALL_DAY);
                return (
                  <div key={key} className={key === today ? 'is-today' : ''}>
                    {allDay.slice(0, MAX_WEEK_ALL_DAY).map((event) => (
                      <AllDayChip key={event.occurrence_id} event={event} compact onOpenEvent={onOpenEvent} />
                    ))}
                    {hidden ? (
                      <button
                        type="button"
                        className="agenda-week-view__all-day-more"
                        onClick={() => onSelectDay(key)}
                        aria-label={`Abrir mais ${hidden} ${hidden === 1 ? 'evento' : 'eventos'} de dia inteiro`}
                      >
                        +{hidden}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div ref={timeGridRef} className="agenda-week-view__time-grid">
            <HourAxis hourHeight={WEEK_HOUR_HEIGHT} />
            <div className="agenda-week-view__days">
              {days.map(({ key }) => (
                <div className={`agenda-week-view__day${key === today ? ' is-today' : ''}`} key={key}>
                  {(layouts.get(key) ?? []).map((position) => (
                    <TimelineEventBlock
                      key={position.event.occurrence_id}
                      position={position}
                      hourHeight={WEEK_HOUR_HEIGHT}
                      density="week"
                      onOpenEvent={onOpenEvent}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
