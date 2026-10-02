import { X } from 'lucide-react';

import { LoveDatePicker } from '../../components/common/LoveDatePicker';
import { localDateInputValue } from '../../utils/date';

interface EventDateTimePickerProps {
  mode: 'date' | 'time';
  date: string;
  time: string;
  title?: string;
  minDate?: string | null;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  onClose: () => void;
}

const hours = Array.from({ length: 24 }, (_, index) => index);
const minutes = Array.from({ length: 60 }, (_, index) => index);
const pad = (value: number) => String(value).padStart(2, '0');

export function EventDateTimePicker({
  mode,
  date,
  time,
  title,
  minDate,
  onDateChange,
  onTimeChange,
  onClose
}: EventDateTimePickerProps) {
  const [selectedHour, selectedMinute] = time.split(':').map(Number);

  if (mode === 'date') {
    return (
      <LoveDatePicker
        value={date}
        min={minDate === null ? undefined : minDate ?? localDateInputValue(new Date())}
        title={title}
        onChange={onDateChange}
        onClose={onClose}
      />
    );
  }

  return (
    <section className="event-picker" aria-label={title ?? 'Escolher hora'}>
      <header>
        <strong>{title ?? 'Escolha a hora'}</strong>
        <button type="button" onClick={onClose} aria-label="Fechar seletor"><X size={18} /></button>
      </header>

      <div className="event-time-picker">
        <div>
          <span>Hora</span>
          <div className="event-time-picker__list">
            {hours.map((hour) => (
              <button
                key={hour}
                type="button"
                className={hour === selectedHour ? 'is-selected' : ''}
                aria-label={`${pad(hour)} horas`}
                aria-pressed={hour === selectedHour}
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
                aria-label={`${pad(minute)} minutos`}
                aria-pressed={minute === selectedMinute}
                onClick={() => onTimeChange(`${pad(selectedHour || 0)}:${pad(minute)}`)}
              >{pad(minute)}</button>
            ))}
          </div>
        </div>
      </div>
      <button className="event-picker__done" type="button" onClick={onClose}>Concluir</button>
    </section>
  );
}
