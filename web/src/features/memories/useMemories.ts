import { useCallback, useEffect, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CouplePost } from '../../types/domain';
import { loadSessionData, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

export function useMemories() {
  const { posts } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const cacheKey = `memories:${room?.room_id ?? ''}:${userId ?? ''}`;
  const cached = readSessionData<CouplePost[]>(cacheKey);
  const [items, setItems] = useState<CouplePost[]>(() => cached.hit ? cached.value : []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cached.hit ? 'ready' : 'loading');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refreshing = false, silent = false) => {
    if (!room?.room_id || !userId) return;
    if (refreshing && !silent) setIsRefreshing(true);
    else if (!readSessionData<CouplePost[]>(cacheKey).hit) setStatus('loading');
    setError(null);
    try {
      const data = await loadSessionData(cacheKey, () => posts.list(room.room_id, userId, 100), refreshing);
      setItems(data);
      setStatus('ready');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as memórias.');
      setStatus('error');
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  }, [cacheKey, posts, room?.room_id, userId]);

  const applyDeleteRequest = useCallback((request: NonNullable<CouplePost['delete_request']>) => {
    setItems((current) => {
      const next = current.map((post) => post.id === request.post_id
        ? { ...post, delete_request: request.status === 'pending' ? request : null }
        : post);
      writeSessionData(cacheKey, next);
      return next;
    });
  }, [cacheKey]);

  const removePost = useCallback((postId: string) => {
    setItems((current) => {
      if (!current.some((post) => post.id === postId)) return current;
      const next = current.filter((post) => post.id !== postId);
      writeSessionData(cacheKey, next);
      if (room?.room_id && userId) {
        const homeKey = `home-posts:${room.room_id}:${userId}`;
        const homeCached = readSessionData<CouplePost[]>(homeKey);
        if (homeCached.hit) writeSessionData(homeKey, homeCached.value.filter((post) => post.id !== postId));
      }
      return next;
    });
  }, [cacheKey, room?.room_id, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-posts',
      roomId: room.room_id,
      posts: true,
      postDeletes: true,
      deleteRequests: true,
      onPostsChanged: () => void load(true, true),
      onPostDeleted: removePost,
      onDeleteRequestChanged: applyDeleteRequest
    });
  }, [applyDeleteRequest, load, removePost, room?.room_id]);

  useEffect(() => {
    const refreshOnFocus = () => void load(true, true);
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [load]);

  const setInteraction = useCallback(async (postId: string, liked: boolean, favorited: boolean) => {
    if (!userId) return;
    const previous = items.find((post) => post.id === postId);
    if (!previous) return;
    const optimisticInteraction = {
      post_id: postId,
      user_id: userId,
      liked,
      favorited,
      updated_at: new Date().toISOString()
    };
    const optimisticPost = {
      ...previous,
      interactions: [
        ...(previous.interactions ?? []).filter((interaction) => interaction.user_id !== userId),
        optimisticInteraction
      ]
    };
    const replacePost = (current: CouplePost[], replacement: CouplePost) =>
      current.map((post) => post.id === postId ? replacement : post);

    setItems((current) => {
      const next = replacePost(current, optimisticPost);
      writeSessionData(cacheKey, next);
      return next;
    });

    try {
      const saved = await posts.updateInteraction(postId, userId, liked, favorited);
      setItems((current) => {
        const currentPost = current.find((post) => post.id === postId);
        if (!currentPost) return current;
        const confirmed = {
          ...currentPost,
          interactions: [
            ...(currentPost.interactions ?? []).filter((interaction) => interaction.user_id !== userId),
            saved
          ]
        };
        const next = replacePost(current, confirmed);
        writeSessionData(cacheKey, next);
        return next;
      });
    } catch {
      setItems((current) => {
        const next = replacePost(current, previous);
        writeSessionData(cacheKey, next);
        return next;
      });
    }
  }, [cacheKey, items, posts, userId]);

  const requestDeletion = useCallback(async (postId: string) => {
    const request = await posts.requestDeletion(postId);
    applyDeleteRequest(request);
  }, [applyDeleteRequest, posts]);

  const respondToDeletion = useCallback(async (requestId: string, decision: 'approve' | 'reject') => {
    const result = await posts.respondToDeletion(requestId, decision);
    if (result.status === 'approved') removePost(result.post_id);
    else applyDeleteRequest(result);
  }, [applyDeleteRequest, posts, removePost]);

  return {
    items,
    status,
    error,
    isRefreshing,
    refresh: () => load(true),
    setInteraction,
    requestDeletion,
    respondToDeletion
  };
}
