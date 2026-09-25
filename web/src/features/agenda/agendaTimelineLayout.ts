import { dateTimeInputValuesInTimeZone } from '../../utils/date';
import { DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES } from '../../utils/calendarEvent';
import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';

const MIN_EVENT_MINUTES = 45;

export interface PositionedTimelineEvent {
  event: CalendarEventOccurrence;
  startMinute: number;
  endMinute: number;
  column: number;
  columnCount: number;
  timeLabel: string;
  isCompact: boolean;
}

type PendingTimelineEvent = Omit<PositionedTimelineEvent, 'column' | 'columnCount'>;

function minutesFromTime(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function timelineEvent(event: CalendarEventOccurrence): PendingTimelineEvent | null {
  const startWall = dateTimeInputValuesInTimeZone(event.start_time, event.start_timezone);
  if (!startWall) return null;
  const startMinute = minutesFromTime(startWall.time);
  const startInstant = new Date(event.start_time).getTime();
  const endInstant = event.end_time ? new Date(event.end_time).getTime() : Number.NaN;
  const duration = Number.isFinite(endInstant) && endInstant > startInstant
    ? Math.max(1, Math.round((endInstant - startInstant) / 60_000))
    : DEFAULT_EVENT_WITHOUT_END_DURATION_MINUTES;
  const visualDuration = Math.max(duration, MIN_EVENT_MINUTES);
  const endMinute = Math.min(24 * 60, startMinute + visualDuration);
  const endWall = event.end_time
    ? dateTimeInputValuesInTimeZone(event.end_time, event.end_timezone || event.start_timezone)
    : null;

  return {
    event,
    startMinute,
    endMinute: Math.max(startMinute + 1, endMinute),
    timeLabel: endWall ? `${startWall.time}–${endWall.time}` : startWall.time,
    isCompact: duration < MIN_EVENT_MINUTES
  };
}

function layoutCluster(cluster: PendingTimelineEvent[]) {
  const columnEnds: number[] = [];
  const assignments = cluster.map((item) => {
    let column = columnEnds.findIndex((endMinute) => endMinute <= item.startMinute);
    if (column === -1) column = columnEnds.length;
    columnEnds[column] = item.endMinute;
    return { item, column };
  });
  const columnCount = Math.max(columnEnds.length, 1);
  return assignments.map(({ item, column }): PositionedTimelineEvent => ({
    ...item,
    column,
    columnCount
  }));
}

/** Assigns deterministic columns to overlapping timed events. */
export function layoutTimelineEvents(events: CalendarEventOccurrence[]) {
  const ordered = events
    .filter((event) => !event.all_day)
    .map(timelineEvent)
    .filter((event): event is PendingTimelineEvent => event !== null)
    .sort((left, right) => (
      left.startMinute - right.startMinute
      || left.endMinute - right.endMinute
      || left.event.occurrence_id.localeCompare(right.event.occurrence_id)
    ));

  const positioned: PositionedTimelineEvent[] = [];
  let cluster: PendingTimelineEvent[] = [];
  let clusterEnd = -1;

  const flush = () => {
    if (cluster.length) positioned.push(...layoutCluster(cluster));
    cluster = [];
    clusterEnd = -1;
  };

  for (const event of ordered) {
    if (cluster.length && event.startMinute >= clusterEnd) flush();
    cluster.push(event);
    clusterEnd = Math.max(clusterEnd, event.endMinute);
  }
  flush();

  return positioned;
}
