import type { CalendarService } from '../../services/calendar';
import { loadSessionData } from '../../utils/sessionDataCache';

export const AGENDA_UPCOMING_WINDOW_DAYS = 366;
export const AGENDA_EVENT_QUERY_LIMIT = 300;

export interface AgendaDataWindow {
  start: Date;
  end: Date;
  key: string;
}

export function agendaEventCacheKey(roomId: string, userId: string, windowKey?: string) {
  return `agenda:${roomId}:${userId}${windowKey ? `:primary:${windowKey}` : ''}`;
}

export function createAgendaPrimaryDataWindow(referenceTime = new Date()): AgendaDataWindow {
  const start = new Date(referenceTime.getFullYear(), referenceTime.getMonth(), 1);
  start.setDate(start.getDate() - 2);
  const end = new Date(
    referenceTime.getFullYear(),
    referenceTime.getMonth(),
    referenceTime.getDate() + AGENDA_UPCOMING_WINDOW_DAYS + 3
  );
  return {
    start,
    end,
    key: `${start.toISOString().slice(0, 10)}:${end.toISOString().slice(0, 10)}`
  };
}

/** Shared Agenda/Home loader. Session cache also deduplicates an in-flight request. */
export function loadAgendaEventDataset(
  calendar: CalendarService,
  roomId: string,
  userId: string,
  window: AgendaDataWindow,
  force = false
) {
  return loadSessionData(
    agendaEventCacheKey(roomId, userId, window.key),
    () => calendar.listUpcoming(roomId, userId, {
      from: window.start.toISOString(),
      to: window.end.toISOString(),
      limit: AGENDA_EVENT_QUERY_LIMIT,
      includeRecurringSources: true
    }),
    force
  );
}
