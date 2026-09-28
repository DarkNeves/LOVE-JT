import type { CouplePost, CouplePostDeleteRequest, CouplePostInteraction, CreatePostInput } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function normalizePosts(posts: CouplePost[], limit?: number) {
  const unique = new Map(posts.map((post) => [post.id, post]));
  const sorted = [...unique.values()].sort(
    (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime()
  );
  return typeof limit === 'number' ? sorted.slice(0, limit) : sorted;
}

export type CloudinaryImageVariant = 'feed' | 'feed-feature' | 'feed-cell' | 'viewer' | 'thumbnail' | 'home-card';

const cloudinaryImageTransforms: Record<CloudinaryImageVariant, string> = {
  feed: 'c_limit,w_1600,h_2840,q_auto:good,f_auto',
  'feed-feature': 'c_limit,w_1080,h_1920,q_auto:good,f_auto',
  'feed-cell': 'c_limit,w_800,h_1440,q_auto:good,f_auto',
  viewer: 'c_limit,w_2000,h_3200,q_auto:good,f_auto',
  thumbnail: 'c_fill,w_480,h_480,g_auto,q_auto:good,f_auto',
  'home-card': 'c_fill,w_720,h_480,g_auto,q_auto:good,f_auto'
};

export function getCloudinaryImageUrl(url: string, variant: CloudinaryImageVariant = 'feed') {
  if (!url.startsWith('https://res.cloudinary.com/') || !url.includes('/image/upload/')) return url;
  const transform = cloudinaryImageTransforms[variant];
  const knownTransform =
    /\/image\/upload\/(?:c_limit,w_(?:900,h_900,q_auto:eco|1600,h_1600,q_auto:good|800,h_1440,q_auto:good|1080,h_1920,q_auto:good|1600,h_2840,q_auto:good|2000,h_3200,q_auto:good)|c_fill,w_(?:240,h_240,g_auto,q_auto:eco|480,h_480,g_auto,q_auto:good|720,h_480,g_auto,q_auto:good)),f_auto\//;
  if (knownTransform.test(url)) {
    return url.replace(knownTransform, `/image/upload/${transform}/`);
  }
  return url.replace('/image/upload/', `/image/upload/${transform}/`);
}

export interface ProfileFeedPage {
  items: CouplePost[];
  offset: number;
  total: number;
  has_previous: boolean;
  has_next: boolean;
  anchor_found: boolean;
}

interface ProfileFeedOptions {
  anchorPostId?: string;
  limit?: number;
  offset?: number;
}

function profileFeedCacheKey(roomId: string, authorUserId: string, options: ProfileFeedOptions) {
  return [roomId, authorUserId, options.anchorPostId ?? '', options.offset ?? 0, options.limit ?? 12].join(':');
}

export function createPostService(api: ApiClient) {
  const profileFeedCache = new Map<string, ProfileFeedPage>();

  return {
    async list(roomId: string, userId: string, limit = 40) {
      const query = new URLSearchParams({ roomId, userId, limit: String(limit) });
      const result = await api.get<ApiEnvelope<CouplePost[]>>(`/posts?${query}`);
      return normalizePosts(result.data, limit);
    },

    peekProfileFeed(roomId: string, authorUserId: string, options: ProfileFeedOptions = {}) {
      return profileFeedCache.get(profileFeedCacheKey(roomId, authorUserId, options)) ?? null;
    },

    async listProfileFeed(roomId: string, authorUserId: string, options: ProfileFeedOptions = {}, force = false) {
      const key = profileFeedCacheKey(roomId, authorUserId, options);
      if (!force) {
        const cached = profileFeedCache.get(key);
        if (cached) return cached;
      }
      const query = new URLSearchParams({
        roomId,
        authorUserId,
        limit: String(options.limit ?? 12),
        offset: String(options.offset ?? 0)
      });
      if (options.anchorPostId) query.set('anchorPostId', options.anchorPostId);
      const result = await api.get<ApiEnvelope<ProfileFeedPage>>(`/posts/profile-feed?${query}`);
      profileFeedCache.set(key, result.data);
      return result.data;
    },

    async create(input: CreatePostInput) {
      const result = await api.post<ApiEnvelope<CouplePost>>('/posts', input);
      return result.data;
    },

    async updateInteraction(postId: string, userId: string, liked: boolean, favorited: boolean) {
      const result = await api.put<ApiEnvelope<CouplePostInteraction>>(
        `/posts/${encodeURIComponent(postId)}/interactions`,
        { user_id: userId, liked, favorited }
      );
      profileFeedCache.clear();
      return result.data;
    },

    async requestDeletion(postId: string) {
      const result = await api.post<ApiEnvelope<CouplePostDeleteRequest>>(
        `/posts/${encodeURIComponent(postId)}/delete-requests`
      );
      profileFeedCache.clear();
      return result.data;
    },

    async respondToDeletion(requestId: string, decision: 'approve' | 'reject') {
      const result = await api.patch<ApiEnvelope<CouplePostDeleteRequest | { post_id: string; status: 'approved' }>>(
        `/posts/delete-requests/${encodeURIComponent(requestId)}`,
        { decision }
      );
      profileFeedCache.clear();
      return result.data;
    }
  };
}

export type PostService = ReturnType<typeof createPostService>;
