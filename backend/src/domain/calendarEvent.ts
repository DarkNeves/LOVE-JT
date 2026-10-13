export type EventScope = "personal" | "couple";
export type EventStatus = "pending" | "scheduled" | "confirmed" | "completed" | "cancelled";
export type EventRecurrenceFrequency =
  | "daily"
  | "weekdays"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "yearly"
  | "custom";

export interface EventRecurrence {
  frequency: EventRecurrenceFrequency;
  interval: number;
  /** ISO weekday numbers: Monday = 1, Sunday = 7. */
  weekdays: number[];
  until: string | null;
  count: number | null;
  rule: string | null;
}

/** Canonical event returned by the Agenda API. */
export interface CalendarEvent {
  /** Server-managed linkage; absent/null for manual events. */
  monthly_goal_id?: string | null;
  id: string;
  room_id: string;
  user_1: string | null;
  user_2: string | null;
  scope: EventScope;
  owner_user_id: string | null;
  title: string;
  /** ISO instant interpreted for display in the accompanying IANA timezone. */
  start_time: string;
  start_timezone: string;
  /** Optional end; all-day events use an exclusive end instant/date. */
  end_time: string | null;
  end_timezone: string | null;
  all_day: boolean;
  category_id: string;
  status: EventStatus;
  recurrence: EventRecurrence | null;
}

export const DEFAULT_EVENT_SCOPE: EventScope = "couple";
export const DEFAULT_EVENT_STATUS: EventStatus = "scheduled";
export const DEFAULT_EVENT_CATEGORY_ID = "general";

const EVENT_SCOPES = new Set<EventScope>(["personal", "couple"]);
const EVENT_STATUSES = new Set<EventStatus>([
  "pending", "scheduled", "confirmed", "completed", "cancelled",
]);
const RECURRENCE_FREQUENCIES = new Set<EventRecurrenceFrequency>([
  "daily", "weekdays", "weekly", "biweekly", "monthly", "yearly", "custom",
]);
const CATEGORY_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,49}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

export function isEventScope(value: unknown): value is EventScope {
  return EVENT_SCOPES.has(value as EventScope);
}

export function isEventStatus(value: unknown): value is EventStatus {
  return EVENT_STATUSES.has(value as EventStatus);
}

export function isValidCategoryId(value: unknown): value is string {
  return typeof value === "string" && CATEGORY_ID_PATTERN.test(value);
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export function isValidEventRecurrence(value: unknown): boolean {
  if (!isRecord(value) || !RECURRENCE_FREQUENCIES.has(value.frequency as EventRecurrenceFrequency)) {
    return false;
  }
  if (value.interval !== undefined && (
    typeof value.interval !== "number"
    || !Number.isInteger(value.interval)
    || value.interval < 1
    || value.interval > 366
  )) {
    return false;
  }
  if (value.weekdays !== undefined && (
    !Array.isArray(value.weekdays)
    || value.weekdays.some((day) => (
      typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 7
    ))
  )) {
    return false;
  }
  if (value.until !== undefined && value.until !== null && (
    typeof value.until !== "string" || Number.isNaN(new Date(value.until).getTime())
  )) {
    return false;
  }
  if (value.count !== undefined && value.count !== null && (
    typeof value.count !== "number"
    || !Number.isInteger(value.count)
    || value.count < 1
    || value.count > 1000
  )) {
    return false;
  }
  if (value.until != null && value.count != null) return false;
  if (value.rule !== undefined && value.rule !== null && (
    typeof value.rule !== "string" || !value.rule.trim() || value.rule.length > 1000
  )) {
    return false;
  }
  return value.frequency !== "custom"
    || (typeof value.rule === "string" && Boolean(value.rule.trim()));
}

export function normalizeEventRecurrence(value: unknown): EventRecurrence | null {
  if (!isValidEventRecurrence(value) || !isRecord(value)) return null;
  const frequency = value.frequency as EventRecurrenceFrequency;
  const defaultInterval = frequency === "biweekly" ? 2 : 1;
  const defaultWeekdays = frequency === "weekdays" ? [1, 2, 3, 4, 5] : [];
  const weekdays = Array.isArray(value.weekdays)
    ? Array.from(new Set(value.weekdays as number[])).sort((left, right) => left - right)
    : defaultWeekdays;
  return {
    ...value,
    frequency,
    interval: typeof value.interval === "number" && Number.isInteger(value.interval)
      ? value.interval
      : defaultInterval,
    weekdays,
    until: stringOrNull(value.until),
    count: typeof value.count === "number" && Number.isInteger(value.count) ? value.count : null,
    rule: frequency === "custom" ? stringOrNull(value.rule) : null,
  };
}

function normalizedTimeZone(value: unknown, fallback = "UTC") {
  return isValidTimeZone(value) ? value : fallback;
}

/** Adds safe defaults for rows created before the Stage 1 fields existed. */
export function normalizeCalendarEventRow(value: unknown): CalendarEvent {
  const source = isRecord(value) ? value : {};
  const scope = isEventScope(source.scope) ? source.scope : DEFAULT_EVENT_SCOPE;
  const startTimezone = normalizedTimeZone(source.start_timezone);
  const endTime = stringOrNull(source.end_time);
  return {
    ...(source.monthly_goal_id ? { monthly_goal_id: stringOrNull(source.monthly_goal_id) } : {}),
    id: String(source.id ?? ""),
    room_id: String(source.room_id ?? ""),
    user_1: stringOrNull(source.user_1),
    user_2: stringOrNull(source.user_2),
    scope,
    owner_user_id: scope === "personal" ? stringOrNull(source.owner_user_id) : null,
    title: String(source.title ?? ""),
    start_time: String(source.start_time ?? ""),
    start_timezone: startTimezone,
    end_time: endTime,
    end_timezone: endTime ? normalizedTimeZone(source.end_timezone, startTimezone) : null,
    all_day: source.all_day === true,
    category_id: isValidCategoryId(source.category_id)
      ? source.category_id
      : DEFAULT_EVENT_CATEGORY_ID,
    status: isEventStatus(source.status) ? source.status : DEFAULT_EVENT_STATUS,
    recurrence: normalizeEventRecurrence(source.recurrence),
  };
}
