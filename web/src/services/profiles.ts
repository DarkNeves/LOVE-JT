import type { AppUser, UserProfileBundle } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function createProfileService(api: ApiClient) {
  const cache = new Map<string, UserProfileBundle>();

  return {
    peek(userId: string) {
      return cache.get(userId) ?? null;
    },

    async get(userId: string, force = false) {
      if (!force) {
        const cached = cache.get(userId);
        if (cached) return cached;
      }
      const result = await api.get<ApiEnvelope<UserProfileBundle>>(
        `/users/${encodeURIComponent(userId)}/profile`
      );
      cache.set(userId, result.data);
      return result.data;
    },

    async setImage(userId: string, kind: 'avatar' | 'cover', mediaAssetId: string) {
      const result = await api.post<ApiEnvelope<AppUser>>(
        `/users/${encodeURIComponent(userId)}/profile/images/${kind}`,
        { media_asset_id: mediaAssetId }
      );
      cache.delete(userId);
      return result.data;
    },

    async removeImage(userId: string, kind: 'avatar' | 'cover') {
      const result = await api.delete<ApiEnvelope<AppUser>>(
        `/users/${encodeURIComponent(userId)}/profile/images/${kind}`
      );
      cache.delete(userId);
      return result.data;
    },

    invalidate(userId: string) {
      cache.delete(userId);
    }
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
