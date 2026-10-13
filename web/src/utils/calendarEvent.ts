import type {
  CalendarEvent,
  EventRecurrence,
  EventRecurrenceFrequency,
  EventScope,
  EventStatus
} from '../types/domain';

export const DEFAULT_EVENT_CATEGORY_ID = 'general';
export const DEFAULT_EVENT_STATUS: EventStatus = 'scheduled';
export const DEFAULT_EVENT_SCOPE: EventScope = 'couple';
/** Shared fallback for timed events whose canonical row has no end timestamp. */
export const DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES = 45;

export interface EventCategoryDefinition {
  id: string;
  label: string;
  icon: string;
  color: string;
}

/** Visual metadata stays in one reusable registry instead of being copied into event rows. */
export const EVENT_CATEGORIES: Readonly<Record<string, EventCategoryDefinition>> = Object.freeze({
  goals: { id: 'goals', label: 'Meta concluída', icon: 'circle-check', color: '#059669' },
  general: { id: 'general', label: 'Geral', icon: 'calendar-days', color: '#7C3AED' },
  date: { id: 'date', label: 'Encontro', icon: 'heart', color: '#E11D48' },
  work: { id: 'work', label: 'Trabalho', icon: 'briefcase-business', color: '#2563EB' },
  study: { id: 'study', label: 'Estudo', icon: 'book-open', color: '#4F46E5' },
  health: { id: 'health', label: 'Saúde', icon: 'heart-pulse', color: '#059669' },
  reminder: { id: 'reminder', label: 'Lembrete', icon: 'bell', color: '#D97706' },
  special: { id: 'special', label: 'Data especial', icon: 'sparkles', color: '#DB2777' },
  routine: { id: 'routine', label: 'Rotina', icon: 'repeat-2', color: '#0891B2' },
  anniversary: { id: 'anniversary', label: 'Aniversário de namoro', icon: 'sparkles', color: '#BE123C' },
  birthday: { id: 'birthday', label: 'Aniversário', icon: 'cake', color: '#D97706' },
  travel: { id: 'travel', label: 'Viagem', icon: 'map-pinned', color: '#0284C7' },
  task: { id: 'task', label: 'Tarefa', icon: 'circle-check', color: '#059669' }
});

const EVENT_CATEGORY_ORDER = [
  'general', 'date', 'work', 'study', 'health', 'travel', 'reminder', 'special', 'routine'
] as const;

export const EVENT_CATEGORY_OPTIONS: ReadonlyArray<EventCategoryDefinition> = Object.freeze(
  EVENT_CATEGORY_ORDER.map((id) => EVENT_CATEGORIES[id])
);

const EVENT_SCOPES = new Set<EventScope>(['personal', 'couple']);
const EVENT_STATUSES = new Set<EventStatus>(['pending', 'scheduled', 'confirmed', 'completed', 'cancelled']);
const RECURRENCE_FREQUENCIES = new Set<EventRecurrenceFrequency>([
  'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom'
]);
const CATEGORY_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,49}$/;

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

function stringOrNull(value: unknown) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function normalizeTimeZone(value: unknown, fallback = 'UTC') {
  const candidate = stringOrNull(value) ?? fallback;
  try {
    new Intl.DateTimeFormat('en', { timeZone: candidate }).format();
    return candidate;
  } catch {
    return fallback;
  }
}

export function normalizeEventRecurrence(value: unknown): EventRecurrence | null {
  if (value === null || value === undefined) return null;
  const source = record(value);
  const frequency = RECURRENCE_FREQUENCIES.has(source.frequency as EventRecurrenceFrequency)
    ? source.frequency as EventRecurrenceFrequency
    : null;
  if (!frequency) return null;

  const defaultInterval = frequency === 'biweekly' ? 2 : 1;
  const interval = typeof source.interval === 'number'
    && Number.isInteger(source.interval)
    && source.interval > 0
    && source.interval <= 366
    ? Number(source.interval)
    : defaultInterval;
  const defaultWeekdays = frequency === 'weekdays' ? [1, 2, 3, 4, 5] : [];
  const weekdays = Array.isArray(source.weekdays)
    ? [...new Set(source.weekdays.filter((day): day is number => (
        typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 7
      )))].sort()
    : defaultWeekdays;
  const untilCandidate = stringOrNull(source.until);
  const until = untilCandidate && !Number.isNaN(new Date(untilCandidate).getTime()) ? untilCandidate : null;
  const countCandidate = typeof source.count === 'number'
    && Number.isInteger(source.count)
    && source.count > 0
    && source.count <= 1000
    ? source.count
    : null;
  const rule = frequency === 'custom' ? stringOrNull(source.rule) : null;
  if (frequency === 'custom' && !rule) return null;
  const count = until ? null : countCandidate;

  return { ...source, frequency, interval, weekdays, until, count, rule };
}

export function normalizeCalendarEvent(value: unknown): CalendarEvent {
  const source = record(value);
  const scope = EVENT_SCOPES.has(source.scope as EventScope)
    ? source.scope as EventScope
    : DEFAULT_EVENT_SCOPE;
  const status = EVENT_STATUSES.has(source.status as EventStatus)
    ? source.status as EventStatus
    : DEFAULT_EVENT_STATUS;
  const startTimezone = normalizeTimeZone(source.start_timezone);
  const endTime = stringOrNull(source.end_time);

  return {
    id: String(source.id ?? ''),
    ...(source.monthly_goal_id ? { monthly_goal_id: stringOrNull(source.monthly_goal_id) } : {}),
    room_id: String(source.room_id ?? ''),
    user_1: stringOrNull(source.user_1),
    user_2: stringOrNull(source.user_2),
    scope,
    owner_user_id: scope === 'personal' ? stringOrNull(source.owner_user_id) : null,
    title: String(source.title ?? ''),
    start_time: String(source.start_time ?? ''),
    start_timezone: startTimezone,
    end_time: endTime,
    end_timezone: endTime ? normalizeTimeZone(source.end_timezone, startTimezone) : null,
    all_day: source.all_day === true,
    category_id: typeof source.category_id === 'string' && CATEGORY_ID_PATTERN.test(source.category_id)
      ? source.category_id
      : DEFAULT_EVENT_CATEGORY_ID,
    status,
    recurrence: normalizeEventRecurrence(source.recurrence)
  };
}

export function normalizeCalendarEvents(values: unknown): CalendarEvent[] {
  return Array.isArray(values) ? values.map(normalizeCalendarEvent) : [];
}

export function getEventCategory(categoryId?: string | null) {
  return EVENT_CATEGORIES[categoryId ?? ''] ?? EVENT_CATEGORIES[DEFAULT_EVENT_CATEGORY_ID];
}
