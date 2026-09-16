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

    async update(
      roomId: string,
      title: string,
      description: string | undefined,
      cardBackgroundColor: string | null,
      cardTextColor: 'white' | 'black' | null
    ) {
      const result = await api.put<ApiEnvelope<CoupleNote>>(`/notes/${encodeURIComponent(roomId)}`, {
        title,
        description: description?.trim() || null,
        card_background_color: cardBackgroundColor,
        card_text_color: cardTextColor
      });
      return result.data;
    }
  };
}

export type NoteService = ReturnType<typeof createNoteService>;
