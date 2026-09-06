import { BASE_URL } from './apiClient';

export interface CoupleNote {
  id: string;
  room_id: string;
  author_user_id: string;
  message: string;
  created_at: string;
  updated_at: string;
}

export async function fetchNote(roomId: string, userId: string): Promise<CoupleNote | null> {
  const params = new URLSearchParams({ userId });
  const response = await fetch(`${BASE_URL}/notes/${roomId}?${params.toString()}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || 'Failed to load the shared note');
  }

  return (result.data as CoupleNote | null) ?? null;
}

export async function saveNote(request: {
  room_id: string;
  author_user_id: string;
  message: string;
}): Promise<CoupleNote> {
  const response = await fetch(`${BASE_URL}/notes/${request.room_id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      author_user_id: request.author_user_id,
      message: request.message,
    }),
  });
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || 'Failed to update the shared note');
  }

  return result.data as CoupleNote;
}
