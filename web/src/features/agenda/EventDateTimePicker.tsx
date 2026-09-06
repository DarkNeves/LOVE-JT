import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { daysInMonth, localDateInputValue, parseDateOnly } from '../../utils/date';

interface EventDateTimePickerProps {
  mode: 'date' | 'time';
  date: string;
  time: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  onClose: () => void;
}

const weekdays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const hours = Array.from({ length: 24 }, (_, index) => index);
const minutes = Array.from({ length: 12 }, (_, index) => index * 5);
const pad = (value: number) => String(value).padStart(2, '0');

export function EventDateTimePicker({
  mode,
  date,
  time,
  onDateChange,
  onTimeChange,
  onClose
}: EventDateTimePickerProps) {
  const selectedDate = parseDateOnly(date);
  const [viewMonth, setViewMonth] = useState(() =>
    selectedDate ? new Date(selectedDate.year, selectedDate.month - 1, 1) : new Date()
  );

  useEffect(() => {
    if (mode === 'date' && selectedDate) {
      setViewMonth(new Date(selectedDate.year, selectedDate.month - 1, 1));
    }
  }, [date, mode, selectedDate?.day, selectedDate?.month, selectedDate?.year]);

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const leading = new Date(year, month, 1).getDay();
    const count = daysInMonth(year, month + 1);
    return Array.from({ length: leading + count }, (_, index) => index < leading ? null : index - leading + 1);
  }, [viewMonth]);

  const today = localDateInputValue(new Date());
  const monthStart = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
  const currentMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [selectedHour, selectedMinute] = time.split(':').map(Number);

  return (
    <section className="event-picker" aria-label={mode === 'date' ? 'Escolher data' : 'Escolher hora'}>
      <header>
        <strong>{mode === 'date' ? 'Escolha a data' : 'Escolha a hora'}</strong>
        <button type="button" onClick={onClose} aria-label="Fechar seletor"><X size={18} /></button>
      </header>

      {mode === 'date' ? (
        <>
          <div className="event-date-picker__month">
            <button
              type="button"
              aria-label="Mês anterior"
              disabled={monthStart <= currentMonthStart}
              onClick={() => setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
            ><ChevronLeft size={18} /></button>
            <span>{new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(viewMonth)}</span>
            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
            ><ChevronRight size={18} /></button>
          </div>
          <div className="event-date-picker__weekdays" aria-hidden="true">
            {weekdays.map((weekday, index) => <span key={`${weekday}-${index}`}>{weekday}</span>)}
          </div>
          <div className="event-date-picker__days">
            {calendarDays.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} />;
              const value = localDateInputValue(new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day));
              return (
                <button
                  key={value}
                  type="button"
                  className={value === date ? 'is-selected' : ''}
                  disabled={value < today}
                  onClick={() => { onDateChange(value); onClose(); }}
                  aria-label={new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(new Date(`${value}T12:00:00`))}
                >{day}</button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="event-time-picker">
            <div>
              <span>Hora</span>
              <div className="event-time-picker__list">
                {hours.map((hour) => (
                  <button
                    key={hour}
                    type="button"
                    className={hour === selectedHour ? 'is-selected' : ''}
                    onClick={() => onTimeChange(`${pad(hour)}:${pad(selectedMinute || 0)}`)}
                  >{pad(hour)}</button>
                ))}
              </div>
            </div>
            <div>
              <span>Minuto</span>
              <div className="event-time-picker__list">
                {minutes.map((minute) => (
                  <button
                    key={minute}
                    type="button"
                    className={minute === selectedMinute ? 'is-selected' : ''}
                    onClick={() => onTimeChange(`${pad(selectedHour || 0)}:${pad(minute)}`)}
                  >{pad(minute)}</button>
                ))}
              </div>
            </div>
          </div>
          <button className="event-picker__done" type="button" onClick={onClose}>Concluir</button>
        </>
      )}
    </section>
  );
}
