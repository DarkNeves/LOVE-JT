import type { CalendarEvent, EventRecurrence } from '../types/domain';
import { dateTimeInTimeZone, dateTimeInputValuesInTimeZone, parseDateOnly } from './date';

const DAY_MS = 86_400_000;
const DEFAULT_MAX_OCCURRENCES = 1000;
const CUSTOM_WEEKLY_RULE = /^FREQ=WEEKLY;INTERVAL=([1-9]\d*);BYDAY=(MO|TU|WE|TH|FR|SA|SU)(?:,(MO|TU|WE|TH|FR|SA|SU))*$/;
const WEEKDAY_RULES: Readonly<Record<string, number>> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7
};

export interface CalendarEventOccurrence extends CalendarEvent {
  occurrence_id: string;
  source_event_id: string;
  source_start_time: string;
  source_end_time: string | null;
  occurrence_index: number;
  is_derived_occurrence: boolean;
}

interface ExpansionOptions {
  maxOccurrences?: number;
  maxOccurrencesPerEvent?: number;
}

interface WeeklyPattern {
  interval: number;
  weekdays: number[];
}

function dateKeyToEpoch(value: string) {
  const parsed = parseDateOnly(value);
  return parsed ? Date.UTC(parsed.year, parsed.month - 1, parsed.day) : Number.NaN;
}

function dateKeyFromEpoch(value: number) {
  return new Date(value).toISOString().slice(0, 10);
}

function addDays(value: string, amount: number) {
  const epoch = dateKeyToEpoch(value);
  return Number.isFinite(epoch) ? dateKeyFromEpoch(epoch + amount * DAY_MS) : value;
}

function dayDifference(start: string, end: string) {
  return Math.floor((dateKeyToEpoch(end) - dateKeyToEpoch(start)) / DAY_MS);
}

function monthDifference(start: string, end: string) {
  const left = parseDateOnly(start);
  const right = parseDateOnly(end);
  return left && right ? (right.year - left.year) * 12 + right.month - left.month : 0;
}

function addMonthsKeepingDay(value: string, months: number) {
  const parsed = parseDateOnly(value);
  if (!parsed) return null;
  const monthIndex = parsed.year * 12 + parsed.month - 1 + months;
  const year = Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12;
  const candidate = new Date(Date.UTC(year, month, parsed.day));
  if (candidate.getUTCFullYear() !== year || candidate.getUTCMonth() !== month) return null;
  return candidate.toISOString().slice(0, 10);
}

function addYearsKeepingDate(value: string, years: number) {
  const parsed = parseDateOnly(value);
  if (!parsed) return null;
  const candidate = new Date(Date.UTC(parsed.year + years, parsed.month - 1, parsed.day));
  if (candidate.getUTCMonth() !== parsed.month - 1 || candidate.getUTCDate() !== parsed.day) return null;
  return candidate.toISOString().slice(0, 10);
}

function isoWeekday(value: string) {
  const epoch = dateKeyToEpoch(value);
  if (!Number.isFinite(epoch)) return 1;
  const weekday = new Date(epoch).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function startOfIsoWeek(value: string) {
  return addDays(value, 1 - isoWeekday(value));
}

function normalizedWeekdays(values: number[], fallback: number) {
  const weekdays = [...new Set(values.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))]
    .sort((left, right) => left - right);
  return weekdays.length ? weekdays : [fallback];
}

function customWeeklyPattern(recurrence: EventRecurrence): WeeklyPattern | null {
  if (!recurrence.rule || !CUSTOM_WEEKLY_RULE.test(recurrence.rule)) return null;
  const parts = recurrence.rule.split(';');
  const interval = Number(parts.find((part) => part.startsWith('INTERVAL='))?.slice(9));
  const ruleDays = parts.find((part) => part.startsWith('BYDAY='))?.slice(6).split(',') ?? [];
  const weekdays = ruleDays.map((day) => WEEKDAY_RULES[day]).filter(Boolean);
  const normalized = normalizedWeekdays(recurrence.weekdays, 1);
  if (
    !Number.isInteger(interval)
    || interval < 1
    || interval > 52
    || interval !== recurrence.interval
    || weekdays.length !== normalized.length
    || weekdays.some((day, index) => day !== normalized[index])
  ) {
    return null;
  }
  return { interval, weekdays };
}

export function canExpandEventRecurrence(recurrence: EventRecurrence | null) {
  return recurrence !== null
    && (recurrence.frequency !== 'custom' || customWeeklyPattern(recurrence) !== null);
}

function occurrenceFrom(
  source: CalendarEvent,
  occurrenceStart: Date,
  occurrenceIndex: number
): CalendarEventOccurrence {
  const sourceStart = new Date(source.start_time).getTime();
  const sourceEnd = source.end_time ? new Date(source.end_time).getTime() : Number.NaN;
  const duration = Number.isFinite(sourceStart) && Number.isFinite(sourceEnd) && sourceEnd > sourceStart
    ? sourceEnd - sourceStart
    : null;
  const startTime = occurrenceStart.toISOString();
  const isDerived = occurrenceStart.getTime() !== sourceStart;
  return {
    ...source,
    start_time: startTime,
    end_time: duration === null ? null : new Date(occurrenceStart.getTime() + duration).toISOString(),
    end_timezone: duration === null ? null : source.end_timezone ?? source.start_timezone,
    occurrence_id: `${source.id}@${startTime}`,
    source_event_id: source.id,
    source_start_time: source.start_time,
    source_end_time: source.end_time,
    occurrence_index: occurrenceIndex,
    is_derived_occurrence: isDerived
  };
}

function expandSourceEvent(
  source: CalendarEvent,
  rangeStart: Date,
  rangeEnd: Date,
  maxOccurrences: number
) {
  const sourceStart = new Date(source.start_time);
  if (Number.isNaN(sourceStart.getTime()) || rangeEnd <= rangeStart) return [];

  const occurrences: CalendarEventOccurrence[] = [];
  const append = (start: Date, index: number) => {
    if (occurrences.length >= maxOccurrences) return false;
    if (start >= rangeStart && start < rangeEnd) occurrences.push(occurrenceFrom(source, start, index));
    return start < rangeEnd;
  };

  append(sourceStart, 0);
  const recurrence = source.recurrence;
  if (!recurrence || !canExpandEventRecurrence(recurrence)) return occurrences;

  const baseWall = dateTimeInputValuesInTimeZone(source.start_time, source.start_timezone);
  const rangeStartWall = dateTimeInputValuesInTimeZone(rangeStart.toISOString(), source.start_timezone);
  const rangeEndWall = dateTimeInputValuesInTimeZone(rangeEnd.toISOString(), source.start_timezone);
  if (!baseWall || !rangeStartWall || !rangeEndWall) return occurrences;

  const until = recurrence.until ? new Date(recurrence.until).getTime() : Number.POSITIVE_INFINITY;
  const count = recurrence.count;
  const hasCount = count !== null;
  const wallEndLimit = addDays(rangeEndWall.date, 2);
  const emitDate = (date: string, index: number) => {
    if (count !== null && index >= count) return 'stop' as const;
    const instant = dateTimeInTimeZone(date, baseWall.time, source.start_timezone);
    if (!instant || instant.getTime() <= sourceStart.getTime()) return 'continue' as const;
    if (instant.getTime() > until) return 'stop' as const;
    return append(instant, index) ? 'continue' as const : 'stop' as const;
  };

  if (recurrence.frequency === 'daily') {
    const interval = Math.max(1, recurrence.interval);
    let step = hasCount
      ? 1
      : Math.max(1, Math.floor(dayDifference(baseWall.date, rangeStartWall.date) / interval) - 1);
    for (let guard = 0; guard < 1200; guard += 1, step += 1) {
      const date = addDays(baseWall.date, step * interval);
      if (!hasCount && date > wallEndLimit) break;
      if (emitDate(date, step) === 'stop') break;
    }
  } else if (recurrence.frequency === 'weekdays') {
    let date = hasCount ? addDays(baseWall.date, 1) : addDays(rangeStartWall.date, -2);
    if (date <= baseWall.date) date = addDays(baseWall.date, 1);
    let index = 1;
    for (let guard = 0; guard < 2400 && date <= wallEndLimit; guard += 1, date = addDays(date, 1)) {
      if (isoWeekday(date) > 5) continue;
      const result = emitDate(date, index);
      index += 1;
      if (result === 'stop') break;
    }
  } else if (
    recurrence.frequency === 'weekly'
    || recurrence.frequency === 'biweekly'
    || recurrence.frequency === 'custom'
  ) {
    const custom = recurrence.frequency === 'custom' ? customWeeklyPattern(recurrence) : null;
    const interval = custom?.interval ?? (recurrence.frequency === 'biweekly' ? 2 : Math.max(1, recurrence.interval));
    const weekdays = custom?.weekdays ?? normalizedWeekdays(recurrence.weekdays, isoWeekday(baseWall.date));
    const baseWeek = startOfIsoWeek(baseWall.date);
    const rangeWeek = startOfIsoWeek(rangeStartWall.date);
    let cycle = hasCount
      ? 0
      : Math.max(0, Math.floor(dayDifference(baseWeek, rangeWeek) / 7 / interval) - 1);
    let index = 1;
    for (let guard = 0; guard < 1200; guard += 1, cycle += 1) {
      const week = addDays(baseWeek, cycle * interval * 7);
      if (!hasCount && week > wallEndLimit) break;
      for (const weekday of weekdays) {
        const date = addDays(week, weekday - 1);
        if (date <= baseWall.date) continue;
        const result = emitDate(date, index);
        index += 1;
        if (result === 'stop') return occurrences;
      }
    }
  } else if (recurrence.frequency === 'monthly') {
    const interval = Math.max(1, recurrence.interval);
    let step = hasCount
      ? 1
      : Math.max(1, Math.floor(monthDifference(baseWall.date, rangeStartWall.date) / interval) - 1);
    let index = hasCount ? 1 : step;
    const guardLimit = hasCount ? Math.min(5000, (count ?? 0) * 4 + 24) : 1200;
    for (let guard = 0; guard < guardLimit; guard += 1, step += 1) {
      const date = addMonthsKeepingDay(baseWall.date, step * interval);
      if (!date) continue;
      if (!hasCount && date > wallEndLimit) break;
      const result = emitDate(date, index);
      index += 1;
      if (result === 'stop') break;
    }
  } else if (recurrence.frequency === 'yearly') {
    const interval = Math.max(1, recurrence.interval);
    const baseYear = parseDateOnly(baseWall.date)?.year ?? 0;
    const rangeYear = parseDateOnly(rangeStartWall.date)?.year ?? baseYear;
    let step = hasCount ? 1 : Math.max(1, Math.floor((rangeYear - baseYear) / interval) - 1);
    let index = hasCount ? 1 : step;
    const guardLimit = hasCount ? Math.min(6000, (count ?? 0) * 5 + 24) : 1200;
    for (let guard = 0; guard < guardLimit; guard += 1, step += 1) {
      const date = addYearsKeepingDate(baseWall.date, step * interval);
      if (!date) continue;
      if (!hasCount && date > wallEndLimit) break;
      const result = emitDate(date, index);
      index += 1;
      if (result === 'stop') break;
    }
  }

  return occurrences;
}

/** Expands canonical recurrence metadata only inside the requested, finite window. */
export function expandCalendarEventOccurrences(
  events: CalendarEvent[],
  rangeStart: Date,
  rangeEnd: Date,
  options: ExpansionOptions = {}
) {
  const maxOccurrences = Math.min(
    Math.max(Math.floor(options.maxOccurrences ?? DEFAULT_MAX_OCCURRENCES), 1),
    5000
  );
  const perEventLimit = options.maxOccurrencesPerEvent === undefined
    ? Math.min(400, Math.max(64, Math.ceil(maxOccurrences / Math.max(events.length, 1)) * 2))
    : Math.min(400, Math.max(1, Math.floor(options.maxOccurrencesPerEvent)));
  const occurrences = events.flatMap((event) => expandSourceEvent(event, rangeStart, rangeEnd, perEventLimit));
  const unique = new Map(occurrences.map((occurrence) => [occurrence.occurrence_id, occurrence]));
  return [...unique.values()]
    .sort((left, right) => new Date(left.start_time).getTime() - new Date(right.start_time).getTime())
    .slice(0, maxOccurrences);
}
