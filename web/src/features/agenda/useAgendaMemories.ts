import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CouplePost } from '../../types/domain';
import { clearSessionDataByPrefix, loadSessionData, readSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

export const AGENDA_MEMORY_LIMIT = 100;
const EMPTY_MEMORIES: CouplePost[] = [];

export function useAgendaMemories(from: string, to: string, enabled: boolean, subscriptionName = 'love-jt-agenda-memories') {
  const { posts } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const prefix = `agenda-memories:${room?.room_id ?? ''}:${userId ?? ''}:`;
  const key = `${prefix}${from}:${to}`;
  const version = useRef(0);
  const [state, setState] = useState<{ key: string; items: CouplePost[]; status: 'loading' | 'ready' | 'error' }>({
    key: '', items: [], status: 'loading'
  });
  const load = useCallback(async (force = false) => {
    if (!enabled || !room?.room_id || !userId) return;
    const request = ++version.current;
    const cached = readSessionData<CouplePost[]>(key);
    setState({ key, items: cached.hit ? cached.value : [], status: cached.hit ? 'ready' : 'loading' });
    try {
      const items = await loadSessionData(key, () => posts.list(room.room_id, userId, AGENDA_MEMORY_LIMIT, { from, to }), force);
      if (version.current === request) setState({ key, items, status: 'ready' });
    } catch {
      if (version.current === request) setState({ key, items: [], status: 'error' });
    }
  }, [enabled, from, key, posts, room?.room_id, to, userId]);
  useEffect(() => {
    void load();
    return () => { version.current += 1; };
  }, [key, load]);
  useEffect(() => {
    if (!enabled || !room?.room_id) return;
    const refresh = () => { clearSessionDataByPrefix(prefix); void load(true); };
    const unsubscribe = subscribeToRoomChanges({
      name: subscriptionName, roomId: room.room_id, posts: true, postDeletes: true,
      onPostsChanged: refresh, onPostDeleted: refresh
    });
    const resume = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      unsubscribe(); window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume); window.removeEventListener('online', resume);
    };
  }, [enabled, load, prefix, room?.room_id, subscriptionName]);
  const refresh = useCallback(() => load(true), [load]);
  return {
    items: enabled && state.key === key ? state.items : EMPTY_MEMORIES,
    status: enabled && state.key === key ? state.status : enabled ? 'loading' as const : 'ready' as const,
    refresh
  };
}
