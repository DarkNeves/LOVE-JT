import type { CreateEventInput, UpdateEventInput } from '../types/domain';
import { normalizeCalendarEvent, normalizeCalendarEvents } from '../utils/calendarEvent';
import type { ApiClient, ApiEnvelope } from './http';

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
