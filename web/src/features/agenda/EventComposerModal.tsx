import {
  Bell,
  BellOff,
  BellRing,
  BookOpen,
  BriefcaseBusiness,
  Cake,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleCheck,
  Clock,
  Heart,
  HeartPulse,
  MapPinned,
  Repeat2,
  Sparkles,
  Tags,
  UserRound,
  Users,
  X
} from 'lucide-react';
import { type CSSProperties, type FormEvent, type KeyboardEvent, type PropsWithChildren, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '../../components/common/Button';
import { BottomSheet } from '../../components/common/BottomSheet';
import { Modal } from '../../components/common/Modal';
import { DatePickerSurface } from '../../components/common/DatePickerSurface';
import { useAppServices } from '../../services/AppServicesProvider';
import type {
  CalendarEvent,
  EventRecurrence,
  EventRecurrenceFrequency,
  EventScope,
  EventStatus
} from '../../types/domain';
import {
  dateTimeInTimeZone,
  dateTimeInputValuesInTimeZone,
  localDateInputValue,
  localTimeInputValue,
  parseDateOnly
} from '../../utils/date';
import {
  DEFAULT_EVENT_CATEGORY_ID,
  DEFAULT_EVENT_SCOPE,
  DEFAULT_EVENT_STATUS,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_OPTIONS,
  type EventCategoryDefinition
} from '../../utils/calendarEvent';
import { markHomeActivity } from '../../utils/homeActivity';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { EventDateTimePicker } from './EventDateTimePicker';
import type { useAgendaReminders } from './useAgendaReminders';
import { useFinanceSheetViewport } from '../finance/financeSheetViewport';

interface EventComposerModalProps {
  isOpen: boolean;
  event?: CalendarEvent | null;
  reminders: ReturnType<typeof useAgendaReminders>;
  onClose: () => void;
  onSaved?: (event: CalendarEvent) => void;
  presentation?: 'modal' | 'bottom-sheet';
}

/** Presentation only: the event form and its save/validation ownership stay below. */
function EventComposerSurface({ presentation, isOpen, onClose, title, description, footer, busy, children }: PropsWithChildren<{
  presentation: 'modal' | 'bottom-sheet'; isOpen: boolean; onClose: () => void;
  title: string; description: string; footer: ReactNode; busy: boolean;
}>) {
  // Existing UI-only viewport adapter: no financial data or operations are involved.
  const sheetStyle = useFinanceSheetViewport(isOpen && presentation === 'bottom-sheet');
  if (presentation === 'modal') return <Modal isOpen={isOpen} onClose={onClose}
    backdropVariant="light-blur" motionPreset="fast" size="lg" className="event-composer-modal"
    resetScrollOnOpen title={title} description={description} footer={footer}>{children}</Modal>;
  return <BottomSheet isOpen={isOpen} onClose={onClose} dismissDisabled={busy} ariaLabel={title}
    className="event-composer-sheet" style={sheetStyle}
    header={<header className="event-composer-sheet__header">
      <div><h2>{title}</h2><p>{description}</p></div>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar" data-dialog-initial-focus="">
        <X size={20} aria-hidden="true" />
      </button>
    </header>}>
    {children}
    <footer className="event-composer-sheet__footer">{footer}</footer>
  </BottomSheet>;
}

type PickerTarget = 'start-date' | 'start-time' | 'end-date' | 'end-time' | 'recurrence-until-date';
type RecurrenceSelection = 'none' | EventRecurrenceFrequency;
type RecurrenceEndMode = 'never' | 'until' | 'count';

const RECURRENCE_OPTIONS: ReadonlyArray<{ id: RecurrenceSelection; label: string }> = [
  { id: 'none', label: 'Não repetir' },
  { id: 'daily', label: 'Diariamente' },
  { id: 'weekdays', label: 'Dias úteis' },
  { id: 'weekly', label: 'Semanalmente' },
  { id: 'biweekly', label: 'A cada 2 semanas' },
  { id: 'monthly', label: 'Mensalmente' },
  { id: 'yearly', label: 'Anualmente' },
  { id: 'custom', label: 'Personalizado' }
];

const STATUS_OPTIONS: ReadonlyArray<{ id: EventStatus; label: string }> = [
  { id: 'pending', label: 'Pendente' },
  { id: 'scheduled', label: 'Agendado' },
  { id: 'confirmed', label: 'Confirmado' },
  { id: 'completed', label: 'Concluído' },
  { id: 'cancelled', label: 'Cancelado' }
];

const WEEKDAYS = [
  { id: 1, label: 'S', rule: 'MO' },
  { id: 2, label: 'T', rule: 'TU' },
  { id: 3, label: 'Q', rule: 'WE' },
  { id: 4, label: 'Q', rule: 'TH' },
  { id: 5, label: 'S', rule: 'FR' },
  { id: 6, label: 'S', rule: 'SA' },
  { id: 7, label: 'D', rule: 'SU' }
] as const;

const CATEGORY_ICONS = {
  'calendar-days': CalendarDays,
  heart: Heart,
  'briefcase-business': BriefcaseBusiness,
  'book-open': BookOpen,
  'heart-pulse': HeartPulse,
  bell: Bell,
  sparkles: Sparkles,
  'repeat-2': Repeat2,
  cake: Cake,
  'map-pinned': MapPinned,
  'circle-check': CircleCheck
} as const;

function RecurrenceSelect({
  value,
  onChange
}: {
  value: RecurrenceSelection;
  onChange: (value: RecurrenceSelection) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = Math.max(0, RECURRENCE_OPTIONS.findIndex((option) => option.id === value));
  const selectedOption = RECURRENCE_OPTIONS.find((option) => option.id === value)
    ?? { id: 'none' as const, label: 'Não repetir' };

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const frame = window.requestAnimationFrame(() => optionRefs.current[activeIndex]?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [activeIndex, isOpen]);

  const open = (index = selectedIndex) => {
    setActiveIndex(index);
    setIsOpen(true);
  };

  const choose = (option: RecurrenceSelection) => {
    onChange(option);
    setIsOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open(selectedIndex);
    }
  };

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      setIsOpen(false);
      return;
    }
    let nextIndex = index;
    if (event.key === 'ArrowDown') nextIndex = (index + 1) % RECURRENCE_OPTIONS.length;
    else if (event.key === 'ArrowUp') nextIndex = (index - 1 + RECURRENCE_OPTIONS.length) % RECURRENCE_OPTIONS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = RECURRENCE_OPTIONS.length - 1;
    else return;
    event.preventDefault();
    setActiveIndex(nextIndex);
  };

  return (
    <div className={`event-recurrence-select${isOpen ? ' is-open' : ''}`} ref={rootRef}>
      <button
        ref={triggerRef}
        className="event-recurrence-select__trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls="event-recurrence-options"
        aria-labelledby="event-recurrence-label event-recurrence-value"
        onClick={() => isOpen ? setIsOpen(false) : open()}
        onKeyDown={handleTriggerKeyDown}
      >
        <span id="event-recurrence-value">{selectedOption.label}</span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {isOpen ? (
        <div
          className="event-recurrence-select__options"
          id="event-recurrence-options"
          role="listbox"
          aria-labelledby="event-recurrence-label"
        >
          {RECURRENCE_OPTIONS.map((option, index) => (
            <button
              key={option.id}
              ref={(node) => { optionRefs.current[index] = node; }}
              className={option.id === value ? 'is-selected' : ''}
              type="button"
              role="option"
              aria-selected={option.id === value}
              tabIndex={index === activeIndex ? 0 : -1}
              onClick={() => choose(option.id)}
              onFocus={() => setActiveIndex(index)}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
            >
              <span>{option.label}</span>
              {option.id === value ? <Check size={16} aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function nextExactHour() {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date;
}

function addDays(value: string, amount: number) {
  const parsed = parseDateOnly(value);
  if (!parsed) return value;
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + amount));
  return date.toISOString().slice(0, 10);
}

function formatDate(value: string) {
  const parsed = parseDateOnly(value);
  if (!parsed) return 'Escolher data';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(
    new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12))
  );
}

function isoWeekday(value: string) {
  const parsed = parseDateOnly(value);
  if (!parsed) return 1;
  const weekday = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function buildRecurrence(
  frequency: RecurrenceSelection,
  startDate: string,
  customInterval: number,
  customWeekdays: number[],
  existingRecurrence: EventRecurrence | null,
  preserveExistingPattern: boolean,
  until: string | null,
  count: number | null
): EventRecurrence | null {
  if (frequency === 'none') return null;
  if (preserveExistingPattern && existingRecurrence?.frequency === frequency) {
    return { ...existingRecurrence, until, count };
  }
  const startWeekday = isoWeekday(startDate);
  const weekdays = frequency === 'weekdays'
    ? [1, 2, 3, 4, 5]
    : frequency === 'weekly' || frequency === 'biweekly'
      ? [startWeekday]
      : frequency === 'custom'
        ? [...customWeekdays].sort((left, right) => left - right)
        : [];
  const interval = frequency === 'biweekly' ? 2 : frequency === 'custom' ? customInterval : 1;
  const rule = frequency === 'custom'
    ? `FREQ=WEEKLY;INTERVAL=${interval};BYDAY=${weekdays
        .map((day) => WEEKDAYS.find((weekday) => weekday.id === day)?.rule)
        .filter(Boolean)
        .join(',')}`
    : null;
  return { frequency, interval, weekdays, until, count, rule };
}

function reminderCopy(status: EventComposerModalProps['reminders']['status']) {
  if (status === 'subscribed') return 'Notificações ativas neste dispositivo.';
  if (status === 'denied') return 'Permissão bloqueada nas configurações do navegador.';
  if (status === 'unsupported') return 'Este navegador não oferece Web Push.';
  if (status === 'checking') return 'Verificando as notificações deste dispositivo…';
  return 'Ative as notificações para receber os lembretes automáticos.';
}

export function EventComposerModal({
  isOpen,
  event,
  reminders,
  onClose,
  onSaved,
  presentation = 'modal'
}: EventComposerModalProps) {
  const { calendar } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [hasEnd, setHasEnd] = useState(true);
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [scope, setScope] = useState<EventScope>(DEFAULT_EVENT_SCOPE);
  const [categoryId, setCategoryId] = useState(DEFAULT_EVENT_CATEGORY_ID);
  const [status, setStatus] = useState<EventStatus>(DEFAULT_EVENT_STATUS);
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<RecurrenceSelection>('none');
  const [recurrencePatternTouched, setRecurrencePatternTouched] = useState(false);
  const [customInterval, setCustomInterval] = useState(1);
  const [customWeekdays, setCustomWeekdays] = useState<number[]>([]);
  const [recurrenceEndMode, setRecurrenceEndMode] = useState<RecurrenceEndMode>('never');
  const [recurrenceUntilDate, setRecurrenceUntilDate] = useState('');
  const [recurrenceCount, setRecurrenceCount] = useState(5);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const pickerAnchorRef = useRef<HTMLButtonElement | null>(null);
  const openPicker = (target: PickerTarget, anchor: HTMLButtonElement) => {
    pickerAnchorRef.current = anchor;
    setPicker(target);
  };
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEditing = Boolean(event);
  const timezone = event?.start_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const endTimezone = event?.end_timezone || timezone;
  const categoryOptions = useMemo<ReadonlyArray<EventCategoryDefinition>>(() => {
    if (!event?.category_id || EVENT_CATEGORY_OPTIONS.some((category) => category.id === event.category_id)) {
      return EVENT_CATEGORY_OPTIONS;
    }
    const existingCategory = EVENT_CATEGORIES[event.category_id];
    return [
      ...EVENT_CATEGORY_OPTIONS,
      existingCategory ?? {
        id: event.category_id,
        label: `Categoria existente (${event.category_id})`,
        icon: 'calendar-days',
        color: EVENT_CATEGORIES.general.color
      }
    ];
  }, [event?.category_id]);

  useEffect(() => {
    if (!isOpen) return;
    const initialStart = event
      ? dateTimeInputValuesInTimeZone(event.start_time, event.start_timezone)
      : null;
    const fallbackStart = nextExactHour();
    const initialStartDate = initialStart?.date ?? localDateInputValue(fallbackStart);
    const initialStartTime = initialStart?.time ?? localTimeInputValue(fallbackStart);
    const fallbackEnd = new Date(fallbackStart.getTime() + 60 * 60 * 1000);
    const initialEnd = event?.end_time
      ? dateTimeInputValuesInTimeZone(event.end_time, event.end_timezone || event.start_timezone)
      : null;
    const eventStartTime = event ? new Date(event.start_time).getTime() : Number.NaN;
    const eventFallbackEnd = event && Number.isFinite(eventStartTime)
      ? dateTimeInputValuesInTimeZone(
          new Date(eventStartTime + 60 * 60 * 1000).toISOString(),
          event.start_timezone
        )
      : null;
    const existingRecurrence = event?.recurrence ?? null;
    const existingUntil = existingRecurrence?.until
      ? dateTimeInputValuesInTimeZone(existingRecurrence.until, event?.start_timezone || timezone)
      : null;

    setTitle(event?.title ?? '');
    setStartDate(initialStartDate);
    setStartTime(initialStartTime);
    setHasEnd(event ? Boolean(event.end_time) : true);
    setEndDate(initialEnd?.date ?? eventFallbackEnd?.date ?? localDateInputValue(fallbackEnd));
    setEndTime(initialEnd?.time ?? eventFallbackEnd?.time ?? localTimeInputValue(fallbackEnd));
    setAllDay(event?.all_day ?? false);
    setScope(event?.scope ?? DEFAULT_EVENT_SCOPE);
    setCategoryId(event?.category_id ?? DEFAULT_EVENT_CATEGORY_ID);
    setStatus(event?.status ?? DEFAULT_EVENT_STATUS);
    setRecurrenceFrequency(existingRecurrence?.frequency ?? 'none');
    setRecurrencePatternTouched(false);
    setCustomInterval(existingRecurrence?.interval ?? 1);
    setCustomWeekdays(existingRecurrence?.weekdays.length
      ? existingRecurrence.weekdays
      : [isoWeekday(initialStartDate)]);
    setRecurrenceEndMode(existingRecurrence?.count !== null && existingRecurrence?.count !== undefined
      ? 'count'
      : existingRecurrence?.until ? 'until' : 'never');
    setRecurrenceUntilDate(existingUntil?.date ?? addDays(initialStartDate, 7));
    setRecurrenceCount(existingRecurrence?.count ?? 5);
    setIsAdvancedOpen(Boolean(existingRecurrence) || Boolean(event && event.status !== DEFAULT_EVENT_STATUS));
    setPicker(null);
    setError(null);
  }, [event, isOpen]);

  const selectRecurrence = (frequency: RecurrenceSelection) => {
    const wasDisabled = recurrenceFrequency === 'none';
    const patternChanged = recurrenceFrequency !== frequency;
    setRecurrenceFrequency(frequency);
    if (patternChanged) setRecurrencePatternTouched(true);
    if (frequency === 'none') {
      setRecurrenceEndMode('never');
      setRecurrenceUntilDate('');
      setRecurrenceCount(5);
      return;
    }
    if (wasDisabled) {
      setRecurrenceEndMode('never');
      setRecurrenceUntilDate(addDays(startDate, 7));
      setRecurrenceCount(5);
    }
    if (frequency === 'custom' && customWeekdays.length === 0) {
      setCustomWeekdays([isoWeekday(startDate)]);
    }
  };

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    if (!room?.room_id || !userId) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Dê um nome para este momento.');
      return;
    }
    if (!categoryOptions.some((category) => category.id === categoryId)) {
      setError('Escolha uma categoria válida.');
      return;
    }
    if (scope !== 'couple' && scope !== 'personal') {
      setError('Escolha para quem é este momento.');
      return;
    }

    const start = dateTimeInTimeZone(startDate, allDay ? '00:00' : startTime, timezone);
    if (!start) {
      setError('Escolha uma data e hora de início válidas.');
      return;
    }
    if (!isEditing && !allDay && start.getTime() <= Date.now()) {
      setError('Escolha uma data e hora no futuro.');
      return;
    }
    const end = hasEnd
      ? dateTimeInTimeZone(endDate, allDay ? '00:00' : endTime, endTimezone)
      : null;
    if (hasEnd && !end) {
      setError('Escolha uma data e hora de término válidas.');
      return;
    }
    if (end && end.getTime() <= start.getTime()) {
      setError('O término precisa acontecer depois do início.');
      return;
    }
    if (recurrenceFrequency === 'custom' && (
      !Number.isInteger(customInterval)
      || customInterval < 1
      || customInterval > 52
      || customWeekdays.length === 0
    )) {
      setError('Defina um intervalo e ao menos um dia para a repetição personalizada.');
      return;
    }

    let recurrenceUntil: string | null = null;
    let recurrenceOccurrenceCount: number | null = null;
    if (recurrenceFrequency !== 'none' && recurrenceEndMode === 'until') {
      if (!parseDateOnly(recurrenceUntilDate) || recurrenceUntilDate < startDate) {
        setError('Escolha uma data final igual ou posterior ao início.');
        return;
      }
      const untilInstant = dateTimeInTimeZone(
        recurrenceUntilDate,
        allDay ? '00:00' : startTime,
        timezone
      );
      if (!untilInstant) {
        setError('Escolha uma data final válida para a repetição.');
        return;
      }
      recurrenceUntil = untilInstant.toISOString();
    } else if (recurrenceFrequency !== 'none' && recurrenceEndMode === 'count') {
      if (!Number.isInteger(recurrenceCount) || recurrenceCount < 1 || recurrenceCount > 1000) {
        setError('Escolha entre 1 e 1000 ocorrências.');
        return;
      }
      recurrenceOccurrenceCount = recurrenceCount;
    }

    const recurrence = buildRecurrence(
      recurrenceFrequency,
      startDate,
      customInterval,
      customWeekdays,
      event?.recurrence ?? null,
      !recurrencePatternTouched,
      recurrenceUntil,
      recurrenceOccurrenceCount
    );
    setIsSaving(true);
    setError(null);
    try {
      const sharedInput = {
        room_id: room.room_id,
        title: cleanTitle,
        start_time: start.toISOString(),
        start_timezone: timezone,
        end_time: end?.toISOString() ?? null,
        end_timezone: end ? endTimezone : null,
        all_day: allDay,
        category_id: categoryId,
        status,
        recurrence
      };
      const saved = event
        ? await calendar.update(event.id, sharedInput)
        : await calendar.create({ ...sharedInput, scope });
      markHomeActivity(room.room_id, 'agenda');
      onSaved?.(saved);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Não foi possível ${isEditing ? 'salvar' : 'criar'} este momento.`);
    } finally {
      setIsSaving(false);
    }
  };

  const isRecurrenceEndPicker = picker === 'recurrence-until-date';
  const isEndPicker = picker === 'end-date' || picker === 'end-time';
  const isDatePicker = picker === 'start-date' || picker === 'end-date' || isRecurrenceEndPicker;
  const pickerDate = isRecurrenceEndPicker ? recurrenceUntilDate : isEndPicker ? endDate : startDate;
  const pickerTime = isEndPicker ? endTime : startTime;
  const pickerTitle = picker === 'start-date'
    ? 'Escolha a data de início'
    : picker === 'start-time'
      ? 'Escolha a hora de início'
      : picker === 'end-date'
        ? 'Escolha a data de término'
        : picker === 'recurrence-until-date'
          ? 'Escolha até quando repetir'
          : 'Escolha a hora de término';

  return (
    <>
    <EventComposerSurface
      presentation={presentation}
      busy={isSaving}
      isOpen={isOpen}
      onClose={isSaving ? () => undefined : picker ? () => setPicker(null) : onClose}
      title={isEditing ? 'Editar momento' : 'Planejar um momento'}
      description="Comece pelo essencial. Os detalhes adicionais ficam organizados em opções avançadas."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={isSaving || Boolean(picker)}>Cancelar</Button>
          <Button
            type="submit"
            form="event-composer"
            icon={isEditing ? <CheckCircle2 size={18} /> : <CalendarPlus size={18} />}
            isLoading={isSaving}
            disabled={Boolean(picker)}
          >
            {isEditing ? 'Salvar alterações' : 'Criar momento'}
          </Button>
        </>
      }
    >
      <form id="event-composer" onSubmit={submit} inert={picker ? true : undefined}>
        <div className="event-composer">
          <div className="event-composer__content">
            <section className="event-composer__section event-composer__section--primary">
              <label className="field">
                <span>Título</span>
                <input
                  value={title}
                  onChange={(inputEvent) => setTitle(inputEvent.target.value)}
                  maxLength={120}
                  placeholder="Jantar, cinema, nossa viagem…"
                  autoFocus={presentation === 'modal'}
                  required
                />
                <small className="character-count">{title.length}/120</small>
              </label>

              <fieldset className="event-composer__fieldset">
                <legend>Quando</legend>
                <div className="event-composer__toggles">
                  <label className="event-composer__toggle">
                    <input
                      type="checkbox"
                      checked={allDay}
                      onChange={(inputEvent) => {
                        const checked = inputEvent.target.checked;
                        setAllDay(checked);
                        if (checked && hasEnd && endDate <= startDate) setEndDate(addDays(startDate, 1));
                      }}
                    />
                    <span>Dia inteiro</span>
                  </label>
                  <label className="event-composer__toggle">
                    <input
                      type="checkbox"
                      checked={hasEnd}
                      onChange={(inputEvent) => {
                        const checked = inputEvent.target.checked;
                        setHasEnd(checked);
                        if (checked && allDay && endDate <= startDate) setEndDate(addDays(startDate, 1));
                      }}
                    />
                    <span>Definir término</span>
                  </label>
                </div>

                <div className={`event-composer__date-grid${allDay ? ' is-all-day' : ''}`}>
                  <div className="field">
                    <span>Início</span>
                    <button className="event-picker-trigger" type="button" aria-haspopup="dialog" aria-expanded={picker === 'start-date'} onClick={event => openPicker('start-date', event.currentTarget)}>
                      <CalendarDays size={17} /> {formatDate(startDate)}
                    </button>
                  </div>
                  {!allDay ? (
                    <div className="field">
                      <span>Hora</span>
                      <button className="event-picker-trigger" type="button" aria-haspopup="dialog" aria-expanded={picker === 'start-time'} onClick={event => openPicker('start-time', event.currentTarget)}>
                        <Clock size={17} /> {startTime || 'Escolher hora'}
                      </button>
                    </div>
                  ) : null}
                  {hasEnd ? (
                    <>
                      <div className="field">
                        <span>Término</span>
                        <button className="event-picker-trigger" type="button" aria-haspopup="dialog" aria-expanded={picker === 'end-date'} onClick={event => openPicker('end-date', event.currentTarget)}>
                          <CalendarDays size={17} /> {formatDate(endDate)}
                        </button>
                      </div>
                      {!allDay ? (
                        <div className="field">
                          <span>Hora</span>
                          <button className="event-picker-trigger" type="button" aria-haspopup="dialog" aria-expanded={picker === 'end-time'} onClick={event => openPicker('end-time', event.currentTarget)}>
                            <Clock size={17} /> {endTime || 'Escolher hora'}
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
                {allDay && hasEnd ? <small>Em eventos de dia inteiro, a data final é exclusiva.</small> : null}
              </fieldset>

              <fieldset className="event-composer__fieldset">
                <legend>Para quem</legend>
                <div className="event-composer__scope" role="group" aria-label="Visibilidade do evento">
                  <button
                    type="button"
                    className={scope === 'couple' ? 'is-selected' : ''}
                    aria-pressed={scope === 'couple'}
                    disabled={isEditing}
                    onClick={() => setScope('couple')}
                  >
                    <Users size={19} /><span><strong>Para nós</strong><small>Do casal · visível para ambos</small></span>
                  </button>
                  <button
                    type="button"
                    className={scope === 'personal' ? 'is-selected' : ''}
                    aria-pressed={scope === 'personal'}
                    disabled={isEditing}
                    onClick={() => setScope('personal')}
                  >
                    <UserRound size={19} /><span><strong>Para mim</strong><small>Pessoal · somente você</small></span>
                  </button>
                </div>
                {isEditing ? <small>A visibilidade é definida na criação e não pode ser transferida depois.</small> : null}
              </fieldset>

              <fieldset className="event-composer__fieldset">
                <legend><Tags size={15} /> Categoria</legend>
                <div className="event-category-grid">
                  {categoryOptions.map((category) => {
                    const Icon = CATEGORY_ICONS[category.icon as keyof typeof CATEGORY_ICONS] ?? CalendarDays;
                    return (
                      <button
                        key={category.id}
                        type="button"
                        className={categoryId === category.id ? 'is-selected' : ''}
                        style={{ '--event-category-color': category.color } as CSSProperties}
                        aria-pressed={categoryId === category.id}
                        onClick={() => setCategoryId(category.id)}
                      >
                        <span><Icon size={17} /></span>
                        <strong>{category.label}</strong>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </section>

            <section className={`event-composer__advanced${isAdvancedOpen ? ' is-open' : ''}`}>
              <button
                className="event-composer__advanced-trigger"
                type="button"
                aria-expanded={isAdvancedOpen}
                onClick={() => setIsAdvancedOpen((current) => !current)}
              >
                <span><Sparkles size={17} /><strong>Opções avançadas</strong></span>
                <ChevronDown size={18} aria-hidden="true" />
              </button>

              {isAdvancedOpen ? (
                <div className="event-composer__advanced-content">
                  <div className="field">
                    <span id="event-recurrence-label"><Repeat2 size={16} /> Repetição</span>
                    <RecurrenceSelect value={recurrenceFrequency} onChange={selectRecurrence} />
                  </div>

                  {recurrenceFrequency === 'custom' ? (
                    <div className="event-recurrence-custom">
                      <label className="field">
                        <span>Repetir a cada</span>
                        <span className="event-recurrence-custom__interval">
                          <input
                            type="number"
                            min={1}
                            max={52}
                            value={customInterval}
                            onChange={(inputEvent) => {
                              setCustomInterval(Number(inputEvent.target.value));
                              setRecurrencePatternTouched(true);
                            }}
                          />
                          <small>semanas</small>
                        </span>
                      </label>
                      <fieldset>
                        <legend>Dias da semana</legend>
                        <div>
                          {WEEKDAYS.map((weekday) => (
                            <button
                              key={weekday.id}
                              type="button"
                              className={customWeekdays.includes(weekday.id) ? 'is-selected' : ''}
                              aria-pressed={customWeekdays.includes(weekday.id)}
                              aria-label={['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'][weekday.id - 1]}
                              onClick={() => {
                                setCustomWeekdays((current) => current.includes(weekday.id)
                                  ? current.filter((day) => day !== weekday.id)
                                  : [...current, weekday.id]);
                                setRecurrencePatternTouched(true);
                              }}
                            >{weekday.label}</button>
                          ))}
                        </div>
                      </fieldset>
                    </div>
                  ) : null}

                  {recurrenceFrequency !== 'none' ? (
                    <fieldset className="event-recurrence-end">
                      <legend>Término da repetição</legend>
                      <div className="event-recurrence-end__modes" role="group" aria-label="Quando a repetição termina">
                        <button
                          type="button"
                          className={recurrenceEndMode === 'never' ? 'is-selected' : ''}
                          aria-pressed={recurrenceEndMode === 'never'}
                          onClick={() => setRecurrenceEndMode('never')}
                        >Nunca termina</button>
                        <button
                          type="button"
                          className={recurrenceEndMode === 'until' ? 'is-selected' : ''}
                          aria-pressed={recurrenceEndMode === 'until'}
                          onClick={() => {
                            setRecurrenceEndMode('until');
                            if (!recurrenceUntilDate || recurrenceUntilDate < startDate) {
                              setRecurrenceUntilDate(addDays(startDate, 7));
                            }
                          }}
                        >Até uma data</button>
                        <button
                          type="button"
                          className={recurrenceEndMode === 'count' ? 'is-selected' : ''}
                          aria-pressed={recurrenceEndMode === 'count'}
                          onClick={() => setRecurrenceEndMode('count')}
                        >Após X ocorrências</button>
                      </div>

                      {recurrenceEndMode === 'until' ? (
                        <div className="field event-recurrence-end__value">
                          <span>Repetir até</span>
                          <button
                            className="event-picker-trigger"
                            type="button"
                            aria-haspopup="dialog" aria-expanded={picker === 'recurrence-until-date'}
                            onClick={event => openPicker('recurrence-until-date', event.currentTarget)}
                          >
                            <CalendarDays size={17} /> {formatDate(recurrenceUntilDate)}
                          </button>
                        </div>
                      ) : recurrenceEndMode === 'count' ? (
                        <label className="field event-recurrence-end__value">
                          <span>Total de ocorrências</span>
                          <input
                            type="number"
                            min={1}
                            max={1000}
                            value={recurrenceCount}
                            onChange={(inputEvent) => setRecurrenceCount(Number(inputEvent.target.value))}
                          />
                          <small>Inclui o primeiro evento da série.</small>
                        </label>
                      ) : null}
                    </fieldset>
                  ) : null}

                  {event?.recurrence ? (
                    <p className="form-warning">
                      Este registro representa a série recorrente. Salvar altera a série; ocorrências isoladas ainda não são editáveis.
                    </p>
                  ) : null}

                  {isEditing ? (
                    <label className="field">
                      <span>Status</span>
                      <select value={status} onChange={(inputEvent) => setStatus(inputEvent.target.value as EventStatus)}>
                        {STATUS_OPTIONS.map((option) => (
                          <option key={option.id} value={option.id}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}

                  <div className="event-reminder-summary">
                    <span aria-hidden="true">{reminders.status === 'subscribed' ? <BellRing size={18} /> : <BellOff size={18} />}</span>
                    <div>
                      <strong>Lembretes automáticos</strong>
                      <p>{reminderCopy(reminders.status)}</p>
                    </div>
                    {reminders.status === 'available' || reminders.status === 'activating' || reminders.status === 'error' ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => void reminders.activate()}
                        isLoading={reminders.isActivating}
                      >Ativar</Button>
                    ) : null}
                    <small>Cadência atual: 1 dia, 20h, 16h, 7h, 3h, 30 min, 15 min e no horário.</small>
                    {reminders.error ? <small className="is-error">{reminders.error}</small> : null}
                  </div>
                </div>
              ) : null}
            </section>

            {error ? <p className="form-error" role="alert">{error}</p> : null}
          </div>
        </div>
      </form>
    </EventComposerSurface>
    <DatePickerSurface isOpen={isOpen && Boolean(picker)} onClose={() => setPicker(null)}
      anchorRef={pickerAnchorRef} ariaLabel={pickerTitle}>
      {picker ? <EventDateTimePicker
        key={picker}
        mode={isDatePicker ? 'date' : 'time'}
        date={pickerDate}
        time={pickerTime}
        title={pickerTitle}
        minDate={picker === 'start-date'
          ? (isEditing ? null : localDateInputValue(new Date()))
          : picker === 'end-date' || isRecurrenceEndPicker ? startDate : undefined}
        onDateChange={isRecurrenceEndPicker
          ? setRecurrenceUntilDate
          : isEndPicker ? setEndDate : (value) => {
            setStartDate(value);
            if (hasEnd && endDate < value) setEndDate(allDay ? addDays(value, 1) : value);
            if (recurrenceEndMode === 'until' && recurrenceUntilDate < value) {
              setRecurrenceUntilDate(addDays(value, 7));
            }
          }}
        onTimeChange={isEndPicker ? setEndTime : setStartTime}
        onClose={() => setPicker(null)}
      /> : null}
    </DatePickerSurface>
    </>
  );
}
