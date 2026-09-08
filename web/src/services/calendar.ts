import type { CalendarEvent, CreateEventInput } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function createCalendarService(api: ApiClient) {
  return {
    async listUpcoming(roomId: string, userId: string, options?: { from?: string; limit?: number }) {
      const query = new URLSearchParams({
        roomId,
        userId,
        from: options?.from ?? new Date().toISOString(),
        limit: String(options?.limit ?? 40)
      });
      const result = await api.get<ApiEnvelope<CalendarEvent[]>>(`/calendar/events?${query}`);
      return result.data;
    },

    async create(input: CreateEventInput) {
      const result = await api.post<ApiEnvelope<CalendarEvent>>('/calendar', input);
      return result.data;
    },

    async remove(eventId: string, roomId: string) {
      await api.delete(`/calendar/events/${encodeURIComponent(eventId)}`, { room_id: roomId });
    }
  };
}

export type CalendarService = ReturnType<typeof createCalendarService>;
