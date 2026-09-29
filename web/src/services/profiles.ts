import type { AppUser, CouplePostInteraction, UserProfileBundle } from '../types/domain';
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

    updatePostInteraction(postId: string, interaction: CouplePostInteraction) {
      for (const [userId, profile] of cache) {
        if (!profile.feed_posts?.some((post) => post.id === postId)) continue;
        cache.set(userId, {
          ...profile,
          feed_posts: profile.feed_posts.map((post) => post.id === postId ? {
            ...post,
            interactions: [
              ...(post.interactions ?? []).filter((item) => item.user_id !== interaction.user_id),
              interaction,
            ],
          } : post),
        });
      }
    },

    invalidate(userId: string) {
      cache.delete(userId);
    }
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
