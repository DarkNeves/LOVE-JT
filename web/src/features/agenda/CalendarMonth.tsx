import { ChevronLeft, ChevronRight } from 'lucide-react';

import type { CalendarEvent } from '../../types/domain';
import { dateKeyInTimeZone, localDateInputValue } from '../../utils/date';

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

interface CalendarMonthProps {
  month: Date;
  events: CalendarEvent[];
  selectedDate: string | null;
  onMonthChange: (month: Date) => void;
  onSelectDate: (date: string) => void;
}

export function CalendarMonth({ month, events, selectedDate, onMonthChange, onSelectDate }: CalendarMonthProps) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const today = localDateInputValue(new Date());
  const eventDays = new Set(events.map((event) => dateKeyInTimeZone(event.start_time, event.start_timezone)));
  const cells = Array.from({ length: firstWeekday + totalDays }, (_, index) =>
    index < firstWeekday ? null : index - firstWeekday + 1
  );
  while (cells.length % 7) cells.push(null);

  const currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const canGoBack = new Date(year, monthIndex, 1).getTime() > currentMonth.getTime();

  return (
    <section className="calendar-month" aria-label={`${MONTHS[monthIndex]} de ${year}`}>
      <header>
        <button
          type="button"
          onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))}
          disabled={!canGoBack}
          aria-label="Mês anterior"
        >
          <ChevronLeft />
        </button>
        <h2>{MONTHS[monthIndex]} <span>{year}</span></h2>
        <button type="button" onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))} aria-label="Próximo mês">
          <ChevronRight />
        </button>
      </header>
      <div className="calendar-month__weekdays" aria-hidden="true">
        {WEEKDAYS.map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}
      </div>
      <div className="calendar-month__grid">
        {cells.map((day, index) => {
          if (!day) return <span key={`empty-${index}`} />;
          const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isPast = key < today;
          return (
            <button
              key={key}
              type="button"
              className={`${key === today ? 'is-today ' : ''}${key === selectedDate ? 'is-selected ' : ''}${eventDays.has(key) ? 'has-event' : ''}`}
              onClick={() => onSelectDate(key)}
              disabled={isPast}
              aria-label={new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date(year, monthIndex, day))}
              aria-pressed={key === selectedDate}
            >
              {day}
              {eventDays.has(key) ? <i aria-label="Tem evento" /> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
