import { ChevronLeft, ChevronRight, Sparkles, UserRound, Users } from 'lucide-react';
import { memo, useMemo, type CSSProperties } from 'react';

import { dateKeyInTimeZone, localDateInputValue } from '../../utils/date';
import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import { eventCategoryDetails, SPECIAL_DATE_CATEGORY_IDS } from './AgendaEventVisual';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const MAX_VISIBLE_EVENTS = 2;
const FULL_DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });

interface CalendarMonthProps {
  month: Date;
  events: CalendarEventOccurrence[];
  selectedDate: string | null;
  showHeader?: boolean;
  onMonthChange: (month: Date) => void;
  onSelectDate: (date: string) => void;
  onOpenEvent: (event: CalendarEventOccurrence) => void;
}

function eventPriority(event: CalendarEventOccurrence) {
  if (event.status === 'cancelled') return 3;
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
  onOpenEvent
}: CalendarMonthProps) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const today = localDateInputValue(new Date());
  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, CalendarEventOccurrence[]>();
    for (const event of events) {
      const date = dateKeyInTimeZone(event.start_time, event.start_timezone);
      if (!date) continue;
      const dayEvents = grouped.get(date) ?? [];
      dayEvents.push(event);
      grouped.set(date, dayEvents);
    }
    for (const dayEvents of grouped.values()) {
      dayEvents.sort((left, right) => (
        eventPriority(left) - eventPriority(right)
        || new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
        || left.occurrence_id.localeCompare(right.occurrence_id)
      ));
    }
    return grouped;
  }, [events]);
  const cells = Array.from({ length: firstWeekday + totalDays }, (_, index) =>
    index < firstWeekday ? null : index - firstWeekday + 1
  );
  while (cells.length % 7) cells.push(null);

  return (
    <section className="calendar-month" aria-label={`${MONTHS[monthIndex]} de ${year}`}>
      {showHeader ? <header>
        <button
          type="button"
          onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))}
          aria-label="Mês anterior"
        >
          <ChevronLeft />
        </button>
        <h2>{MONTHS[monthIndex]} <span>{year}</span></h2>
        <button type="button" onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))} aria-label="Próximo mês">
          <ChevronRight />
        </button>
      </header> : null}
      <div className="calendar-month__weekdays" aria-hidden="true">
        {WEEKDAYS.map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}
      </div>
      <div className="calendar-month__grid">
        {cells.map((day, index) => {
          if (!day) return <span key={`empty-${index}`} aria-hidden="true" />;
          const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const dayEvents = eventsByDate.get(key) ?? [];
          const visibleEvents = dayEvents.slice(0, MAX_VISIBLE_EVENTS);
          const hiddenCount = Math.max(0, dayEvents.length - visibleEvents.length);
          const isToday = key === today;
          const isSelected = key === selectedDate;
          const hasSpecialDate = dayEvents.some((event) => SPECIAL_DATE_CATEGORY_IDS.has(event.category_id));
          const stateLabel = [isToday ? 'hoje' : '', isSelected ? 'selecionado' : ''].filter(Boolean).join(', ');
          const eventLabel = dayEvents.length === 1
            ? `1 evento: ${dayEvents[0].title}`
            : dayEvents.length > 1
              ? `${dayEvents.length} eventos`
              : 'sem eventos';

          return (
            <div
              key={key}
              className={`calendar-month__day ${isToday ? 'is-today ' : ''}${isSelected ? 'is-selected ' : ''}${dayEvents.length ? 'has-event' : ''}`}
            >
              <button
                type="button"
                className="calendar-month__day-select"
                onClick={() => onSelectDate(key)}
                aria-label={`${FULL_DATE.format(new Date(year, monthIndex, day))}${stateLabel ? `, ${stateLabel}` : ''}, ${eventLabel}`}
                aria-pressed={isSelected}
              >
                <span className="calendar-month__day-heading">
                  <span className="calendar-month__day-number">{day}</span>
                  {hasSpecialDate ? <Sparkles className="calendar-month__special-marker" size={10} aria-hidden="true" /> : null}
                </span>
              </button>
              {dayEvents.length ? (
                <span className="calendar-month__events">
                  {visibleEvents.map((event) => {
                    const category = eventCategoryDetails(event.category_id);
                    const CategoryIcon = category.Icon;
                    const ScopeIcon = event.scope === 'personal' ? UserRound : Users;
                    const style = { '--agenda-event-category': category.color } as CSSProperties;
                    return (
                      <button
                        type="button"
                        className={`calendar-month__event${event.status === 'completed' ? ' is-completed' : ''}${event.status === 'cancelled' ? ' is-cancelled' : ''}`}
                        key={event.occurrence_id}
                        style={style}
                        onClick={() => onOpenEvent(event)}
                        title={`${event.title} · ${event.scope === 'personal' ? 'Pessoal' : 'Casal'}`}
                        aria-label={`Abrir ${event.title}, ${category.label}, ${event.scope === 'personal' ? 'pessoal' : 'do casal'}`}
                      >
                        <CategoryIcon size={11} aria-hidden="true" />
                        <ScopeIcon className="calendar-month__scope" size={11} aria-hidden="true" />
                      </button>
                    );
                  })}
                  {hiddenCount ? (
                    <button
                      type="button"
                      className="calendar-month__more"
                      onClick={() => onSelectDate(key)}
                      aria-label={`Ver mais ${hiddenCount} ${hiddenCount === 1 ? 'evento' : 'eventos'} deste dia`}
                    >+{hiddenCount}</button>
                  ) : null}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
});
