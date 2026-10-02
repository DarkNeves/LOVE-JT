import type { CalendarEvent } from '../../types/domain';
import { DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES } from '../../utils/calendarEvent';
import { dateKeyInTimeZone, dateTimeInTimeZone } from '../../utils/date';
import {
  expandCalendarEventOccurrences,
  type CalendarEventOccurrence
} from '../../utils/eventRecurrence';

const DAY_MS = 86_400_000;
const MAX_OVERLAP_LOOKBACK_DAYS = 31;

export interface AgendaOccurrenceGroups {
  today: CalendarEventOccurrence[];
  tomorrow: CalendarEventOccurrence[];
  week: CalendarEventOccurrence[];
  next: CalendarEventOccurrence[];
}

export interface BoundedAgendaOccurrenceDataset {
  /** Current logical week plus an overlap guard for events crossing its start. */
  periodOccurrences: CalendarEventOccurrence[];
  /** Current period plus the next bounded candidate from later recurring series. */
  candidateOccurrences: CalendarEventOccurrence[];
}

function epochDay(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

function dayDifference(start: string, end: string) {
  return epochDay(end) - epochDay(start);
}

function dateKeyFromEpoch(value: number) {
  return new Date(value).toISOString().slice(0, 10);
}

function addDateKeyDays(value: string, amount: number) {
  return dateKeyFromEpoch((epochDay(value) + amount) * DAY_MS);
}

function isoWeekday(value: string) {
  const weekday = new Date(epochDay(value) * DAY_MS).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function occurrenceEndTime(event: CalendarEventOccurrence) {
  const start = new Date(event.start_time).getTime();
  if (!Number.isFinite(start)) return Number.NaN;
  const explicitEnd = event.end_time ? new Date(event.end_time).getTime() : Number.NaN;
  if (Number.isFinite(explicitEnd) && explicitEnd > start) return explicitEnd;
  const fallbackDuration = event.all_day
    ? DAY_MS
    : DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES * 60_000;
  return start + fallbackDuration;
}

function isStillRelevantToday(event: CalendarEventOccurrence, now: Date) {
  const start = new Date(event.start_time).getTime();
  const end = occurrenceEndTime(event);
  if (start >= now.getTime() || (Number.isFinite(end) && end >= now.getTime())) return true;
  if (!event.all_day) return false;
  return dateKeyInTimeZone(event.start_time, event.start_timezone)
    === dateKeyInTimeZone(now.toISOString(), event.start_timezone);
}

function isOngoingAgendaOccurrence(event: CalendarEventOccurrence, now: Date) {
  const start = new Date(event.start_time).getTime();
  const end = occurrenceEndTime(event);
  return start <= now.getTime() && Number.isFinite(end) && end >= now.getTime();
}

export function isUpcomingAgendaOccurrence(event: CalendarEventOccurrence, now: Date) {
  if (isOngoingAgendaOccurrence(event, now)) return true;
  const eventDate = dateKeyInTimeZone(event.start_time, event.start_timezone);
  const today = dateKeyInTimeZone(now.toISOString(), event.start_timezone);
  const difference = dayDifference(today, eventDate);
  return difference > 0 || (difference === 0 && isStillRelevantToday(event, now));
}

export function isAgendaOccurrenceToday(event: CalendarEventOccurrence, now: Date) {
  if (isOngoingAgendaOccurrence(event, now)) return true;
  return dateKeyInTimeZone(event.start_time, event.start_timezone)
    === dateKeyInTimeZone(now.toISOString(), event.start_timezone);
}

function overlapLookbackDays(events: readonly CalendarEvent[]) {
  const fallbackDuration = DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES * 60_000;
  const longestDuration = events.reduce((maximum, event) => {
    const start = new Date(event.start_time).getTime();
    const explicitEnd = event.end_time ? new Date(event.end_time).getTime() : Number.NaN;
    const duration = Number.isFinite(start) && Number.isFinite(explicitEnd) && explicitEnd > start
      ? explicitEnd - start
      : event.all_day ? DAY_MS : fallbackDuration;
    return Math.max(maximum, duration);
  }, DAY_MS);
  return Math.min(
    MAX_OVERLAP_LOOKBACK_DAYS,
    Math.max(1, Math.ceil(longestDuration / DAY_MS))
  );
}

/**
 * Expands the active week once, retaining an overlap guard for availability,
 * then derives at most one later occurrence from each recurring source.
 */
export function deriveBoundedAgendaOccurrenceDataset(
  events: CalendarEvent[],
  now: Date,
  rangeEnd: Date
): BoundedAgendaOccurrenceDataset {
  const eventsByTimeZone = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const timeZone = event.start_timezone || 'UTC';
    const timeZoneEvents = eventsByTimeZone.get(timeZone) ?? [];
    timeZoneEvents.push(event);
    eventsByTimeZone.set(timeZone, timeZoneEvents);
  }

  const period = new Map<string, CalendarEventOccurrence>();
  const candidates = new Map<string, CalendarEventOccurrence>();
  for (const [timeZone, timeZoneEvents] of eventsByTimeZone) {
    const today = dateKeyInTimeZone(now.toISOString(), timeZone);
    const weekStartDate = addDateKeyDays(today, 1 - isoWeekday(today));
    const guardedWeekStartDate = addDateKeyDays(
      weekStartDate,
      -overlapLookbackDays(timeZoneEvents)
    );
    const nextWeekDate = addDateKeyDays(weekStartDate, 7);
    const guardedWeekStart = dateTimeInTimeZone(guardedWeekStartDate, '00:00', timeZone);
    const nextWeek = dateTimeInTimeZone(nextWeekDate, '00:00', timeZone);
    if (!guardedWeekStart || !nextWeek) continue;

    const periodWindow = expandCalendarEventOccurrences(
      timeZoneEvents,
      guardedWeekStart,
      nextWeek,
      { maxOccurrences: 2000 }
    );
    const recurringSources = timeZoneEvents.filter((event) => event.recurrence !== null);
    const hasLaterWindow = nextWeek.getTime() < rangeEnd.getTime();
    const nextRecurring = hasLaterWindow && recurringSources.length > 0
      ? expandCalendarEventOccurrences(
          recurringSources,
          nextWeek,
          rangeEnd,
          {
            maxOccurrences: Math.max(recurringSources.length, 1),
            maxOccurrencesPerEvent: 1
          }
        )
      : [];
    const nonRecurringSources = timeZoneEvents.filter((event) => event.recurrence === null);
    const laterNonRecurring = hasLaterWindow && nonRecurringSources.length > 0
      ? expandCalendarEventOccurrences(
          nonRecurringSources,
          nextWeek,
          rangeEnd,
          { maxOccurrences: Math.max(nonRecurringSources.length, 1), maxOccurrencesPerEvent: 1 }
        )
      : [];

    for (const occurrence of periodWindow) {
      period.set(occurrence.occurrence_id, occurrence);
      candidates.set(occurrence.occurrence_id, occurrence);
    }
    for (const occurrence of [...nextRecurring, ...laterNonRecurring]) {
      candidates.set(occurrence.occurrence_id, occurrence);
    }
  }

  const chronological = (left: CalendarEventOccurrence, right: CalendarEventOccurrence) => (
    new Date(left.start_time).getTime() - new Date(right.start_time).getTime()
    || left.occurrence_id.localeCompare(right.occurrence_id)
  );
  return {
    periodOccurrences: [...period.values()].sort(chronological),
    candidateOccurrences: [...candidates.values()].sort(chronological)
  };
}

/**
 * Builds the List dataset without expanding recurring sources across the full
 * loaded window: every relevant occurrence in the current week, then one later
 * occurrence per recurring source. Non-recurring future events remain intact.
 */
export function deriveBoundedAgendaListOccurrences(
  events: CalendarEvent[],
  now: Date,
  rangeEnd: Date
) {
  return deriveBoundedAgendaOccurrenceDataset(events, now, rangeEnd)
    .candidateOccurrences
    .filter((occurrence) => isUpcomingAgendaOccurrence(occurrence, now));
}

/** Groups the already-filtered, chronologically ordered upcoming dataset. */
export function groupUpcomingAgendaOccurrences(
  events: CalendarEventOccurrence[],
  now: Date
): AgendaOccurrenceGroups {
  const grouped: AgendaOccurrenceGroups = { today: [], tomorrow: [], week: [], next: [] };
  const nextRecurringSeries = new Set<string>();

  for (const event of events) {
    const eventDate = dateKeyInTimeZone(event.start_time, event.start_timezone);
    const today = dateKeyInTimeZone(now.toISOString(), event.start_timezone);
    const difference = isOngoingAgendaOccurrence(event, now) ? 0 : dayDifference(today, eventDate);
    const todayIsoWeekday = new Date(epochDay(today) * DAY_MS).getUTCDay() || 7;
    const daysLeftInWeek = 7 - todayIsoWeekday;

    if (difference === 0) grouped.today.push(event);
    else if (difference === 1) grouped.tomorrow.push(event);
    else if (difference <= daysLeftInWeek) grouped.week.push(event);
    else {
      if (event.recurrence) {
        const seriesId = String(event.source_event_id || event.id);
        if (nextRecurringSeries.has(seriesId)) continue;
        nextRecurringSeries.add(seriesId);
      }
      grouped.next.push(event);
    }
  }

  return grouped;
}
