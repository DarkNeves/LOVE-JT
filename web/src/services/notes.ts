import type { CoupleNote } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function createNoteService(api: ApiClient) {
  return {
    async get(roomId: string) {
      const result = await api.get<ApiEnvelope<CoupleNote | null>>(
        `/notes/${encodeURIComponent(roomId)}`
      );
      return result.data;
    },

    async update(roomId: string, title: string, description?: string) {
      const result = await api.put<ApiEnvelope<CoupleNote>>(`/notes/${encodeURIComponent(roomId)}`, {
        title,
        description: description?.trim() || null
      });
      return result.data;
    }
  };
}

export type NoteService = ReturnType<typeof createNoteService>;
