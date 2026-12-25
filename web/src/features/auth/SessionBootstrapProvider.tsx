import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import {
  clearPendingRoomCleanup,
  getPartnerId,
  canAccessRoom,
  readPendingRoomCleanup
} from '../../services/rooms';
import type { AppUser, Room } from '../../types/domain';
import { clearAllSessionData } from '../../utils/sessionDataCache';
import { ApiError } from '../../services/http';
import { useSupabaseAuth } from './SupabaseAuthProvider';

export type BootstrapStatus =
  | 'auth-loading'
  | 'signed-out'
  | 'closed'
  | 'loading'
  | 'needs-profile'
  | 'needs-room'
  | 'ready'
  | 'error';

interface BootstrapState {
  status: BootstrapStatus;
  user: AppUser | null;
  room: Room | null;
  partner: AppUser | null;
  error: string | null;
}

interface SessionBootstrapValue extends BootstrapState {
  userId: string | null;
  authEmail: string;
  authName: string;
  isInitialBootstrap: boolean;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  setResolvedUser: (user: AppUser) => void;
  setResolvedRoom: (room: Room | null) => void;
}

const initialState: BootstrapState = {
  status: 'auth-loading',
  user: null,
  room: null,
  partner: null,
  error: null
};

const SessionBootstrapContext = createContext<SessionBootstrapValue | null>(null);

function withBootstrapTimeout<T>(request: Promise<T>) {
  let timeoutId = 0;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(
      () => reject(new Error('O servidor demorou mais do que o esperado para responder.')),
      30_000
    );
  });
  return Promise.race([request, timeout]).finally(() => window.clearTimeout(timeoutId));
}

export function hasCompleteProfile(user: AppUser | null) {
  return Boolean(
    user?.username?.trim() &&
      user.birthdate?.trim() &&
      !Number.isNaN(new Date(user.birthdate).getTime())
  );
}

export function SessionBootstrapProvider({ children }: PropsWithChildren) {
  const { status: authStatus, user: authUser } = useSupabaseAuth();
  const { users, rooms, posts, invalidateReads } = useAppServices();
  const [state, setState] = useState<BootstrapState>(initialState);
  const [isInitialBootstrap, setIsInitialBootstrap] = useState(true);
  const requestIdRef = useRef(0);
  const pendingRefresh = useRef<{ id: number; promise: Promise<void> } | null>(null);
  const roomContextRef = useRef('');
  const resolvedServicesRef = useRef<typeof users | null>(null);

  const userId = authUser?.id ?? null;
  const activeUserRef = useRef(userId);
  activeUserRef.current = userId;
  const authEmail = authUser?.email ?? '';
  const authName = typeof authUser?.user_metadata?.full_name === 'string'
    ? authUser.user_metadata.full_name
    : '';

  const acceptRoomContext = useCallback((room: Room | null) => {
    const next = JSON.stringify([userId, room?.room_id, room?.user_1, room?.user_2, room?.filled, room?.single_member_access, room?.invite_closed]);
    if (roomContextRef.current === next) return false;
    roomContextRef.current = next;
    invalidateReads();
    clearAllSessionData();
    posts.clearCache();
    return true;
  }, [invalidateReads, posts, userId]);

  const refresh = useCallback((options?: { silent?: boolean }): Promise<void> => {
    if (pendingRefresh.current?.id === requestIdRef.current) return pendingRefresh.current.promise;
    const requestId = ++requestIdRef.current;
    const promise = (async () => {
      if (authStatus === 'loading') {
        setState(initialState);
        return;
      }
      if (authStatus !== 'signed-in' || !userId) {
        setState({ status: 'signed-out', user: null, room: null, partner: null, error: null });
        return;
      }

      if (!options?.silent) {
        setState((current) => ({ ...current, status: 'loading', error: null }));
      }
      try {
        const pendingCleanup = readPendingRoomCleanup(userId);
        // Profile and membership are independent reads. Capture room errors so an
        // incomplete profile still follows onboarding, and cleanup keeps its order.
        const roomRequest = pendingCleanup ? null : withBootstrapTimeout(rooms.getForUser(userId)).then(
          room => ({ room }), error => ({ error })
        );
        const appUser = await withBootstrapTimeout(users.get(userId));
        if (requestId !== requestIdRef.current) return;
        if (!hasCompleteProfile(appUser)) {
          acceptRoomContext(null);
          resolvedServicesRef.current = users;
          setIsInitialBootstrap(false);
          setState({ status: 'needs-profile', user: appUser, room: null, partner: null, error: null });
          return;
        }

        if (pendingCleanup) {
          await rooms.deleteIfPresent(pendingCleanup.temporaryRoomId);
          if (requestId !== requestIdRef.current) return;
          clearPendingRoomCleanup(userId);
        }

        const result = roomRequest ? await roomRequest : { room: await withBootstrapTimeout(rooms.getForUser(userId)) };
        if (requestId !== requestIdRef.current) return;
        if ('error' in result) throw result.error;
        const room = result.room;
        const contextChanged = acceptRoomContext(room);
        if (!canAccessRoom(room, userId)) {
          resolvedServicesRef.current = users;
          setIsInitialBootstrap(false);
          setState({ status: 'needs-room', user: appUser, room, partner: null, error: null });
          return;
        }
        if (contextChanged) setState({ status: 'loading', user: appUser, room: null, partner: null, error: null });

        const partnerId = getPartnerId(room, userId);
        const partner = partnerId ? await users.get(partnerId).catch(() => null) : null;
        if (requestId !== requestIdRef.current) return;
        resolvedServicesRef.current = users;
        setIsInitialBootstrap(false);
        setState({ status: 'ready', user: appUser, room, partner, error: null });
      } catch (error) {
        if (requestId !== requestIdRef.current) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          acceptRoomContext(null);
          resolvedServicesRef.current = users;
          setIsInitialBootstrap(false);
          const closed = error.status === 403 && typeof error.details === 'object'
            && error.details !== null && 'code' in error.details && error.details.code === 'PROJECT_CLOSED';
          setState({ status: closed ? 'closed' : 'error', user: null, room: null, partner: null, error: closed ? null : error.message });
          return;
        }
        if (options?.silent) return;
        resolvedServicesRef.current = users;
        setIsInitialBootstrap(false);
        setState((current) => ({
          ...current,
          status: 'error',
          error: error instanceof Error ? error.message : 'Não foi possível preparar o Love JT.'
        }));
      }
    })().finally(() => { if (pendingRefresh.current?.id === requestId) pendingRefresh.current = null; });
    pendingRefresh.current = { id: requestId, promise };
    return promise;
  }, [acceptRoomContext, authStatus, rooms, userId, users]);

  useEffect(() => {
    void refresh();
    return () => {
      requestIdRef.current += 1;
    };
  }, [refresh]);

  const setResolvedUser = useCallback((user: AppUser) => {
    if (user.user_id !== activeUserRef.current) return;
    setState((current) => ({ ...current, user }));
  }, []);

  const setResolvedRoom = useCallback((room: Room | null) => {
    if (userId !== activeUserRef.current) return;
    // A room event must supersede a bootstrap started before membership changed.
    requestIdRef.current += 1;
    const contextChanged = acceptRoomContext(room);
    setState((current) => {
      if (current.status === 'ready' && userId && !canAccessRoom(room, userId)) {
        return { ...current, status: 'needs-room', room, partner: null };
      }
      return { ...current, room, ...(contextChanged ? { status: 'loading' as const, partner: null } : {}) };
    });
  }, [acceptRoomContext, userId]);

  useEffect(() => {
    if (!userId || !state.room?.room_id || !['ready', 'needs-room'].includes(state.status)) return;
    return subscribeToRoomChanges({
      name: 'love-jt-session-room',
      roomId: state.room.room_id,
      room: true,
      onRoomChanged: (updatedRoom) => {
        setResolvedRoom(updatedRoom);
        void refresh({ silent: true });
      }
    });
  }, [refresh, setResolvedRoom, state.room?.room_id, state.status, userId]);

  useEffect(() => {
    if (authStatus !== 'signed-in' || !['ready', 'needs-room'].includes(state.status)) return;
    const revalidateOnFocus = () => { if (document.visibilityState === 'visible') void refresh({ silent: true }); };
    window.addEventListener('focus', revalidateOnFocus);
    document.addEventListener('visibilitychange', revalidateOnFocus);
    window.addEventListener('online', revalidateOnFocus);
    return () => {
      window.removeEventListener('focus', revalidateOnFocus);
      document.removeEventListener('visibilitychange', revalidateOnFocus);
      window.removeEventListener('online', revalidateOnFocus);
    };
  }, [authStatus, refresh, state.status]);

  const value = useMemo<SessionBootstrapValue>(
    () => ({
      ...(authStatus === 'signed-in' && (resolvedServicesRef.current !== users || (state.user && state.user.user_id !== userId)) ? initialState
        : authStatus !== 'signed-in' ? { ...initialState, status: authStatus === 'loading' ? 'auth-loading' as const : 'signed-out' as const } : state),
      userId: userId ?? null,
      authEmail,
      authName,
      isInitialBootstrap,
      refresh,
      setResolvedUser,
      setResolvedRoom
    }),
    [authEmail, authName, authStatus, isInitialBootstrap, refresh, setResolvedRoom, setResolvedUser, state, userId, users]
  );

  return <SessionBootstrapContext.Provider value={value}>{children}</SessionBootstrapContext.Provider>;
}

export function useSessionBootstrap() {
  const value = useContext(SessionBootstrapContext);
  if (!value) throw new Error('useSessionBootstrap must be used inside SessionBootstrapProvider.');
  return value;
}
