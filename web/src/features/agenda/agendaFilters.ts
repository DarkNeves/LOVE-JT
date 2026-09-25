import type { CalendarEventOccurrence } from '../../utils/eventRecurrence';
import { isAgendaOccurrenceToday } from './agendaOccurrenceSelectors';
import type { AgendaFilterId } from './AgendaShell';
import { SPECIAL_DATE_CATEGORY_IDS } from './AgendaEventVisual';

export type AgendaOccurrenceBuckets = Record<AgendaFilterId, CalendarEventOccurrence[]>;

export interface AgendaUpcomingSummaryBuckets {
  default: AgendaOccurrenceBuckets;
  list: AgendaOccurrenceBuckets;
}

const SUPPORTED_FILTERS: AgendaFilterId[] = [
  'all', 'mine', 'couple', 'routines', 'special', 'completed'
];

function emptyAgendaOccurrenceBuckets(): AgendaOccurrenceBuckets {
  return {
    all: [],
    mine: [],
    couple: [],
    important: [],
    routines: [],
    special: [],
    goals: [],
    completed: []
  };
}

function matchesSupportedFilter(
  event: CalendarEventOccurrence,
  filter: AgendaFilterId,
  userId: string | null
) {
  if (filter === 'all') return true;
  if (filter === 'mine') return event.scope === 'personal' && event.owner_user_id === userId;
  if (filter === 'couple') return event.scope === 'couple';
  if (filter === 'routines') return event.category_id === 'routine';
  if (filter === 'special') return SPECIAL_DATE_CATEGORY_IDS.has(event.category_id);
  if (filter === 'completed') return event.status === 'completed';
  return false;
}

export function bucketAgendaOccurrences(
  events: CalendarEventOccurrence[],
  userId: string | null
): AgendaOccurrenceBuckets {
  const buckets = emptyAgendaOccurrenceBuckets();
  buckets.all = events;

  for (const event of events) {
    if (event.scope === 'personal' && event.owner_user_id === userId) buckets.mine.push(event);
    if (event.scope === 'couple') buckets.couple.push(event);
    if (event.category_id === 'routine') buckets.routines.push(event);
    if (SPECIAL_DATE_CATEGORY_IDS.has(event.category_id)) buckets.special.push(event);
    if (event.status === 'completed') buckets.completed.push(event);
  }

  return buckets;
}

export function bucketUpcomingSummaryOccurrences(
  events: CalendarEventOccurrence[],
  userId: string | null,
  now: Date
): AgendaUpcomingSummaryBuckets {
  const summaries: AgendaUpcomingSummaryBuckets = {
    default: emptyAgendaOccurrenceBuckets(),
    list: emptyAgendaOccurrenceBuckets()
  };
  const seenDefault = new Map<AgendaFilterId, Set<string>>();
  const seenList = new Map<AgendaFilterId, Set<string>>();
  const listOwnedOccurrenceIds = new Set<string>();

  for (const filter of SUPPORTED_FILTERS) {
    seenDefault.set(filter, new Set());
    seenList.set(filter, new Set());
  }

  for (const event of events) {
    const recurringSeriesId = event.recurrence
      ? String(event.source_event_id || event.id)
      : null;
    const belongsToToday = isAgendaOccurrenceToday(event, now);
    if (belongsToToday) listOwnedOccurrenceIds.add(event.occurrence_id);

    for (const filter of SUPPORTED_FILTERS) {
      if (!matchesSupportedFilter(event, filter, userId)) continue;

      const defaultSeries = seenDefault.get(filter)!;
      if (!recurringSeriesId || !defaultSeries.has(recurringSeriesId)) {
        summaries.default[filter].push(event);
        if (recurringSeriesId) defaultSeries.add(recurringSeriesId);
      }

      // The List owns this exact today occurrence. Skipping before marking the
      // series lets its next future occurrence remain eligible for the summary.
      if (listOwnedOccurrenceIds.has(event.occurrence_id)) continue;
      const listSeries = seenList.get(filter)!;
      if (!recurringSeriesId || !listSeries.has(recurringSeriesId)) {
        summaries.list[filter].push(event);
        if (recurringSeriesId) listSeries.add(recurringSeriesId);
      }
    }
  }

  return summaries;
}
