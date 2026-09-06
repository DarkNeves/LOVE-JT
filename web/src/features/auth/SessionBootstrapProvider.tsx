import { useAuth, useUser } from '@clerk/clerk-react';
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

export type BootstrapStatus =
  | 'clerk-loading'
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
  clerkEmail: string;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  setResolvedUser: (user: AppUser) => void;
  setResolvedRoom: (room: Room | null) => void;
}

const initialState: BootstrapState = {
  status: 'clerk-loading',
  user: null,
  room: null,
  partner: null,
  error: null
};

const SessionBootstrapContext = createContext<SessionBootstrapValue | null>(null);

export function hasCompleteProfile(user: AppUser | null) {
  return Boolean(
    user?.username?.trim() &&
      user.birthdate?.trim() &&
      !Number.isNaN(new Date(user.birthdate).getTime())
  );
}

export function SessionBootstrapProvider({ children }: PropsWithChildren) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { user: clerkUser } = useUser();
  const { users, rooms } = useAppServices();
  const [state, setState] = useState<BootstrapState>(initialState);
  const requestIdRef = useRef(0);

  const clerkEmail =
    clerkUser?.primaryEmailAddress?.emailAddress ?? clerkUser?.emailAddresses[0]?.emailAddress ?? '';

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const requestId = ++requestIdRef.current;
    if (!isLoaded) {
      setState(initialState);
      return;
    }
    if (!isSignedIn || !userId) {
      setState({ status: 'signed-out', user: null, room: null, partner: null, error: null });
      return;
    }

    if (!options?.silent) {
      setState((current) => ({ ...current, status: 'loading', error: null }));
    }
    try {
      const appUser = await users.get(userId);
      if (requestId !== requestIdRef.current) return;
      if (!hasCompleteProfile(appUser)) {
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
        setState({ status: 'needs-room', user: appUser, room, partner: null, error: null });
        return;
      }

      const partnerId = getPartnerId(room, userId);
      const partner = partnerId ? await users.get(partnerId).catch(() => null) : null;
      if (requestId !== requestIdRef.current) return;
      setState({ status: 'ready', user: appUser, room, partner, error: null });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (options?.silent) return;
      setState((current) => ({
        ...current,
        status: 'error',
        error: error instanceof Error ? error.message : 'Não foi possível preparar o Love JT.'
      }));
    }
  }, [isLoaded, isSignedIn, rooms, userId, users]);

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
    if (!isSignedIn || !['ready', 'needs-room'].includes(state.status)) return;
    const revalidateOnFocus = () => void refresh({ silent: true });
    window.addEventListener('focus', revalidateOnFocus);
    return () => window.removeEventListener('focus', revalidateOnFocus);
  }, [isSignedIn, refresh, state.status]);

  const value = useMemo<SessionBootstrapValue>(
    () => ({
      ...state,
      userId: userId ?? null,
      clerkEmail,
      refresh,
      setResolvedUser,
      setResolvedRoom
    }),
    [clerkEmail, refresh, setResolvedRoom, setResolvedUser, state, userId]
  );

  return <SessionBootstrapContext.Provider value={value}>{children}</SessionBootstrapContext.Provider>;
}

export function useSessionBootstrap() {
  const value = useContext(SessionBootstrapContext);
  if (!value) throw new Error('useSessionBootstrap must be used inside SessionBootstrapProvider.');
  return value;
}
