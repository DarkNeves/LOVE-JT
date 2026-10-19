import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { daysInMonth, localDateInputValue, parseDateOnly } from '../../utils/date';

interface LoveDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  title?: string;
  min?: string;
  max?: string;
  quickNavigation?: boolean;
}

type PickerView = 'days' | 'months' | 'years';

const weekdays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const shortMonthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const monthYearFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const fullDateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
const monthNames = Array.from({ length: 12 }, (_, month) =>
  shortMonthFormatter.format(new Date(2024, month, 1)).replace('.', '')
);
const pad = (value: number) => String(value).padStart(2, '0');
const dateValue = (year: number, month: number, day: number) =>
  `${year}-${pad(month)}-${pad(day)}`;

export function LoveDatePicker({
  value,
  onChange,
  onClose,
  title = 'Escolha a data',
  min,
  max,
  quickNavigation = false
}: LoveDatePickerProps) {
  const selectedDate = parseDateOnly(value);
  const initialDate = selectedDate ?? parseDateOnly(localDateInputValue(new Date()))!;
  const [viewMonth, setViewMonth] = useState(
    () => new Date(initialDate.year, initialDate.month - 1, 1)
  );
  const [pickerView, setPickerView] = useState<PickerView>('days');

  useEffect(() => {
    if (!selectedDate) return;
    setViewMonth(new Date(selectedDate.year, selectedDate.month - 1, 1));
  }, [selectedDate?.day, selectedDate?.month, selectedDate?.year]);

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const leading = new Date(year, month, 1).getDay();
    const count = daysInMonth(year, month + 1);
    return Array.from(
      { length: Math.max(35, Math.ceil((leading + count) / 7) * 7) },
      (_, index) => index < leading || index >= leading + count ? null : index - leading + 1
    );
  }, [viewMonth]);

  const minDate = parseDateOnly(min);
  const maxDate = parseDateOnly(max);
  const minYear = minDate?.year ?? 1000;
  const maxYear = maxDate?.year ?? 9999;
  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth() + 1;
  const today = localDateInputValue(new Date());
  const yearPageStart = Math.floor(year / 12) * 12;

  const monthCanBeSelected = (candidateYear: number, candidateMonth: number) => {
    const firstDay = dateValue(candidateYear, candidateMonth, 1);
    const lastDay = dateValue(candidateYear, candidateMonth, daysInMonth(candidateYear, candidateMonth));
    return candidateYear >= minYear && candidateYear <= maxYear && (!min || lastDay >= min) && (!max || firstDay <= max);
  };

  const canNavigate = (direction: -1 | 1) => {
    if (pickerView === 'years') {
      const nextStart = yearPageStart + direction * 12;
      return nextStart <= maxYear && nextStart + 11 >= minYear;
    }
    if (pickerView === 'months') {
      const nextYear = year + direction;
      return nextYear >= minYear && nextYear <= maxYear;
    }
    const target = new Date(year, month - 1 + direction, 1);
    return monthCanBeSelected(target.getFullYear(), target.getMonth() + 1);
  };

  const navigate = (direction: -1 | 1) => {
    setViewMonth((current) => {
      if (pickerView === 'years') {
        return new Date(current.getFullYear() + direction * 12, current.getMonth(), 1);
      }
      if (pickerView === 'months') {
        return new Date(current.getFullYear() + direction, current.getMonth(), 1);
      }
      return new Date(current.getFullYear(), current.getMonth() + direction, 1);
    });
  };

  const headerLabel = pickerView === 'years'
    ? `${yearPageStart}–${yearPageStart + 11}`
    : pickerView === 'months'
      ? String(year)
      : monthYearFormatter.format(viewMonth);

  return (
    <section className="event-picker date-calendar" aria-label={title}>
      <header>
        <strong>{title}</strong>
        <button type="button" onClick={onClose} aria-label="Fechar seletor"><X size={18} aria-hidden="true" /></button>
      </header>

      <div className="event-date-picker__month">
        <button
          type="button"
          aria-label={pickerView === 'years' ? 'Anos anteriores' : pickerView === 'months' ? 'Ano anterior' : 'Mês anterior'}
          disabled={!canNavigate(-1)}
          onClick={() => navigate(-1)}
        ><ChevronLeft size={18} aria-hidden="true" /></button>
        {quickNavigation && pickerView !== 'years' ? (
          <button
            className="event-date-picker__heading"
            type="button"
            onClick={() => setPickerView('years')}
            aria-label="Escolher ano e mês"
          >{headerLabel}</button>
        ) : <span aria-live="polite">{headerLabel}</span>}
        <button
          type="button"
          aria-label={pickerView === 'years' ? 'Próximos anos' : pickerView === 'months' ? 'Próximo ano' : 'Próximo mês'}
          disabled={!canNavigate(1)}
          onClick={() => navigate(1)}
        ><ChevronRight size={18} aria-hidden="true" /></button>
      </div>

      {pickerView === 'years' ? (
        <div className="event-date-picker__years" aria-label="Escolha o ano">
          {Array.from({ length: 12 }, (_, index) => yearPageStart + index).map((candidateYear) => (
            <button
              key={candidateYear}
              type="button"
              className={candidateYear === selectedDate?.year ? 'is-selected' : ''}
              aria-pressed={candidateYear === selectedDate?.year}
              disabled={candidateYear < minYear || candidateYear > maxYear}
              onClick={() => {
                setViewMonth((current) => new Date(candidateYear, current.getMonth(), 1));
                setPickerView('months');
              }}
            >{candidateYear}</button>
          ))}
        </div>
      ) : pickerView === 'months' ? (
        <div className="event-date-picker__months" aria-label="Escolha o mês">
          {monthNames.map((monthName, index) => {
            const candidateMonth = index + 1;
            return (
              <button
                key={monthName}
                type="button"
                className={year === selectedDate?.year && candidateMonth === selectedDate?.month ? 'is-selected' : ''}
                aria-pressed={year === selectedDate?.year && candidateMonth === selectedDate?.month}
                disabled={!monthCanBeSelected(year, candidateMonth)}
                onClick={() => {
                  setViewMonth(new Date(year, index, 1));
                  setPickerView('days');
                }}
              >{monthName}</button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="event-date-picker__weekdays" aria-hidden="true">
            {weekdays.map((weekday, index) => <span key={`${weekday}-${index}`}>{weekday}</span>)}
          </div>
          <div className="event-date-picker__days">
            {calendarDays.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} />;
              const candidate = dateValue(year, month, day);
              const isDisabled = Boolean((min && candidate < min) || (max && candidate > max));
              return (
                <button
                  key={candidate}
                  type="button"
                  className={candidate === value ? 'is-selected' : ''}
                  aria-pressed={candidate === value}
                  aria-current={candidate === today ? 'date' : undefined}
                  disabled={isDisabled}
                  onClick={() => { onChange(candidate); onClose(); }}
                  aria-label={fullDateFormatter.format(new Date(`${candidate}T12:00:00`))}
                >{day}</button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
