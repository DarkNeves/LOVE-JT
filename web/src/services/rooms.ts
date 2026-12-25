import type { Room } from '../types/domain';
import { ApiError, type ApiClient, type ApiEnvelope } from './http';

export function canAccessRoom(room: Room | null | undefined, userId: string): room is Room {
  if (!room?.room_id?.trim() || !userId || (room.user_1 !== userId && room.user_2 !== userId)) return false;
  // A completed room can retain a single member after unlinking. The API and
  // RLS enforce membership; the partner is optional for opening the Home.
  return room.filled === true || (room.single_member_access === true && room.invite_closed === true);
}

export function getPartnerId(room: Room, userId: string) {
  return [room.user_1, room.user_2].find((member): member is string => Boolean(member && member !== userId)) ?? null;
}

export interface PendingRoomCleanup {
  userId: string;
  temporaryRoomId: string;
  targetRoomId: string;
}

const PENDING_CLEANUP_PREFIX = 'love-jt/pending-room-cleanup-v1/';

export function readPendingRoomCleanup(userId: string): PendingRoomCleanup | null {
  try {
    const value = window.localStorage.getItem(`${PENDING_CLEANUP_PREFIX}${userId}`);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<PendingRoomCleanup>;
    if (
      parsed.userId !== userId ||
      typeof parsed.temporaryRoomId !== 'string' ||
      typeof parsed.targetRoomId !== 'string'
    ) {
      return null;
    }
    return parsed as PendingRoomCleanup;
  } catch {
    return null;
  }
}

export function savePendingRoomCleanup(cleanup: PendingRoomCleanup) {
  try {
    window.localStorage.setItem(
      `${PENDING_CLEANUP_PREFIX}${cleanup.userId}`,
      JSON.stringify(cleanup)
    );
  } catch {
    // The current screen still keeps the recovery action if storage is unavailable.
  }
}

export function clearPendingRoomCleanup(userId: string) {
  try {
    window.localStorage.removeItem(`${PENDING_CLEANUP_PREFIX}${userId}`);
  } catch {
    // Nothing else is required after a successful cleanup.
  }
}

export function createRoomService(api: ApiClient) {
  return {
    async getForUser(userId: string): Promise<Room | null> {
      try {
        const result = await api.get<ApiEnvelope<Room>>(`/rooms/${encodeURIComponent(userId)}`);
        return result.data;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },

    async create(roomId: string, userId: string) {
      const result = await api.post<ApiEnvelope<Room>>('/rooms', { room_id: roomId, user_1: userId });
      return result.data;
    },

    async join(roomId: string, userId: string) {
      await api.put<unknown>(`/rooms/${encodeURIComponent(roomId)}`, { room_id: roomId, user_id: userId });
    },

    async leave(roomId: string, userId: string) {
      await api.patch<unknown>(`/rooms/${encodeURIComponent(roomId)}`, { user_id: userId });
    },

    async delete(roomId: string) {
      await api.delete<unknown>(`/rooms/${encodeURIComponent(roomId)}`);
    },

    async deleteIfPresent(roomId: string) {
      try {
        await api.delete<unknown>(`/rooms/${encodeURIComponent(roomId)}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return;
        throw error;
      }
    },

    async updateRelationshipDate(roomId: string, userId: string, relationshipStartDate: string) {
      const result = await api.patch<ApiEnvelope<Room>>(
        `/rooms/${encodeURIComponent(roomId)}/relationship-date`,
        { user_id: userId, relationship_start_date: relationshipStartDate }
      );
      return result.data;
    }
  };
}

export type RoomService = ReturnType<typeof createRoomService>;
