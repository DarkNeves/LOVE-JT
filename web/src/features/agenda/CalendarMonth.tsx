import { ChevronLeft, ChevronRight, Images, Sparkles } from 'lucide-react';
import {
  memo,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

import { dateKeyInTimeZone, localDateInputValue } from '../../utils/date';
import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import { eventCategoryDetails, SPECIAL_DATE_CATEGORY_IDS } from './AgendaEventVisual';
import type { AgendaSpecialDate } from './agendaDomainSelectors';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const WEEKDAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const MAX_EVENT_DOTS = 3;
const FULL_DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });

interface MonthSwipeGesture {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  offset: number;
  axis: 'x' | 'y' | null;
}

interface CalendarMonthProps {
  month: Date;
  events: CalendarEventOccurrence[];
  selectedDate: string | null;
  showHeader?: boolean;
  onMonthChange: (month: Date) => void;
  onSelectDate: (date: string) => void;
  specialDates?: readonly AgendaSpecialDate[];
  memoryDates?: ReadonlySet<string>;
}

function eventPriority(event: CalendarEventOccurrence) {
  if (event.status === 'completed') return 2;
  return event.all_day ? 0 : 1;
}

export const CalendarMonth = memo(function CalendarMonth({
  month,
  events,
  selectedDate,
  showHeader = true,
  onMonthChange,
  onSelectDate,
  specialDates,
  memoryDates
}: CalendarMonthProps) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const swipeSurfaceRef = useRef<HTMLDivElement>(null);
  const swipeGestureRef = useRef<MonthSwipeGesture | null>(null);
  const swipeFrameRef = useRef(0);
  const suppressDayClickRef = useRef(false);
  const [enteringDirection, setEnteringDirection] = useState<'next' | 'previous' | null>(null);

  useEffect(() => () => {
    if (swipeFrameRef.current) {
      window.cancelAnimationFrame(swipeFrameRef.current);
      swipeFrameRef.current = 0;
    }
  }, []);
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const today = localDateInputValue(new Date());
  const specialDateKeys = useMemo(() => new Set(specialDates?.map((item) => item.date)), [specialDates]);
  const { eventsByDate, monthEventCount } = useMemo(() => {
    const grouped = new Map<string, CalendarEventOccurrence[]>();
    const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    let count = 0;
    for (const event of events) {
      if (event.status === 'cancelled') continue;
      const date = dateKeyInTimeZone(event.start_time, event.start_timezone);
      if (!date || !date.startsWith(monthPrefix)) continue;
      const dayEvents = grouped.get(date) ?? [];
      dayEvents.push(event);
      grouped.set(date, dayEvents);
      count += 1;
    }
    for (const dayEvents of grouped.values()) {
      dayEvents.sort((left, right) => (
        eventPriority(left) - eventPriority(right)
        || new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
        || left.occurrence_id.localeCompare(right.occurrence_id)
      ));
    }
    return { eventsByDate: grouped, monthEventCount: count };
  }, [events, monthIndex, year]);
  const cells = useMemo(() => {
    const cellCount = Math.max(35, Math.ceil((firstWeekday + totalDays) / 7) * 7);
    return Array.from({ length: cellCount }, (_, index) => {
      const date = new Date(year, monthIndex, index - firstWeekday + 1, 12);
      return {
        date,
        key: localDateInputValue(date),
        day: date.getDate(),
        isOutsideMonth: date.getMonth() !== monthIndex
      };
    });
  }, [firstWeekday, monthIndex, totalDays, year]);

  const positionSwipeSurface = useCallback((offset: number, settle = false) => {
    const surface = swipeSurfaceRef.current;
    if (!surface) return;
    if (swipeFrameRef.current) window.cancelAnimationFrame(swipeFrameRef.current);
    surface.classList.toggle('is-dragging', !settle && offset !== 0);
    surface.classList.toggle('is-settling', settle);
    swipeFrameRef.current = window.requestAnimationFrame(() => {
      if (swipeSurfaceRef.current) {
        swipeSurfaceRef.current.style.transform = `translate3d(${offset}px, 0, 0)`;
      }
      swipeFrameRef.current = 0;
    });
  }, []);

  const handleSwipePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.pointerType === 'mouse') return;
    swipeSurfaceRef.current?.classList.remove('is-settling');
    suppressDayClickRef.current = false;
    swipeGestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocityX: 0,
      offset: 0,
      axis: null
    };
  };

  const handleSwipePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = swipeGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    if (!gesture.axis && Math.hypot(deltaX, deltaY) >= 9) {
      gesture.axis = Math.abs(deltaX) > Math.abs(deltaY) * 1.25 ? 'x' : 'y';
    }
    if (gesture.axis !== 'x') return;

    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    const elapsed = Math.max(1, event.timeStamp - gesture.lastTime);
    gesture.velocityX = gesture.velocityX * 0.4 + ((event.clientX - gesture.lastX) / elapsed) * 0.6;
    gesture.lastX = event.clientX;
    gesture.lastTime = event.timeStamp;
    const width = event.currentTarget.clientWidth || window.innerWidth;
    gesture.offset = Math.max(-width * 0.3, Math.min(width * 0.3, deltaX));
    suppressDayClickRef.current = Math.abs(gesture.offset) > 7;
    positionSwipeSurface(gesture.offset);
  };

  const finishSwipeGesture = (event: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
    const gesture = swipeGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    swipeGestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (cancelled || gesture.axis !== 'x') {
      positionSwipeSurface(0, true);
      return;
    }

    const width = event.currentTarget.clientWidth || window.innerWidth;
    const distanceThreshold = Math.min(108, Math.max(58, width * 0.2));
    const hasDistance = Math.abs(gesture.offset) >= distanceThreshold;
    const hasVelocity = Math.abs(gesture.offset) >= 18
      && gesture.offset * gesture.velocityX > 0
      && Math.abs(gesture.velocityX) >= 0.5;
    if (!hasDistance && !hasVelocity) {
      positionSwipeSurface(0, true);
      return;
    }

    const direction = gesture.offset < 0 ? 1 : -1;
    const surface = swipeSurfaceRef.current;
    if (swipeFrameRef.current) {
      window.cancelAnimationFrame(swipeFrameRef.current);
      swipeFrameRef.current = 0;
    }
    surface?.classList.remove('is-dragging', 'is-settling');
    surface?.style.removeProperty('transform');
    setEnteringDirection(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? null : direction > 0 ? 'next' : 'previous');
    onMonthChange(new Date(year, monthIndex + direction, 1));
  };

  return (
    <section className="calendar-month" aria-label={`${MONTHS[monthIndex]} de ${year}`}>
      {showHeader ? <header>
        <div className="calendar-month__heading">
          <h2>{MONTHS[monthIndex]} {year}</h2>
          <p>{monthEventCount} {monthEventCount === 1 ? 'evento' : 'eventos'} no mês</p>
        </div>
        <div className="calendar-month__actions">
          <button
            type="button"
            onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))}
            aria-label="Mês anterior"
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))} aria-label="Próximo mês">
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </header> : null}
      <div
        ref={swipeSurfaceRef}
        className={`calendar-month__swipe-surface${enteringDirection ? ` is-entering-${enteringDirection}` : ''}`}
        data-tab-swipe-ignore
        onDragStart={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          if (!suppressDayClickRef.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressDayClickRef.current = false;
        }}
        onPointerDown={handleSwipePointerDown}
        onPointerMove={handleSwipePointerMove}
        onPointerUp={(event) => finishSwipeGesture(event)}
        onPointerCancel={(event) => finishSwipeGesture(event, true)}
        onTransitionEnd={(event) => {
          if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
          event.currentTarget.classList.remove('is-settling');
          event.currentTarget.style.removeProperty('transform');
        }}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setEnteringDirection(null);
        }}
      >
        <div className="calendar-month__weekdays" aria-hidden="true">
          {WEEKDAYS.map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}
        </div>
        <div className="calendar-month__grid">
          {cells.map(({ date, day, isOutsideMonth, key }) => {
          const dayEvents = eventsByDate.get(key) ?? [];
          const visibleEvents = dayEvents.slice(0, MAX_EVENT_DOTS);
          const isToday = key === today;
          const isSelected = key === selectedDate;
          const hasSpecialDate = specialDateKeys.has(key) || dayEvents.some((event) => SPECIAL_DATE_CATEGORY_IDS.has(event.category_id));
          const hasMemories = Boolean(memoryDates?.has(key));
          const stateLabel = [isToday ? 'hoje' : '', isSelected ? 'selecionado' : ''].filter(Boolean).join(', ');
          const eventLabel = dayEvents.length === 1
            ? `1 evento: ${dayEvents[0].title}`
            : dayEvents.length > 1
              ? `${dayEvents.length} eventos`
              : 'sem eventos';

          return (
            <div
              key={key}
              className={`calendar-month__day${isOutsideMonth ? ' is-outside-month' : ''}${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}${dayEvents.length ? ' has-event' : ''}`}
            >
              <button
                type="button"
                className="calendar-month__day-select"
                onClick={() => onSelectDate(key)}
                aria-label={`${FULL_DATE.format(date)}${stateLabel ? `, ${stateLabel}` : ''}, ${eventLabel}${hasSpecialDate ? ', data especial' : ''}${hasMemories ? ', possui memórias' : ''}`}
                aria-pressed={isSelected}
              >
                <span className="calendar-month__day-number">{day}</span>
                {hasSpecialDate ? <Sparkles className="calendar-month__special-marker" size={10} aria-hidden="true" /> : null}
                {hasMemories && isSelected ? <Images className="calendar-month__memory-marker" size={10} aria-hidden="true" /> : null}
                <span className="calendar-month__dots" aria-hidden="true">
                  {visibleEvents.map((event) => {
                    const category = eventCategoryDetails(event.category_id);
                    const style = { '--calendar-month-dot': category.color } as CSSProperties;
                    return <span key={event.occurrence_id} style={style} />;
                  })}
                </span>
              </button>
            </div>
          );
          })}
        </div>
      </div>
    </section>
  );
});
