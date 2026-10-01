import type { CalendarEvent, EventRecurrence } from "./calendarEvent";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES = 45;
const MAX_EXPANDED_OCCURRENCES = 5000;
const MAX_OCCURRENCES_PER_EVENT = 400;
const CUSTOM_WEEKLY_RULE = /^FREQ=WEEKLY;INTERVAL=([1-9]\d*);BYDAY=(MO|TU|WE|TH|FR|SA|SU)(?:,(MO|TU|WE|TH|FR|SA|SU))*$/;
const WEEKDAY_RULES: Readonly<Record<string, number>> = {
  MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7,
};

interface DateOnly {
  year: number;
  month: number;
  day: number;
}

interface OccupancyOccurrence extends CalendarEvent {
  source_start_time: string;
  source_end_time: string | null;
  occurrence_id: string;
}

interface NumericInterval {
  start: number;
  end: number;
}

export interface OpaqueBusyInterval {
  start: string;
  end: string;
}

function daysInMonth(year: number, month: number) {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function parseDateOnly(value?: string | null): DateOnly | null {
  const match = value?.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (!match) return null;
  const parsed = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return parsed.year >= 1000
    && parsed.month >= 1
    && parsed.month <= 12
    && parsed.day >= 1
    && parsed.day <= daysInMonth(parsed.year, parsed.month)
    ? parsed
    : null;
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
  return candidate.getUTCFullYear() === year && candidate.getUTCMonth() === month
    ? candidate.toISOString().slice(0, 10)
    : null;
}

function addYearsKeepingDate(value: string, years: number) {
  const parsed = parseDateOnly(value);
  if (!parsed) return null;
  const candidate = new Date(Date.UTC(parsed.year + years, parsed.month - 1, parsed.day));
  return candidate.getUTCMonth() === parsed.month - 1 && candidate.getUTCDate() === parsed.day
    ? candidate.toISOString().slice(0, 10)
    : null;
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

function customWeeklyPattern(recurrence: EventRecurrence) {
  if (!recurrence.rule || !CUSTOM_WEEKLY_RULE.test(recurrence.rule)) return null;
  const parts = recurrence.rule.split(";");
  const interval = Number(parts.find((part) => part.startsWith("INTERVAL="))?.slice(9));
  const ruleDays = parts.find((part) => part.startsWith("BYDAY="))?.slice(6).split(",") ?? [];
  const weekdays = ruleDays.map((day) => WEEKDAY_RULES[day]).filter(Boolean);
  const normalized = normalizedWeekdays(recurrence.weekdays, 1);
  if (
    !Number.isInteger(interval)
    || interval < 1
    || interval > 52
    || interval !== recurrence.interval
    || weekdays.length !== normalized.length
    || weekdays.some((day, index) => day !== normalized[index])
  ) return null;
  return { interval, weekdays };
}

function dateTimeInputValuesInTimeZone(value: string, timezone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone,
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((item) => item.type === type)?.value ?? "";
    const inputDate = `${part("year")}-${part("month")}-${part("day")}`;
    const inputTime = `${part("hour")}:${part("minute")}`;
    return parseDateOnly(inputDate) && /^\d{2}:\d{2}$/.test(inputTime)
      ? { date: inputDate, time: inputTime }
      : null;
  } catch {
    return null;
  }
}

function timeZoneOffset(value: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
    minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: timezone,
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value ?? 0);
  return Date.UTC(
    part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second")
  ) - value.getTime();
}

function dateTimeInTimeZone(dateValue: string, timeValue: string, timezone: string) {
  const date = parseDateOnly(dateValue);
  const timeMatch = timeValue.match(/^(\d{2}):(\d{2})$/);
  if (!date || !timeMatch) return null;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour > 23 || minute > 59) return null;
  try {
    const wallClock = Date.UTC(date.year, date.month - 1, date.day, hour, minute, 0);
    let instant = new Date(wallClock);
    instant = new Date(wallClock - timeZoneOffset(instant, timezone));
    instant = new Date(wallClock - timeZoneOffset(instant, timezone));
    const roundTrip = dateTimeInputValuesInTimeZone(instant.toISOString(), timezone);
    return roundTrip?.date === dateValue && roundTrip.time === timeValue ? instant : null;
  } catch {
    return null;
  }
}

function dateKeyInTimeZone(value: string, timezone: string) {
  return dateTimeInputValuesInTimeZone(value, timezone)?.date ?? "";
}

function occurrenceFrom(source: CalendarEvent, occurrenceStart: Date): OccupancyOccurrence {
  const sourceStart = new Date(source.start_time).getTime();
  const sourceEnd = source.end_time ? new Date(source.end_time).getTime() : Number.NaN;
  const duration = Number.isFinite(sourceStart) && Number.isFinite(sourceEnd) && sourceEnd > sourceStart
    ? sourceEnd - sourceStart
    : null;
  const startTime = occurrenceStart.toISOString();
  return {
    ...source,
    start_time: startTime,
    end_time: duration === null ? null : new Date(occurrenceStart.getTime() + duration).toISOString(),
    end_timezone: duration === null ? null : source.end_timezone ?? source.start_timezone,
    source_start_time: source.start_time,
    source_end_time: source.end_time,
    occurrence_id: `${source.id}@${startTime}`,
  };
}

function expandSourceEvent(source: CalendarEvent, rangeStart: Date, rangeEnd: Date, maximum: number) {
  const sourceStart = new Date(source.start_time);
  if (Number.isNaN(sourceStart.getTime()) || rangeEnd <= rangeStart) return [];
  const occurrences: OccupancyOccurrence[] = [];
  const append = (start: Date) => {
    if (occurrences.length >= maximum) return false;
    if (start >= rangeStart && start < rangeEnd) occurrences.push(occurrenceFrom(source, start));
    return start < rangeEnd;
  };
  append(sourceStart);
  const recurrence = source.recurrence;
  const custom = recurrence?.frequency === "custom" ? customWeeklyPattern(recurrence) : null;
  if (!recurrence || (recurrence.frequency === "custom" && !custom)) return occurrences;

  const baseWall = dateTimeInputValuesInTimeZone(source.start_time, source.start_timezone);
  const rangeStartWall = dateTimeInputValuesInTimeZone(rangeStart.toISOString(), source.start_timezone);
  const rangeEndWall = dateTimeInputValuesInTimeZone(rangeEnd.toISOString(), source.start_timezone);
  if (!baseWall || !rangeStartWall || !rangeEndWall) return occurrences;

  const until = recurrence.until ? new Date(recurrence.until).getTime() : Number.POSITIVE_INFINITY;
  const count = recurrence.count;
  const hasCount = count !== null;
  const wallEndLimit = addDays(rangeEndWall.date, 2);
  const emitDate = (date: string, index: number) => {
    if (count !== null && index >= count) return "stop" as const;
    const instant = dateTimeInTimeZone(date, baseWall.time, source.start_timezone);
    if (!instant || instant.getTime() <= sourceStart.getTime()) return "continue" as const;
    if (instant.getTime() > until) return "stop" as const;
    return append(instant) ? "continue" as const : "stop" as const;
  };

  if (recurrence.frequency === "daily") {
    const interval = Math.max(1, recurrence.interval);
    let step = hasCount ? 1 : Math.max(1, Math.floor(dayDifference(baseWall.date, rangeStartWall.date) / interval) - 1);
    for (let guard = 0; guard < 1200; guard += 1, step += 1) {
      const date = addDays(baseWall.date, step * interval);
      if (!hasCount && date > wallEndLimit) break;
      if (emitDate(date, step) === "stop") break;
    }
  } else if (recurrence.frequency === "weekdays") {
    let date = hasCount ? addDays(baseWall.date, 1) : addDays(rangeStartWall.date, -2);
    if (date <= baseWall.date) date = addDays(baseWall.date, 1);
    let index = 1;
    for (let guard = 0; guard < 2400 && date <= wallEndLimit; guard += 1, date = addDays(date, 1)) {
      if (isoWeekday(date) > 5) continue;
      const result = emitDate(date, index);
      index += 1;
      if (result === "stop") break;
    }
  } else if (["weekly", "biweekly", "custom"].includes(recurrence.frequency)) {
    const interval = custom?.interval ?? (recurrence.frequency === "biweekly" ? 2 : Math.max(1, recurrence.interval));
    const weekdays = custom?.weekdays ?? normalizedWeekdays(recurrence.weekdays, isoWeekday(baseWall.date));
    const baseWeek = startOfIsoWeek(baseWall.date);
    const rangeWeek = startOfIsoWeek(rangeStartWall.date);
    let cycle = hasCount ? 0 : Math.max(0, Math.floor(dayDifference(baseWeek, rangeWeek) / 7 / interval) - 1);
    let index = 1;
    for (let guard = 0; guard < 1200; guard += 1, cycle += 1) {
      const week = addDays(baseWeek, cycle * interval * 7);
      if (!hasCount && week > wallEndLimit) break;
      for (const weekday of weekdays) {
        const date = addDays(week, weekday - 1);
        if (date <= baseWall.date) continue;
        const result = emitDate(date, index);
        index += 1;
        if (result === "stop") return occurrences;
      }
    }
  } else if (recurrence.frequency === "monthly") {
    const interval = Math.max(1, recurrence.interval);
    let step = hasCount ? 1 : Math.max(1, Math.floor(monthDifference(baseWall.date, rangeStartWall.date) / interval) - 1);
    let index = hasCount ? 1 : step;
    const guardLimit = hasCount ? Math.min(5000, (count ?? 0) * 4 + 24) : 1200;
    for (let guard = 0; guard < guardLimit; guard += 1, step += 1) {
      const date = addMonthsKeepingDay(baseWall.date, step * interval);
      if (!date) continue;
      if (!hasCount && date > wallEndLimit) break;
      const result = emitDate(date, index);
      index += 1;
      if (result === "stop") break;
    }
  } else if (recurrence.frequency === "yearly") {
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
      if (result === "stop") break;
    }
  }
  return occurrences;
}

function allDayInterval(event: OccupancyOccurrence) {
  const startDate = dateKeyInTimeZone(event.start_time, event.start_timezone);
  const sourceStartDate = dateKeyInTimeZone(event.source_start_time, event.start_timezone);
  const sourceEndDate = event.source_end_time
    ? dateKeyInTimeZone(event.source_end_time, event.start_timezone)
    : "";
  if (!startDate || !sourceStartDate) return null;
  const explicitDayCount = Math.floor((dateKeyToEpoch(sourceEndDate) - dateKeyToEpoch(sourceStartDate)) / DAY_MS);
  const dayCount = Number.isFinite(explicitDayCount) && explicitDayCount > 0 ? explicitDayCount : 1;
  const start = dateTimeInTimeZone(startDate, "00:00", event.start_timezone);
  const end = dateTimeInTimeZone(addDays(startDate, dayCount), "00:00", event.start_timezone);
  return start && end && end > start ? { start: start.getTime(), end: end.getTime() } : null;
}

function eventInterval(event: OccupancyOccurrence) {
  if (event.all_day) return allDayInterval(event);
  const start = new Date(event.start_time).getTime();
  if (!Number.isFinite(start)) return null;
  const explicitEnd = event.end_time ? new Date(event.end_time).getTime() : Number.NaN;
  return {
    start,
    end: Number.isFinite(explicitEnd) && explicitEnd > start
      ? explicitEnd
      : start + DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES * MINUTE_MS,
  };
}

function sourceDuration(event: CalendarEvent) {
  const occurrence = occurrenceFrom(event, new Date(event.start_time));
  const interval = eventInterval(occurrence);
  return interval ? interval.end - interval.start : DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES * MINUTE_MS;
}

/** Produces only merged occupied instants; no event or owner metadata crosses the API boundary. */
export function deriveOpaqueBusyIntervals(
  events: readonly CalendarEvent[],
  rangeStart: Date,
  rangeEnd: Date
): OpaqueBusyInterval[] {
  const blocking = events.filter((event) => event.status !== "cancelled");
  const longestDuration = blocking.reduce(
    (maximum, event) => Math.max(maximum, sourceDuration(event)),
    DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES * MINUTE_MS
  );
  const expansionStart = new Date(rangeStart.getTime() - longestDuration);
  const expansionDays = Math.max(1, Math.ceil((rangeEnd.getTime() - expansionStart.getTime()) / DAY_MS));
  const maximumPerEvent = Math.min(MAX_OCCURRENCES_PER_EVENT, Math.max(8, expansionDays + 4));
  const maximum = Math.min(
    MAX_EXPANDED_OCCURRENCES,
    Math.max(blocking.length, blocking.length * maximumPerEvent)
  );
  const unique = new Map<string, OccupancyOccurrence>();
  for (const event of blocking) {
    for (const occurrence of expandSourceEvent(event, expansionStart, rangeEnd, maximumPerEvent)) {
      if (unique.size >= maximum) break;
      unique.set(occurrence.occurrence_id, occurrence);
    }
  }

  const intervals: NumericInterval[] = [];
  for (const occurrence of unique.values()) {
    const interval = eventInterval(occurrence);
    if (!interval) continue;
    const start = Math.max(interval.start, rangeStart.getTime());
    const end = Math.min(interval.end, rangeEnd.getTime());
    if (end > start) intervals.push({ start, end });
  }
  intervals.sort((left, right) => left.start - right.start || left.end - right.end);
  const merged: NumericInterval[] = [];
  for (const interval of intervals) {
    const previous = merged[merged.length - 1];
    if (!previous || interval.start > previous.end) merged.push({ ...interval });
    else previous.end = Math.max(previous.end, interval.end);
  }
  return merged.map((interval) => ({
    start: new Date(interval.start).toISOString(),
    end: new Date(interval.end).toISOString(),
  }));
}
