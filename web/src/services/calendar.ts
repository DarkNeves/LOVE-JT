import type { CreateEventInput, UpdateEventInput } from '../types/domain';
import { normalizeCalendarEvent, normalizeCalendarEvents } from '../utils/calendarEvent';
import type { ApiClient, ApiEnvelope } from './http';

export interface SharedAvailabilityBusyInterval {
  start: string;
  end: string;
}

function normalizeSharedAvailabilityResponse(value: unknown) {
  const source = value && typeof value === 'object'
    ? value as { intervals?: unknown }
    : {};
  if (!Array.isArray(source.intervals) || source.intervals.length > 5000) {
    throw new Error('Invalid shared availability response');
  }
  return source.intervals.map((value): SharedAvailabilityBusyInterval => {
    const interval = value && typeof value === 'object'
      ? value as { start?: unknown; end?: unknown }
      : {};
    const start = typeof interval.start === 'string' ? interval.start : '';
    const end = typeof interval.end === 'string' ? interval.end : '';
    const startTime = new Date(start).getTime();
    const endTime = new Date(end).getTime();
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
      throw new Error('Invalid shared availability interval');
    }
    return { start: new Date(startTime).toISOString(), end: new Date(endTime).toISOString() };
  });
}

export function createCalendarService(api: ApiClient) {
  return {
    async listUpcoming(
      roomId: string,
      userId: string,
      options?: { from?: string; to?: string; limit?: number; includeRecurringSources?: boolean }
    ) {
      const query = new URLSearchParams({
        roomId,
        userId,
        from: options?.from ?? new Date().toISOString(),
        limit: String(options?.limit ?? 40)
      });
      if (options?.to) query.set('to', options.to);
      if (options?.includeRecurringSources) query.set('includeRecurringSources', 'true');
      const result = await api.get<ApiEnvelope<unknown>>(`/calendar/events?${query}`);
      return normalizeCalendarEvents(result.data);
    },

    async listSharedAvailability(
      roomId: string,
      range: { start: string; end: string; timezone: string }
    ) {
      const query = new URLSearchParams({ roomId, ...range });
      const result = await api.get<ApiEnvelope<unknown>>(`/calendar/availability?${query}`);
      return normalizeSharedAvailabilityResponse(result.data);
    },

    subscribeToAvailabilityInvalidation(
      roomId: string,
      onChanged: () => void,
      onUnavailable?: () => void
    ) {
      let stopped = false;
      let retryTimer = 0;
      let retryCount = 0;
      let controller: AbortController | null = null;
      const connect = async () => {
        controller = new AbortController();
        try {
          const query = new URLSearchParams({ roomId });
          await api.streamEvents(`/calendar/availability/stream?${query}`, {
            signal: controller.signal,
            onEvent: (eventName) => {
              retryCount = 0;
              if (eventName === 'agenda:availability-changed') onChanged();
            }
          });
        } catch {
          if (!stopped) onUnavailable?.();
        }
        if (!stopped) {
          const delay = Math.min(30_000, 3_000 * 2 ** Math.min(retryCount, 3));
          retryCount += 1;
          retryTimer = window.setTimeout(() => void connect(), delay);
        }
      };
      void connect();
      return () => {
        stopped = true;
        window.clearTimeout(retryTimer);
        controller?.abort();
      };
    },

    async create(input: CreateEventInput) {
      const result = await api.post<ApiEnvelope<unknown>>('/calendar', input);
      return normalizeCalendarEvent(result.data);
    },

    async update(eventId: string, input: UpdateEventInput) {
      const result = await api.patch<ApiEnvelope<unknown>>(
        `/calendar/events/${encodeURIComponent(eventId)}`,
        input
      );
      return normalizeCalendarEvent(result.data);
    },

    async remove(eventId: string, roomId: string) {
      await api.delete(`/calendar/events/${encodeURIComponent(eventId)}`, { room_id: roomId });
    }
  };
}

export type CalendarService = ReturnType<typeof createCalendarService>;
