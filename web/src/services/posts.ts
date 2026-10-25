import type { CouplePost, CouplePostDeleteRequest, CouplePostInteraction, CreatePostInput } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';
import { isSessionDataAccessDenied } from '../utils/sessionDataCache';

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

export interface ProfileFeedNavigationSeed {
  authorUserId: string;
  anchorPostId: string;
  previewMediaId?: string;
  previewSource?: string;
  page: ProfileFeedPage;
}

interface ProfileFeedOptions {
  anchorPostId?: string;
  limit?: number;
  offset?: number;
}

function profileFeedCacheKey(roomId: string, authorUserId: string, options: ProfileFeedOptions) {
  return [roomId, authorUserId, options.anchorPostId ?? '', options.offset ?? 0, options.limit ?? 12].join(':');
}

const PROFILE_FEED_CACHE_TTL_MS = 5 * 60 * 1000;

interface ProfileFeedCacheEntry {
  page: ProfileFeedPage;
  cachedAt: number;
}

export function createPostService(api: ApiClient) {
  const profileFeedCache = new Map<string, ProfileFeedCacheEntry>();
  const profileFeedRequests = new Map<string, Promise<ProfileFeedPage>>();
  let profileFeedCacheVersion = 0;
  const cachePage = (key: string, entry: ProfileFeedCacheEntry) => {
    profileFeedCache.delete(key);
    profileFeedCache.set(key, entry);
    while (profileFeedCache.size > 32) profileFeedCache.delete(profileFeedCache.keys().next().value!);
  };

  const invalidateProfileFeedCache = () => {
    profileFeedCacheVersion += 1;
    profileFeedCache.clear();
  };

  const updateCachedInteraction = (postId: string, interaction: CouplePostInteraction) => {
    for (const [key, entry] of profileFeedCache) {
      if (!entry.page.items.some((post) => post.id === postId)) continue;
      profileFeedCache.set(key, {
        ...entry,
        page: {
          ...entry.page,
          items: entry.page.items.map((post) => post.id === postId ? {
            ...post,
            interactions: [
              ...(post.interactions ?? []).filter((item) => item.user_id !== interaction.user_id),
              interaction,
            ],
          } : post),
        },
      });
    }
  };

  return {
    clearCache() {
      invalidateProfileFeedCache();
      profileFeedRequests.clear();
    },
    async list(roomId: string, userId: string, limit = 40, selection: {
      from?: string; to?: string; postId?: string;
    } = {}) {
      const query = new URLSearchParams({ roomId, userId, limit: String(limit) });
      if (selection.from && selection.to) {
        query.set('from', selection.from);
        query.set('to', selection.to);
      }
      if (selection.postId) query.set('postId', selection.postId);
      const result = await api.get<ApiEnvelope<CouplePost[]>>(`/posts?${query}`);
      return normalizePosts(result.data, limit);
    },

    peekProfileFeed(roomId: string, authorUserId: string, options: ProfileFeedOptions = {}) {
      const key = profileFeedCacheKey(roomId, authorUserId, options);
      const entry = profileFeedCache.get(key);
      if (!entry) return null;
      if (Date.now() - entry.cachedAt >= 15 * 60_000) { profileFeedCache.delete(key); return null; }
      cachePage(key, entry);
      return entry.page;
    },

    isProfileFeedFresh(roomId: string, authorUserId: string, options: ProfileFeedOptions = {}) {
      const cached = profileFeedCache.get(profileFeedCacheKey(roomId, authorUserId, options));
      return Boolean(cached && Date.now() - cached.cachedAt < PROFILE_FEED_CACHE_TTL_MS);
    },

    seedProfileFeed(roomId: string, authorUserId: string, options: ProfileFeedOptions, page: ProfileFeedPage) {
      cachePage(profileFeedCacheKey(roomId, authorUserId, options), {
        page,
        cachedAt: Date.now(),
      });
    },

    setCachedInteraction(postId: string, interaction: CouplePostInteraction) {
      updateCachedInteraction(postId, interaction);
    },

    async listProfileFeed(roomId: string, authorUserId: string, options: ProfileFeedOptions = {}, force = false) {
      const key = profileFeedCacheKey(roomId, authorUserId, options);
      if (!force) {
        const cached = profileFeedCache.get(key);
        if (cached && Date.now() - cached.cachedAt < PROFILE_FEED_CACHE_TTL_MS) return cached.page;
      }
      const pending = profileFeedRequests.get(key);
      if (pending) return pending;
      const query = new URLSearchParams({
        roomId,
        authorUserId,
        limit: String(options.limit ?? 12),
        offset: String(options.offset ?? 0)
      });
      if (options.anchorPostId) query.set('anchorPostId', options.anchorPostId);
      const requestVersion = profileFeedCacheVersion;
      const request = api.get<ApiEnvelope<ProfileFeedPage>>(`/posts/profile-feed?${query}`)
        .then((result) => {
          if (requestVersion === profileFeedCacheVersion) {
            cachePage(key, { page: result.data, cachedAt: Date.now() });
          }
          return result.data;
        })
        .catch((reason: unknown) => {
          if (isSessionDataAccessDenied(reason)) {
            invalidateProfileFeedCache();
            profileFeedRequests.clear();
          }
          throw reason;
        })
        .finally(() => {
          if (profileFeedRequests.get(key) === request) profileFeedRequests.delete(key);
        });
      profileFeedRequests.set(key, request);
      return request;
    },

    async create(input: CreatePostInput) {
      const result = await api.post<ApiEnvelope<CouplePost>>('/posts', input);
      invalidateProfileFeedCache();
      return result.data;
    },

    async updateInteraction(postId: string, userId: string, liked: boolean, favorited: boolean) {
      const result = await api.put<ApiEnvelope<CouplePostInteraction>>(
        `/posts/${encodeURIComponent(postId)}/interactions`,
        { user_id: userId, liked, favorited }
      );
      updateCachedInteraction(postId, result.data);
      return result.data;
    },

    async requestDeletion(postId: string) {
      const result = await api.post<ApiEnvelope<CouplePostDeleteRequest>>(
        `/posts/${encodeURIComponent(postId)}/delete-requests`
      );
      invalidateProfileFeedCache();
      return result.data;
    },

    async respondToDeletion(requestId: string, decision: 'approve' | 'reject') {
      const result = await api.patch<ApiEnvelope<CouplePostDeleteRequest | { post_id: string; status: 'approved' }>>(
        `/posts/delete-requests/${encodeURIComponent(requestId)}`,
        { decision }
      );
      invalidateProfileFeedCache();
      return result.data;
    }
  };
}

export type PostService = ReturnType<typeof createPostService>;
