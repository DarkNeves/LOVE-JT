import { BASE_URL } from './apiClient';

export interface CouplePost {
  id: string;
  room_id: string;
  author_user_id: string;
  caption: string;
  media_url: string;
  created_at: string;
  updated_at: string;
}

export function getPostImageUri(uri: string): string {
  const normalizedUri = uri.trim();

  if (normalizedUri.includes('res.cloudinary.com') && normalizedUri.includes('/image/upload/')) {
    return normalizedUri.replace(
      '/image/upload/',
      '/image/upload/c_limit,w_900,h_900,q_auto:eco,f_auto/',
    );
  }

  return normalizedUri;
}

export function getPostViewerImageUri(uri: string): string {
  const normalizedUri = uri.trim();

  if (normalizedUri.includes('res.cloudinary.com') && normalizedUri.includes('/image/upload/')) {
    return normalizedUri.replace(
      '/image/upload/',
      '/image/upload/c_limit,w_1600,h_1600,q_auto:good,f_auto/',
    );
  }

  return normalizedUri;
}

export function normalizePosts(posts: CouplePost[], limit?: number): CouplePost[] {
  const postsById = new Map(posts.map((post) => [post.id, post]));
  const newestFirst = Array.from(postsById.values()).sort(
    (first, second) => new Date(second.created_at).getTime() - new Date(first.created_at).getTime(),
  );

  return typeof limit === 'number' ? newestFirst.slice(0, limit) : newestFirst;
}

export async function fetchPosts(
  roomId: string,
  userId: string,
  limit = 40,
): Promise<CouplePost[]> {
  const params = new URLSearchParams({
    roomId,
    userId,
    limit: String(Math.min(Math.max(limit, 1), 100)),
  });
  const response = await fetch(`${BASE_URL}/posts?${params.toString()}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || 'Failed to load memories');
  }

  return (result.data ?? []) as CouplePost[];
}

export async function createPost(request: {
  room_id: string;
  author_user_id: string;
  caption: string;
  media_url: string;
}): Promise<CouplePost> {
  const response = await fetch(`${BASE_URL}/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || 'Failed to save memory');
  }

  return result.data as CouplePost;
}
