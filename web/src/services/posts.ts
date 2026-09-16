import type { CouplePost, CouplePostDeleteRequest, CouplePostInteraction, CreatePostInput } from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function normalizePosts(posts: CouplePost[], limit?: number) {
  const unique = new Map(posts.map((post) => [post.id, post]));
  const sorted = [...unique.values()].sort(
    (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime()
  );
  return typeof limit === 'number' ? sorted.slice(0, limit) : sorted;
}

export function getCloudinaryImageUrl(url: string, variant: 'feed' | 'viewer' | 'thumbnail' | 'home-card' = 'feed') {
  if (!url.startsWith('https://res.cloudinary.com/') || !url.includes('/image/upload/')) return url;
  const transform = variant === 'viewer'
    ? 'c_limit,w_1600,h_1600,q_auto:good,f_auto'
    : variant === 'home-card'
      ? 'c_fill,w_720,h_480,g_auto,q_auto:good,f_auto'
    : variant === 'thumbnail'
      ? 'c_fill,w_240,h_240,g_auto,q_auto:eco,f_auto'
      : 'c_limit,w_900,h_900,q_auto:eco,f_auto';
  const knownTransform =
    /\/image\/upload\/(?:c_limit,w_(?:900,h_900,q_auto:eco|1600,h_1600,q_auto:good)|c_fill,w_(?:240,h_240,g_auto,q_auto:eco|720,h_480,g_auto,q_auto:good)),f_auto\//;
  if (knownTransform.test(url)) {
    return url.replace(knownTransform, `/image/upload/${transform}/`);
  }
  return url.replace('/image/upload/', `/image/upload/${transform}/`);
}

export function createPostService(api: ApiClient) {
  return {
    async list(roomId: string, userId: string, limit = 40) {
      const query = new URLSearchParams({ roomId, userId, limit: String(limit) });
      const result = await api.get<ApiEnvelope<CouplePost[]>>(`/posts?${query}`);
      return normalizePosts(result.data, limit);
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
      return result.data;
    },

    async requestDeletion(postId: string) {
      const result = await api.post<ApiEnvelope<CouplePostDeleteRequest>>(
        `/posts/${encodeURIComponent(postId)}/delete-requests`
      );
      return result.data;
    },

    async respondToDeletion(requestId: string, decision: 'approve' | 'reject') {
      const result = await api.patch<ApiEnvelope<CouplePostDeleteRequest | { post_id: string; status: 'approved' }>>(
        `/posts/delete-requests/${encodeURIComponent(requestId)}`,
        { decision }
      );
      return result.data;
    }
  };
}

export type PostService = ReturnType<typeof createPostService>;
