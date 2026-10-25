import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CouplePost, MonthlyGoal } from '../../types/domain';
import { clearSessionDataByPrefix, isSessionDataAccessDenied, loadSessionData, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

export function useMemories(requestedPostId?: string) {
  const { posts, profiles, monthlyGoals } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const cacheKey = `memories:${room?.room_id ?? ''}:${userId ?? ''}`;
  const monthlyGoalCacheKey = `memory-monthly-goals:${room?.room_id ?? ''}:${userId ?? ''}`;
  const cached = readSessionData<CouplePost[]>(cacheKey);
  const cachedMonthlyGoals = readSessionData<MonthlyGoal[]>(monthlyGoalCacheKey);
  const requestVersion = useRef(0);
  const [items, setItems] = useState<CouplePost[]>(() => cached.hit ? cached.value : []);
  const [resolvedRequestedId, setResolvedRequestedId] = useState<string | undefined>(() =>
    cached.hit && cached.value.some((post) => post.id === requestedPostId) ? requestedPostId : undefined);
  const [monthlyGoalItems, setMonthlyGoalItems] = useState<MonthlyGoal[]>(() => cachedMonthlyGoals.hit ? cachedMonthlyGoals.value : []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cached.hit
    && (!requestedPostId || cached.value.some((post) => post.id === requestedPostId)) ? 'ready' : 'loading');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refreshing = false, silent = false) => {
    if (!room?.room_id || !userId) return;
    const version = ++requestVersion.current;
    if (refreshing && !silent) setIsRefreshing(true);
    else {
      const snapshot = readSessionData<CouplePost[]>(cacheKey);
      if (!snapshot.hit || (requestedPostId && !snapshot.value.some(post => post.id === requestedPostId))) setStatus('loading');
    }
    setError(null);
    try {
      let data: CouplePost[] = await loadSessionData<CouplePost[]>(cacheKey, () => posts.list(room.room_id, userId, 100), refreshing);
      if (requestedPostId && !data.some((post) => post.id === requestedPostId)) {
        const target = await loadSessionData(
          `memory-detail:${room.room_id}:${userId}:${requestedPostId}`,
          () => posts.list(room.room_id, userId, 1, { postId: requestedPostId }),
          refreshing
        );
        data = [...data, ...target];
      }
      if (requestVersion.current !== version) return;
      setItems(data);
      setResolvedRequestedId(requestedPostId);
      try {
        const goals = await loadSessionData(monthlyGoalCacheKey, async () => {
          const [currentGoal, historicalGoals] = await Promise.all([
            loadSessionData(`monthly-goal:${room.room_id}:${userId}`, () => monthlyGoals.getCurrent(room.room_id), refreshing),
            loadSessionData(`monthly-goal-history:${room.room_id}:${userId}`, () => monthlyGoals.getHistory(room.room_id), refreshing)
          ]);
          return [...(currentGoal ? [currentGoal] : []), ...historicalGoals].filter(
            (entry) => Boolean(entry.completed_at && entry.completion_photos.length)
          );
        }, refreshing);
        if (requestVersion.current !== version) return;
        setMonthlyGoalItems(goals);
      } catch (reason) {
        if (requestVersion.current !== version) return;
        if (isSessionDataAccessDenied(reason) || !readSessionData<MonthlyGoal[]>(monthlyGoalCacheKey).hit) {
          setMonthlyGoalItems([]);
        }
      }
      setStatus('ready');
    } catch (reason) {
      if (requestVersion.current !== version) return;
      if (isSessionDataAccessDenied(reason)) { setItems([]); setMonthlyGoalItems([]); }
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as memórias.');
      setStatus('error');
    } finally {
      if (!silent && requestVersion.current === version) setIsRefreshing(false);
    }
  }, [cacheKey, monthlyGoalCacheKey, monthlyGoals, posts, requestedPostId, room?.room_id, userId]);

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
    if (room?.room_id && userId) clearSessionDataByPrefix(`memory-detail:${room.room_id}:${userId}:${postId}`);
    setItems((current) => {
      const removed = current.find((post) => post.id === postId);
      if (!removed) return current;
      profiles.invalidate(removed.author_user_id);
      const next = current.filter((post) => post.id !== postId);
      writeSessionData(cacheKey, next);
      if (room?.room_id && userId) {
        const homeKey = `home-posts:${room.room_id}:${userId}`;
        const homeCached = readSessionData<CouplePost[]>(homeKey);
        if (homeCached.hit) writeSessionData(homeKey, homeCached.value.filter((post) => post.id !== postId));
      }
      return next;
    });
  }, [cacheKey, profiles, room?.room_id, userId]);

  useEffect(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-posts',
      roomId: room.room_id,
      posts: true,
      monthlyGoals: true,
      postDeletes: true,
      deleteRequests: true,
      onPostsChanged: () => void load(true, true),
      onMonthlyGoalsChanged: () => void load(true, true),
      onPostDeleted: removePost,
      onDeleteRequestChanged: applyDeleteRequest
    });
  }, [applyDeleteRequest, load, removePost, room?.room_id]);

  useEffect(() => {
    const refreshOnFocus = () => { if (document.visibilityState === 'visible') void load(false, true); };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    window.addEventListener('online', refreshOnFocus);
    return () => {
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnFocus);
      window.removeEventListener('online', refreshOnFocus);
    };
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

  const setMonthlyGoalInteraction = useCallback(async (goalId: string, liked: boolean, favorited: boolean) => {
    if (!room?.room_id || !userId) return;
    const previous = monthlyGoalItems.find((goal) => goal.id === goalId);
    if (!previous) return;
    const optimistic = {
      goal_id: goalId,
      user_id: userId,
      liked,
      favorited,
      updated_at: new Date().toISOString()
    };
    const replace = (goals: MonthlyGoal[], interaction: typeof optimistic) => goals.map((goal) => goal.id === goalId ? {
      ...goal,
      interactions: [...(goal.interactions ?? []).filter((item) => item.user_id !== userId), interaction]
    } : goal);
    setMonthlyGoalItems((current) => {
      const next = replace(current, optimistic);
      writeSessionData(monthlyGoalCacheKey, next);
      return next;
    });
    try {
      const saved = await monthlyGoals.updateInteraction(room.room_id, goalId, liked, favorited);
      setMonthlyGoalItems((current) => {
        const next = replace(current, saved);
        writeSessionData(monthlyGoalCacheKey, next);
        return next;
      });
    } catch {
      setMonthlyGoalItems((current) => {
        const next = current.map((goal) => goal.id === goalId ? previous : goal);
        writeSessionData(monthlyGoalCacheKey, next);
        return next;
      });
    }
  }, [monthlyGoalCacheKey, monthlyGoalItems, monthlyGoals, room?.room_id, userId]);

  const deleteMonthlyGoal = useCallback(async (goalId: string) => {
    if (!room?.room_id) return;
    await monthlyGoals.delete(room.room_id, goalId);
    setMonthlyGoalItems((current) => {
      const next = current.filter((goal) => goal.id !== goalId);
      writeSessionData(monthlyGoalCacheKey, next);
      return next;
    });
    if (userId) {
      const currentGoalKey = `monthly-goal:${room.room_id}:${userId}`;
      const cachedCurrent = readSessionData<MonthlyGoal | null>(currentGoalKey);
      if (cachedCurrent.hit && cachedCurrent.value?.id === goalId) writeSessionData(currentGoalKey, null);
    }
  }, [monthlyGoalCacheKey, monthlyGoals, room?.room_id, userId]);

  const updateMonthlyGoalPhotos = useCallback(async (goalId: string, photos: Array<{
    id?: string;
    media_asset_id?: string;
  }>) => {
    if (!room?.room_id) throw new Error('Sala do casal indisponível.');
    const saved = await monthlyGoals.updatePhotos(room.room_id, goalId, photos);
    setMonthlyGoalItems((current) => {
      const next = current.map((goal) => goal.id === goalId ? saved : goal);
      writeSessionData(monthlyGoalCacheKey, next);
      return next;
    });
    if (userId) {
      const currentGoalKey = `monthly-goal:${room.room_id}:${userId}`;
      const cachedCurrent = readSessionData<MonthlyGoal | null>(currentGoalKey);
      if (cachedCurrent.hit && cachedCurrent.value?.id === goalId) writeSessionData(currentGoalKey, saved);
    }
    return saved;
  }, [monthlyGoalCacheKey, monthlyGoals, room?.room_id, userId]);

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
    monthlyGoals: monthlyGoalItems,
    status: requestedPostId !== resolvedRequestedId && status !== 'error' ? 'loading' as const : status,
    error,
    isRefreshing,
    refresh: () => load(true),
    setInteraction,
    setMonthlyGoalInteraction,
    updateMonthlyGoalPhotos,
    deleteMonthlyGoal,
    requestDeletion,
    respondToDeletion
  };
}
