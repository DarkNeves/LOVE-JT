import type { CalendarEvent } from '../types/domain';
import { DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES } from './calendarEvent';
import {
  dateKeyInTimeZone,
  dateTimeInTimeZone,
  dateTimeInputValuesInTimeZone,
  parseDateOnly
} from './date';
import {
  expandCalendarEventOccurrences,
  type CalendarEventOccurrence
} from './eventRecurrence';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_EXPANDED_OCCURRENCES = 5000;
const MAX_OCCURRENCES_PER_EVENT = 400;

/** Keeps accidental callers from deriving open-ended availability periods. */
export const MAX_COUPLE_AVAILABILITY_RANGE_DAYS = 62;

export interface CoupleAvailabilityConfig {
  usefulDayStart: string;
  usefulDayEnd: string;
  minimumUsefulDurationMinutes: number;
}

export const DEFAULT_COUPLE_AVAILABILITY_CONFIG: Readonly<CoupleAvailabilityConfig> = Object.freeze({
  usefulDayStart: '08:00',
  usefulDayEnd: '23:00',
  minimumUsefulDurationMinutes: 30
});

export interface CoupleAvailabilityRange {
  start: string;
  end: string;
  timezone: string;
}

export interface OpaqueAvailabilityBusyInterval {
  start: string;
  end: string;
}

export type CoupleAvailabilityDataset =
  | { kind: 'source-events'; events: readonly CalendarEvent[] }
  | { kind: 'occurrences'; occurrences: readonly CalendarEventOccurrence[] }
  | { kind: 'opaque-busy-intervals'; intervals: readonly OpaqueAvailabilityBusyInterval[] };

export interface CoupleAvailabilityRequest {
  dataset: CoupleAvailabilityDataset;
  memberUserIds: readonly string[];
  range: CoupleAvailabilityRange;
  /** Required instead of reading the clock internally, keeping the engine deterministic. */
  referenceTime: string;
  config?: Partial<CoupleAvailabilityConfig>;
}

export interface SharedFreeWindow {
  start: string;
  end: string;
  durationMinutes: number;
  localDate: string;
}

export interface CurrentSharedFreeWindow extends SharedFreeWindow {
  remainingDurationMinutes: number;
}

export interface AvailabilityBusyIntervalSeed {
  start: string;
  end: string;
  blockedUserIds?: readonly string[];
  sourceEventIds?: readonly string[];
  occurrenceIds?: readonly string[];
}

export interface AvailabilityBusyInterval {
  start: string;
  end: string;
  durationMinutes: number;
  blockedUserIds: readonly string[];
  sourceEventIds: readonly string[];
  occurrenceIds: readonly string[];
}

export interface MemberBusyTimeline {
  userId: string;
  intervals: readonly AvailabilityBusyInterval[];
}

export type CoupleAvailabilityState =
  | 'free-now'
  | 'available-later'
  | 'fully-occupied'
  | 'only-short-windows'
  | 'outside-useful-hours'
  | 'no-upcoming-window'
  | 'invalid-input';

export interface CoupleAvailabilityCalculationRange extends CoupleAvailabilityRange {
  referenceTime: string;
  usefulDayStart: string;
  usefulDayEnd: string;
  minimumUsefulDurationMinutes: number;
  eventWithoutEndDurationMinutes: number;
}

export interface CoupleAvailabilityResult {
  state: CoupleAvailabilityState;
  isFreeNow: boolean;
  isWithinUsefulHoursNow: boolean;
  isUsefulFreeNow: boolean;
  currentFreeWindow: CurrentSharedFreeWindow | null;
  nextFreeWindow: SharedFreeWindow | null;
  rawWindows: readonly SharedFreeWindow[];
  usefulWindows: readonly SharedFreeWindow[];
  busyByMember: readonly MemberBusyTimeline[];
  combinedBusy: readonly AvailabilityBusyInterval[];
  calculationRange: CoupleAvailabilityCalculationRange;
}

interface NumericBusyInterval {
  start: number;
  end: number;
  blockedUserIds: Set<string>;
  sourceEventIds: Set<string>;
  occurrenceIds: Set<string>;
}

interface NumericRange {
  start: number;
  end: number;
}

interface UsefulDayRange extends NumericRange {
  localDate: string;
}

type NumericFreeWindow = UsefulDayRange;

function uniqueSorted(values: Iterable<string>) {
  return [...new Set([...values].filter(Boolean))].sort((left, right) => (
    left < right ? -1 : left > right ? 1 : 0
  ));
}

function addMetadata(target: NumericBusyInterval, source: NumericBusyInterval) {
  for (const value of source.blockedUserIds) target.blockedUserIds.add(value);
  for (const value of source.sourceEventIds) target.sourceEventIds.add(value);
  for (const value of source.occurrenceIds) target.occurrenceIds.add(value);
}

function normalizeNumericBusyIntervals(intervals: readonly NumericBusyInterval[]) {
  const ordered = intervals
    .filter((interval) => (
      Number.isFinite(interval.start)
      && Number.isFinite(interval.end)
      && interval.end > interval.start
    ))
    .map((interval): NumericBusyInterval => ({
      start: interval.start,
      end: interval.end,
      blockedUserIds: new Set(interval.blockedUserIds),
      sourceEventIds: new Set(interval.sourceEventIds),
      occurrenceIds: new Set(interval.occurrenceIds)
    }))
    .sort((left, right) => left.start - right.start || left.end - right.end);

  const normalized: NumericBusyInterval[] = [];
  for (const interval of ordered) {
    const previous = normalized.at(-1);
    if (!previous || interval.start > previous.end) {
      normalized.push(interval);
      continue;
    }

    previous.end = Math.max(previous.end, interval.end);
    addMetadata(previous, interval);
  }
  return normalized;
}

function toPublicBusyInterval(interval: NumericBusyInterval): AvailabilityBusyInterval {
  return {
    start: new Date(interval.start).toISOString(),
    end: new Date(interval.end).toISOString(),
    durationMinutes: Math.floor((interval.end - interval.start) / MINUTE_MS),
    blockedUserIds: uniqueSorted(interval.blockedUserIds),
    sourceEventIds: uniqueSorted(interval.sourceEventIds),
    occurrenceIds: uniqueSorted(interval.occurrenceIds)
  };
}

/** Sorts and merges overlapping or directly touching occupied intervals. */
export function normalizeAvailabilityBusyIntervals(
  intervals: readonly AvailabilityBusyIntervalSeed[]
): AvailabilityBusyInterval[] {
  const numeric = intervals.map((interval): NumericBusyInterval => ({
    start: new Date(interval.start).getTime(),
    end: new Date(interval.end).getTime(),
    blockedUserIds: new Set(interval.blockedUserIds ?? []),
    sourceEventIds: new Set(interval.sourceEventIds ?? []),
    occurrenceIds: new Set(interval.occurrenceIds ?? [])
  }));
  return normalizeNumericBusyIntervals(numeric).map(toPublicBusyInterval);
}

/** Cancelled events remain visible in Agenda history but do not reserve availability. */
export function eventBlocksCoupleAvailability(event: CalendarEvent) {
  return event.status !== 'cancelled';
}

function validTimezone(timezone: string) {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

function minutesFromTime(value: string) {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? hour * 60 + minute : null;
}

function resolveConfig(overrides?: Partial<CoupleAvailabilityConfig>): CoupleAvailabilityConfig {
  return {
    usefulDayStart: overrides?.usefulDayStart ?? DEFAULT_COUPLE_AVAILABILITY_CONFIG.usefulDayStart,
    usefulDayEnd: overrides?.usefulDayEnd ?? DEFAULT_COUPLE_AVAILABILITY_CONFIG.usefulDayEnd,
    minimumUsefulDurationMinutes: overrides?.minimumUsefulDurationMinutes
      ?? DEFAULT_COUPLE_AVAILABILITY_CONFIG.minimumUsefulDurationMinutes
  };
}

function validConfig(config: CoupleAvailabilityConfig) {
  const start = minutesFromTime(config.usefulDayStart);
  const end = minutesFromTime(config.usefulDayEnd);
  return start !== null
    && end !== null
    && end > start
    && Number.isInteger(config.minimumUsefulDurationMinutes)
    && config.minimumUsefulDurationMinutes > 0;
}

function epochDay(dateKey: string) {
  const parsed = parseDateOnly(dateKey);
  return parsed ? Math.floor(Date.UTC(parsed.year, parsed.month - 1, parsed.day) / DAY_MS) : Number.NaN;
}

function dateKeyFromEpochDay(value: number) {
  return new Date(value * DAY_MS).toISOString().slice(0, 10);
}

function addDateKeyDays(dateKey: string, days: number) {
  const value = epochDay(dateKey);
  return Number.isFinite(value) ? dateKeyFromEpochDay(value + days) : '';
}

/** Creates a canonical full-day range without relying on the device timezone. */
export function createLocalDayAvailabilityRange(
  localDate: string,
  timezone: string
): CoupleAvailabilityRange | null {
  if (!parseDateOnly(localDate) || !validTimezone(timezone)) return null;
  const nextDate = addDateKeyDays(localDate, 1);
  const start = dateTimeInTimeZone(localDate, '00:00', timezone);
  const end = dateTimeInTimeZone(nextDate, '00:00', timezone);
  if (!start || !end || end <= start) return null;
  return { start: start.toISOString(), end: end.toISOString(), timezone };
}

function buildUsefulDayRanges(
  rangeStart: number,
  rangeEnd: number,
  timezone: string,
  config: CoupleAvailabilityConfig
) {
  const startWall = dateTimeInputValuesInTimeZone(new Date(rangeStart).toISOString(), timezone);
  const endWall = dateTimeInputValuesInTimeZone(new Date(rangeEnd).toISOString(), timezone);
  if (!startWall || !endWall) return null;

  const firstDay = epochDay(startWall.date);
  const lastDay = epochDay(endWall.date);
  if (
    !Number.isFinite(firstDay)
    || !Number.isFinite(lastDay)
    || lastDay - firstDay > MAX_COUPLE_AVAILABILITY_RANGE_DAYS
  ) {
    return null;
  }

  const ranges: UsefulDayRange[] = [];
  for (let day = firstDay; day <= lastDay; day += 1) {
    const localDate = dateKeyFromEpochDay(day);
    const configuredStart = dateTimeInTimeZone(localDate, config.usefulDayStart, timezone);
    const configuredEnd = dateTimeInTimeZone(localDate, config.usefulDayEnd, timezone);
    if (!configuredStart || !configuredEnd || configuredEnd <= configuredStart) return null;
    const start = Math.max(rangeStart, configuredStart.getTime());
    const end = Math.min(rangeEnd, configuredEnd.getTime());
    if (end > start) ranges.push({ start, end, localDate });
  }
  return ranges;
}

function allDayInterval(event: CalendarEvent) {
  const timezone = event.start_timezone;
  const startDate = dateKeyInTimeZone(event.start_time, timezone);
  if (!startDate) return null;
  const start = dateTimeInTimeZone(startDate, '00:00', timezone);
  if (!start) return null;

  const occurrence = event as Partial<CalendarEventOccurrence>;
  const sourceStartDate = dateKeyInTimeZone(
    occurrence.source_start_time ?? event.start_time,
    timezone
  );
  const sourceEndTime = occurrence.source_end_time ?? event.end_time;
  const sourceEndDate = sourceEndTime ? dateKeyInTimeZone(sourceEndTime, timezone) : '';
  const explicitDayCount = epochDay(sourceEndDate) - epochDay(sourceStartDate);
  const sourceDayCount = Number.isFinite(explicitDayCount) && explicitDayCount > 0
    ? explicitDayCount
    : 1;
  const endDate = addDateKeyDays(startDate, sourceDayCount);
  const end = dateTimeInTimeZone(endDate, '00:00', timezone);
  return end && end > start ? { start: start.getTime(), end: end.getTime() } : null;
}

function eventInterval(event: CalendarEvent) {
  if (event.all_day) return allDayInterval(event);
  const start = new Date(event.start_time).getTime();
  if (!Number.isFinite(start)) return null;
  const explicitEnd = event.end_time ? new Date(event.end_time).getTime() : Number.NaN;
  const end = Number.isFinite(explicitEnd) && explicitEnd > start
    ? explicitEnd
    : start + DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES * MINUTE_MS;
  return { start, end };
}

function blockingMembers(event: CalendarEvent, memberUserIds: readonly string[]) {
  if (!eventBlocksCoupleAvailability(event)) return [];
  if (event.scope === 'couple') return [...memberUserIds];
  return event.owner_user_id && memberUserIds.includes(event.owner_user_id)
    ? [event.owner_user_id]
    : [];
}

function expansionBounds(
  events: readonly CalendarEvent[],
  rangeStart: number,
  rangeEnd: number
) {
  const longestDuration = events.reduce((maximum, event) => {
    const interval = eventInterval(event);
    return interval ? Math.max(maximum, interval.end - interval.start) : maximum;
  }, DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES * MINUTE_MS);
  const start = new Date(rangeStart - longestDuration);
  const end = new Date(rangeEnd);
  return { start, end };
}

function occurrenceDataset(
  dataset: CoupleAvailabilityDataset,
  memberUserIds: readonly string[],
  rangeStart: number,
  rangeEnd: number
) {
  if (dataset.kind === 'opaque-busy-intervals') return [];
  if (dataset.kind === 'occurrences') return [...dataset.occurrences];
  const relevantEvents = dataset.events.filter(
    (event) => blockingMembers(event, memberUserIds).length > 0
  );
  if (!relevantEvents.length) return [];

  const bounds = expansionBounds(relevantEvents, rangeStart, rangeEnd);
  const expansionDays = Math.max(1, Math.ceil((bounds.end.getTime() - bounds.start.getTime()) / DAY_MS));
  const maxOccurrencesPerEvent = Math.min(
    MAX_OCCURRENCES_PER_EVENT,
    Math.max(8, expansionDays + 4)
  );
  const maxOccurrences = Math.min(
    MAX_EXPANDED_OCCURRENCES,
    Math.max(relevantEvents.length, relevantEvents.length * maxOccurrencesPerEvent)
  );
  return expandCalendarEventOccurrences(
    relevantEvents,
    bounds.start,
    bounds.end,
    { maxOccurrences, maxOccurrencesPerEvent }
  );
}

function opaqueBusyTimelines(
  intervals: readonly OpaqueAvailabilityBusyInterval[],
  memberUserIds: readonly string[],
  rangeStart: number,
  rangeEnd: number
) {
  const combined = normalizeNumericBusyIntervals(intervals.map((interval) => ({
    start: Math.max(new Date(interval.start).getTime(), rangeStart),
    end: Math.min(new Date(interval.end).getTime(), rangeEnd),
    blockedUserIds: new Set<string>(),
    sourceEventIds: new Set<string>(),
    occurrenceIds: new Set<string>()
  })));
  return {
    normalizedByMember: memberUserIds.map((userId) => ({ userId, intervals: [] })),
    combined
  };
}

function busyIntervalForOccurrence(
  event: CalendarEventOccurrence,
  blockedUserIds: readonly string[],
  rangeStart: number,
  rangeEnd: number
): NumericBusyInterval | null {
  const interval = eventInterval(event);
  if (!interval) return null;
  const start = Math.max(interval.start, rangeStart);
  const end = Math.min(interval.end, rangeEnd);
  if (end <= start) return null;
  const sourceId = event.source_event_id || event.id;
  return {
    start,
    end,
    blockedUserIds: new Set(blockedUserIds),
    sourceEventIds: new Set(sourceId ? [sourceId] : []),
    occurrenceIds: new Set(event.occurrence_id ? [event.occurrence_id] : [])
  };
}

function buildBusyTimelines(
  occurrences: readonly CalendarEventOccurrence[],
  memberUserIds: readonly string[],
  rangeStart: number,
  rangeEnd: number
) {
  const uniqueOccurrences = new Map<string, CalendarEventOccurrence>();
  for (const occurrence of occurrences) {
    const key = occurrence.occurrence_id || `${occurrence.id}@${occurrence.start_time}`;
    if (!uniqueOccurrences.has(key)) uniqueOccurrences.set(key, occurrence);
  }

  const byMember = new Map<string, NumericBusyInterval[]>(
    memberUserIds.map((userId): [string, NumericBusyInterval[]] => [userId, []])
  );
  for (const occurrence of uniqueOccurrences.values()) {
    const members = blockingMembers(occurrence, memberUserIds);
    if (!members.length) continue;
    const interval = busyIntervalForOccurrence(occurrence, members, rangeStart, rangeEnd);
    if (!interval) continue;
    for (const userId of members) byMember.get(userId)?.push(interval);
  }

  const normalizedByMember = memberUserIds.map((userId) => ({
    userId,
    intervals: normalizeNumericBusyIntervals(byMember.get(userId) ?? [])
  }));
  const combined = normalizeNumericBusyIntervals(
    normalizedByMember.flatMap(({ intervals }) => intervals)
  );
  return { normalizedByMember, combined };
}

function deriveFreeWindows(
  usefulDayRanges: readonly UsefulDayRange[],
  combinedBusy: readonly NumericBusyInterval[]
) {
  const windows: NumericFreeWindow[] = [];
  for (const dayRange of usefulDayRanges) {
    let cursor = dayRange.start;
    for (const busy of combinedBusy) {
      if (busy.end <= cursor) continue;
      if (busy.start >= dayRange.end) break;
      if (busy.start > cursor) {
        windows.push({
          start: cursor,
          end: Math.min(busy.start, dayRange.end),
          localDate: dayRange.localDate
        });
      }
      cursor = Math.max(cursor, Math.min(busy.end, dayRange.end));
      if (cursor >= dayRange.end) break;
    }
    if (cursor < dayRange.end) {
      windows.push({ start: cursor, end: dayRange.end, localDate: dayRange.localDate });
    }
  }
  return windows.filter((window) => window.end > window.start);
}

function toPublicFreeWindow(window: NumericFreeWindow): SharedFreeWindow {
  return {
    start: new Date(window.start).toISOString(),
    end: new Date(window.end).toISOString(),
    durationMinutes: Math.floor((window.end - window.start) / MINUTE_MS),
    localDate: window.localDate
  };
}

function calculationRange(
  request: CoupleAvailabilityRequest,
  config: CoupleAvailabilityConfig,
  canonical?: { start: number; end: number; reference: number }
): CoupleAvailabilityCalculationRange {
  return {
    start: canonical ? new Date(canonical.start).toISOString() : request.range.start,
    end: canonical ? new Date(canonical.end).toISOString() : request.range.end,
    timezone: request.range.timezone,
    referenceTime: canonical ? new Date(canonical.reference).toISOString() : request.referenceTime,
    usefulDayStart: config.usefulDayStart,
    usefulDayEnd: config.usefulDayEnd,
    minimumUsefulDurationMinutes: config.minimumUsefulDurationMinutes,
    eventWithoutEndDurationMinutes: DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES
  };
}

function emptyResult(
  request: CoupleAvailabilityRequest,
  config: CoupleAvailabilityConfig,
  memberUserIds: readonly string[]
): CoupleAvailabilityResult {
  return {
    state: 'invalid-input',
    isFreeNow: false,
    isWithinUsefulHoursNow: false,
    isUsefulFreeNow: false,
    currentFreeWindow: null,
    nextFreeWindow: null,
    rawWindows: [],
    usefulWindows: [],
    busyByMember: memberUserIds.map((userId) => ({ userId, intervals: [] })),
    combinedBusy: [],
    calculationRange: calculationRange(request, config)
  };
}

/**
 * Derives shared free time from the canonical Agenda dataset. It does not read
 * the current clock, fetch data, cache results or persist derived windows.
 */
export function calculateCoupleAvailability(
  request: CoupleAvailabilityRequest
): CoupleAvailabilityResult {
  const config = resolveConfig(request.config);
  const memberUserIds = uniqueSorted(request.memberUserIds.map((userId) => userId.trim()));
  const rangeStart = new Date(request.range.start).getTime();
  const rangeEnd = new Date(request.range.end).getTime();
  const reference = new Date(request.referenceTime).getTime();
  if (
    memberUserIds.length !== 2
    || !validConfig(config)
    || !validTimezone(request.range.timezone)
    || !Number.isFinite(rangeStart)
    || !Number.isFinite(rangeEnd)
    || !Number.isFinite(reference)
    || rangeEnd <= rangeStart
  ) {
    return emptyResult(request, config, memberUserIds);
  }

  const usefulDayRanges = buildUsefulDayRanges(
    rangeStart,
    rangeEnd,
    request.range.timezone,
    config
  );
  if (!usefulDayRanges) return emptyResult(request, config, memberUserIds);

  const { normalizedByMember, combined } = request.dataset.kind === 'opaque-busy-intervals'
    ? opaqueBusyTimelines(request.dataset.intervals, memberUserIds, rangeStart, rangeEnd)
    : buildBusyTimelines(
        occurrenceDataset(request.dataset, memberUserIds, rangeStart, rangeEnd),
        memberUserIds,
        rangeStart,
        rangeEnd
      );
  const rawNumericWindows = deriveFreeWindows(usefulDayRanges, combined);
  const minimumDuration = config.minimumUsefulDurationMinutes * MINUTE_MS;
  const usefulNumericWindows = rawNumericWindows.filter(
    (window) => window.end - window.start >= minimumDuration
  );

  const currentNumericWindow = rawNumericWindows.find(
    (window) => window.start <= reference && reference < window.end
  ) ?? null;
  const remainingCurrentDuration = currentNumericWindow
    ? currentNumericWindow.end - reference
    : 0;
  const isUsefulFreeNow = remainingCurrentDuration >= minimumDuration;
  const currentFreeWindow = currentNumericWindow
    ? {
        ...toPublicFreeWindow(currentNumericWindow),
        remainingDurationMinutes: Math.floor(remainingCurrentDuration / MINUTE_MS)
      }
    : null;

  const futureUsefulWindow = usefulNumericWindows.find((window) => window.start >= reference) ?? null;
  const nextFreeWindow = isUsefulFreeNow && currentNumericWindow
    ? toPublicFreeWindow(currentNumericWindow)
    : futureUsefulWindow
      ? toPublicFreeWindow(futureUsefulWindow)
      : null;
  const isWithinCalculationRange = reference >= rangeStart && reference < rangeEnd;
  const isWithinUsefulHoursNow = usefulDayRanges.some(
    (range) => range.start <= reference && reference < range.end
  );
  const isBusyNow = combined.some(
    (interval) => interval.start <= reference && reference < interval.end
  );
  const isFreeNow = isWithinCalculationRange && !isBusyNow;
  const hasRemainingRawWindow = rawNumericWindows.some((window) => window.end > reference);
  const hasRemainingUsefulRange = usefulDayRanges.some((range) => range.end > reference);

  let state: CoupleAvailabilityState;
  if (isUsefulFreeNow) state = 'free-now';
  else if (isWithinCalculationRange && !isWithinUsefulHoursNow) state = 'outside-useful-hours';
  else if (nextFreeWindow) state = 'available-later';
  else if (!hasRemainingUsefulRange) state = 'no-upcoming-window';
  else if (hasRemainingRawWindow) state = 'only-short-windows';
  else state = 'fully-occupied';

  return {
    state,
    isFreeNow,
    isWithinUsefulHoursNow,
    isUsefulFreeNow,
    currentFreeWindow,
    nextFreeWindow,
    rawWindows: rawNumericWindows.map(toPublicFreeWindow),
    usefulWindows: usefulNumericWindows.map(toPublicFreeWindow),
    busyByMember: normalizedByMember.map(({ userId, intervals }) => ({
      userId,
      intervals: intervals.map(toPublicBusyInterval)
    })),
    combinedBusy: combined.map(toPublicBusyInterval),
    calculationRange: calculationRange(
      request,
      config,
      { start: rangeStart, end: rangeEnd, reference }
    )
  };
}
