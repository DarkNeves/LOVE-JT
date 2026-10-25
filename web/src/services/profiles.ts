import type { AppUser, CouplePostInteraction, UserProfileBundle } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';
import { clearSessionDataByPrefix, loadSessionData, readSessionData, updateSessionDataByPrefix } from '../utils/sessionDataCache';

export function createProfileService(api: ApiClient) {
  const key = (userId: string) => `profile:${userId}`;

  return {
    peek(userId: string) {
      const cached = readSessionData<UserProfileBundle>(key(userId));
      return cached.hit ? cached.value : null;
    },

    async get(userId: string, force = false) {
      return loadSessionData(key(userId), async () => {
        const result = await api.get<ApiEnvelope<UserProfileBundle>>(`/users/${encodeURIComponent(userId)}/profile`);
        return result.data;
      }, force);
    },

    async setImage(userId: string, kind: 'avatar' | 'cover', mediaAssetId: string) {
      const result = await api.post<ApiEnvelope<AppUser>>(
        `/users/${encodeURIComponent(userId)}/profile/images/${kind}`,
        { media_asset_id: mediaAssetId }
      );
      clearSessionDataByPrefix(key(userId));
      return result.data;
    },

    async removeImage(userId: string, kind: 'avatar' | 'cover') {
      const result = await api.delete<ApiEnvelope<AppUser>>(
        `/users/${encodeURIComponent(userId)}/profile/images/${kind}`
      );
      clearSessionDataByPrefix(key(userId));
      return result.data;
    },

    updatePostInteraction(postId: string, interaction: CouplePostInteraction) {
      updateSessionDataByPrefix<UserProfileBundle>('profile:', profile => {
        if (!profile.feed_posts?.some((post) => post.id === postId)) return profile;
        return {
          ...profile,
          feed_posts: profile.feed_posts.map((post) => post.id === postId ? {
            ...post,
            interactions: [
              ...(post.interactions ?? []).filter((item) => item.user_id !== interaction.user_id),
              interaction,
            ],
          } : post),
        };
      });
    },

    invalidate(userId: string) {
      clearSessionDataByPrefix(key(userId));
    }
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
