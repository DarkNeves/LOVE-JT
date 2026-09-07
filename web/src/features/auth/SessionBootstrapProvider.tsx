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
  isValidPairedRoom,
  readPendingRoomCleanup
} from '../../services/rooms';
import type { AppUser, Room } from '../../types/domain';
import { useSupabaseAuth } from './SupabaseAuthProvider';

export type BootstrapStatus =
  | 'auth-loading'
  | 'signed-out'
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
  const { users, rooms } = useAppServices();
  const [state, setState] = useState<BootstrapState>(initialState);
  const [isInitialBootstrap, setIsInitialBootstrap] = useState(true);
  const requestIdRef = useRef(0);

  const userId = authUser?.id ?? null;
  const authEmail = authUser?.email ?? '';
  const authName = typeof authUser?.user_metadata?.full_name === 'string'
    ? authUser.user_metadata.full_name
    : '';

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const requestId = ++requestIdRef.current;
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
      const appUser = await withBootstrapTimeout(users.get(userId));
      if (requestId !== requestIdRef.current) return;
      if (!hasCompleteProfile(appUser)) {
        setIsInitialBootstrap(false);
        setState({ status: 'needs-profile', user: appUser, room: null, partner: null, error: null });
        return;
      }

      const pendingCleanup = readPendingRoomCleanup(userId);
      if (pendingCleanup) {
        await rooms.deleteIfPresent(pendingCleanup.temporaryRoomId);
        clearPendingRoomCleanup(userId);
      }

      const room = await rooms.getForUser(userId);
      if (requestId !== requestIdRef.current) return;
      if (!isValidPairedRoom(room, userId)) {
        setIsInitialBootstrap(false);
        setState({ status: 'needs-room', user: appUser, room, partner: null, error: null });
        return;
      }

      const partnerId = getPartnerId(room, userId);
      const partner = partnerId ? await users.get(partnerId).catch(() => null) : null;
      if (requestId !== requestIdRef.current) return;
      setIsInitialBootstrap(false);
      setState({ status: 'ready', user: appUser, room, partner, error: null });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (options?.silent) return;
      setIsInitialBootstrap(false);
      setState((current) => ({
        ...current,
        status: 'error',
        error: error instanceof Error ? error.message : 'Não foi possível preparar o Love JT.'
      }));
    }
  }, [authStatus, rooms, userId, users]);

  useEffect(() => {
    void refresh();
    return () => {
      requestIdRef.current += 1;
    };
  }, [refresh]);

  const setResolvedUser = useCallback((user: AppUser) => {
    setState((current) => ({ ...current, user }));
  }, []);

  const setResolvedRoom = useCallback((room: Room | null) => {
    setState((current) => {
      if (current.status === 'ready' && userId && !isValidPairedRoom(room, userId)) {
        return { ...current, status: 'needs-room', room, partner: null };
      }
      return { ...current, room };
    });
  }, [userId]);

  useEffect(() => {
    if (!userId || !state.room?.room_id || !['ready', 'needs-room'].includes(state.status)) return;
    return subscribeToRoomChanges({
      name: 'love-jt-session-room',
      roomId: state.room.room_id,
      room: true,
      onRoomChanged: (updatedRoom) => {
        setResolvedRoom(updatedRoom);
        if (state.status === 'needs-room' && isValidPairedRoom(updatedRoom, userId)) {
          void refresh({ silent: true });
        }
      }
    });
  }, [refresh, setResolvedRoom, state.room?.room_id, state.status, userId]);

  useEffect(() => {
    if (authStatus !== 'signed-in' || !['ready', 'needs-room'].includes(state.status)) return;
    const revalidateOnFocus = () => void refresh({ silent: true });
    window.addEventListener('focus', revalidateOnFocus);
    return () => window.removeEventListener('focus', revalidateOnFocus);
  }, [authStatus, refresh, state.status]);

  const value = useMemo<SessionBootstrapValue>(
    () => ({
      ...state,
      userId: userId ?? null,
      authEmail,
      authName,
      isInitialBootstrap,
      refresh,
      setResolvedUser,
      setResolvedRoom
    }),
    [authEmail, authName, isInitialBootstrap, refresh, setResolvedRoom, setResolvedUser, state, userId]
  );

  return <SessionBootstrapContext.Provider value={value}>{children}</SessionBootstrapContext.Provider>;
}

export function useSessionBootstrap() {
  const value = useContext(SessionBootstrapContext);
  if (!value) throw new Error('useSessionBootstrap must be used inside SessionBootstrapProvider.');
  return value;
}
