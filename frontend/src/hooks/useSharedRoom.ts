import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-expo';
import { useIsFocused } from '@react-navigation/native';

import { FetchRoomResponse } from '@/types/rooms';
import {
  getResolvedPostAuthRoom,
  isValidPairedRoom,
  refreshSharedRoom,
  resolveSharedRoom,
  subscribeResolvedPostAuthRoom,
} from '@/utils/postAuthRouting';

export type SharedRoomStatus = 'loading' | 'ready' | 'unavailable' | 'error';

interface SharedRoomState {
  room: FetchRoomResponse | null;
  status: SharedRoomStatus;
  error: string | null;
}

function getInitialState(userId: string | null | undefined): SharedRoomState {
  if (!userId) return { room: null, status: 'loading', error: null };
  const cachedRoom = getResolvedPostAuthRoom(userId);
  return isValidPairedRoom(cachedRoom, userId)
    ? { room: cachedRoom, status: 'ready', error: null }
    : { room: null, status: 'loading', error: null };
}

export function useSharedRoom() {
  const { isLoaded, userId } = useAuth();
  const isFocused = useIsFocused();
  const [state, setState] = useState<SharedRoomState>(() => getInitialState(userId));

  useEffect(() => {
    if (!userId) return;

    return subscribeResolvedPostAuthRoom(userId, (room) => {
      setState(
        isValidPairedRoom(room, userId)
          ? { room, status: 'ready', error: null }
          : { room: null, status: 'unavailable', error: null },
      );
    });
  }, [userId]);

  useEffect(() => {
    let isActive = true;

    if (!isLoaded) {
      setState({ room: null, status: 'loading', error: null });
      return () => {
        isActive = false;
      };
    }

    if (!userId) {
      setState({ room: null, status: 'error', error: 'Sign in to access your shared room.' });
      return () => {
        isActive = false;
      };
    }

    const cachedRoom = getResolvedPostAuthRoom(userId);
    if (isValidPairedRoom(cachedRoom, userId)) {
      setState({ room: cachedRoom, status: 'ready', error: null });
    }

    if (!isFocused && isValidPairedRoom(cachedRoom, userId)) {
      return () => {
        isActive = false;
      };
    }

    if (!isValidPairedRoom(cachedRoom, userId)) {
      setState({ room: null, status: 'loading', error: null });
    }

    const roomRequest = isFocused ? refreshSharedRoom(userId) : resolveSharedRoom(userId);
    void roomRequest
      .then((room) => {
        if (!isActive) return;
        setState(
          room
            ? { room, status: 'ready', error: null }
            : { room: null, status: 'unavailable', error: null },
        );
      })
      .catch((error) => {
        if (!isActive) return;
        setState({
          room: null,
          status: 'error',
          error: error instanceof Error ? error.message : 'Unable to resolve the shared room.',
        });
      });

    return () => {
      isActive = false;
    };
  }, [isFocused, isLoaded, userId]);

  return {
    ...state,
    roomId: state.room?.room_id ?? null,
    isLoading: state.status === 'loading',
  };
}
