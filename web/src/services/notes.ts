import type { CoupleNote } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function createNoteService(api: ApiClient) {
  return {
    async get(roomId: string, userId: string) {
      const query = new URLSearchParams({ userId });
      const result = await api.get<ApiEnvelope<CoupleNote | null>>(
        `/notes/${encodeURIComponent(roomId)}?${query}`
      );
      return result.data;
    },

    async update(roomId: string, authorUserId: string, title: string, description?: string) {
      const result = await api.put<ApiEnvelope<CoupleNote>>(`/notes/${encodeURIComponent(roomId)}`, {
        author_user_id: authorUserId,
        title,
        description: description?.trim() || null
      });
      return result.data;
    }
  };
}

export type NoteService = ReturnType<typeof createNoteService>;
