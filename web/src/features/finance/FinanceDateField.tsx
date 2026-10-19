import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { type KeyboardEvent, type RefObject, useRef, useState } from 'react';
import { dateKeyInTimeZone, formatDateOnly, localDateInputValue, parseDateOnly } from '../../utils/date';
import { DatePickerSurface } from '../../components/common/DatePickerSurface';
import { financeCalendarDays } from './financeCalendar';

const MIN = '1000-01-01', MAX = '9999-12-31';
const MONTH = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

function FinanceCalendar({ value, onSelect }: { value: string; onSelect: (date: string) => void }) {
  const today = dateKeyInTimeZone(new Date().toISOString(), 'America/Manaus');
  const initial = parseDateOnly(value) ?? parseDateOnly(today)!;
  const [month, setMonth] = useState(() => new Date(initial.year, initial.month - 1, 1, 12));
  const [focused, setFocused] = useState(value || today);
  const pendingFocus = useRef<string | null>(null);
  const reduced = useReducedMotion();
  const monthValue = localDateInputValue(month);
  const days = financeCalendarDays(monthValue);
  const navigate = (offset: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + offset, 1, 12);
    setFocused(localDateInputValue(next)); setMonth(next);
  };
  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLButtonElement) || !event.target.dataset.date) return;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (offset === undefined && event.key !== 'Home' && event.key !== 'End' && event.key !== 'PageUp' && event.key !== 'PageDown') return;
    event.preventDefault();
    const date = parseDateOnly(event.target.dataset.date)!;
    const next = new Date(date.year, date.month - 1, date.day, 12);
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      next.setDate(1); next.setMonth(next.getMonth() + (event.key === 'PageUp' ? -1 : 1));
      const last = new Date(next.getFullYear(), next.getMonth() + 1, 0, 12).getDate();
      next.setDate(Math.min(date.day, last));
    } else next.setDate(next.getDate() + (offset ?? (event.key === 'Home' ? -next.getDay() : 6 - next.getDay())));
    const candidate = localDateInputValue(next);
    if (!parseDateOnly(candidate) || candidate < MIN || candidate > MAX) return;
    setFocused(candidate);
    if (next.getMonth() !== month.getMonth() || next.getFullYear() !== month.getFullYear()) {
      pendingFocus.current = candidate; setMonth(new Date(next.getFullYear(), next.getMonth(), 1, 12));
    } else event.currentTarget.querySelector<HTMLButtonElement>(`[data-date="${candidate}"]`)?.focus({ preventScroll: true });
  };
  return <div className="finance-calendar date-calendar">
    <nav className="finance-calendar__month" aria-label="Mês do calendário">
      <button type="button" className="icon-button" aria-label="Mês anterior do calendário" disabled={monthValue.slice(0, 7) === MIN.slice(0, 7)} onClick={() => navigate(-1)}><ChevronLeft size={20} /></button>
      <strong aria-live="polite">{MONTH.format(month)}</strong>
      <button type="button" className="icon-button" aria-label="Próximo mês do calendário" disabled={monthValue.slice(0, 7) === MAX.slice(0, 7)} onClick={() => navigate(1)}><ChevronRight size={20} /></button>
    </nav>
    <div className="finance-calendar__weekdays" aria-hidden="true">{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((day, index) => <span key={index}>{day}</span>)}</div>
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={monthValue} className="finance-calendar__days" role="group" aria-label="Dias do mês" onKeyDown={moveFocus}
        ref={element => {
          if (element && pendingFocus.current) { element.querySelector<HTMLButtonElement>(`[data-date="${pendingFocus.current}"]`)?.focus({ preventScroll: true }); pendingFocus.current = null; }
        }}
        initial={reduced ? false : { y: 4, opacity: .96 }} animate={{ y: 0, opacity: 1 }}
        exit={{ y: reduced ? 0 : -2, opacity: reduced ? 1 : .97, transition: { duration: reduced ? 0 : .06 } }}
        transition={{ duration: reduced ? 0 : .14, ease: [.22, 1, .36, 1] }}>
        {days.map(day => <button key={day.value} type="button" data-date={day.value} className={!day.inMonth ? 'is-adjacent' : ''}
          aria-label={formatDateOnly(day.value) ?? day.value} aria-pressed={day.value === value} aria-current={day.value === today ? 'date' : undefined}
          tabIndex={day.value === focused ? 0 : -1} disabled={!parseDateOnly(day.value) || day.value < MIN || day.value > MAX}
          onFocus={() => setFocused(day.value)} onClick={() => onSelect(day.value)}>{day.day}</button>)}
      </motion.div>
    </AnimatePresence>
    <button type="button" className="finance-calendar__today" onClick={() => onSelect(today)}>Hoje</button>
  </div>;
}

export function FinanceDateField({ value, onChange, disabled, invalid, describedBy, inputRef, label = 'Data da compra' }: {
  value: string; onChange: (value: string) => void; disabled: boolean; invalid?: boolean; describedBy?: string;
  inputRef: RefObject<HTMLButtonElement | null>;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <div className="field"><span>{label}</span>
      <button ref={inputRef} type="button" className="finance-credit-select" aria-label={label} aria-haspopup="dialog" aria-expanded={open}
        value={value} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={describedBy} onClick={() => setOpen(true)}>
        <span>{formatDateOnly(value, { day: '2-digit', month: 'short', year: 'numeric' }) ?? 'Escolha a data'}</span><CalendarDays size={19} aria-hidden="true" />
      </button>
    </div>
    <DatePickerSurface isOpen={open} anchorRef={inputRef} ariaLabel={label === 'Data da compra' ? 'Selecionar data da compra' : 'Selecionar data de início'} onClose={() => setOpen(false)}>
      <header className="date-picker-surface__header"><strong>{label}</strong><button type="button" className="icon-button" aria-label="Fechar calendário" onClick={() => setOpen(false)}><X size={18} aria-hidden="true" /></button></header>
      <FinanceCalendar value={value} onSelect={date => { onChange(date); setOpen(false); }} />
    </DatePickerSurface>
  </>;
}
