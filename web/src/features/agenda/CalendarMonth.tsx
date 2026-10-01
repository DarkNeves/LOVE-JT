import { ChevronLeft, ChevronRight } from 'lucide-react';
import { memo, useMemo, type CSSProperties } from 'react';

import { dateKeyInTimeZone, localDateInputValue } from '../../utils/date';
import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import { eventCategoryDetails } from './AgendaEventVisual';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const WEEKDAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const MAX_EVENT_DOTS = 3;
const FULL_DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });

interface CalendarMonthProps {
  month: Date;
  events: CalendarEventOccurrence[];
  selectedDate: string | null;
  showHeader?: boolean;
  onMonthChange: (month: Date) => void;
  onSelectDate: (date: string) => void;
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
  onSelectDate
}: CalendarMonthProps) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const today = localDateInputValue(new Date());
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
      <div className="calendar-month__weekdays" aria-hidden="true">
        {WEEKDAYS.map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}
      </div>
      <div className="calendar-month__grid">
        {cells.map(({ date, day, isOutsideMonth, key }) => {
          const dayEvents = eventsByDate.get(key) ?? [];
          const visibleEvents = dayEvents.slice(0, MAX_EVENT_DOTS);
          const isToday = key === today;
          const isSelected = key === selectedDate;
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
                aria-label={`${FULL_DATE.format(date)}${stateLabel ? `, ${stateLabel}` : ''}, ${eventLabel}`}
                aria-pressed={isSelected}
              >
                <span className="calendar-month__day-number">{day}</span>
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
    </section>
  );
});
