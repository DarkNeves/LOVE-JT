import { fetchRoomIfExists } from '@/apis/room';
import { fetchUserIfExists } from '@/apis/user';
import { FetchRoomResponse } from '@/types/rooms';
import { FetchedUserResponse } from '@/types/users';

export type PostAuthDestination =
  | '/(onboard)/onboarding-flow'
  | '/(onboard)/join-room'
  | '/(tabs)/home';

// Session-scoped handoff for onboarding and shared screens. Startup refreshes it
// from the backend, and invalid or missing room values are refreshed before use.
let latestResolvedProfile: { userId: string; user: FetchedUserResponse | null } | undefined;
let latestResolvedRoom: { userId: string; room: FetchRoomResponse | null } | undefined;
let pendingRoomResolution:
  | { userId: string; promise: Promise<FetchRoomResponse | null> }
  | undefined;
let resolvedRoomRevision = 0;
const resolvedRoomListeners = new Set<
  (userId: string, room: FetchRoomResponse | null) => void
>();

export function getResolvedPostAuthProfile(userId: string): FetchedUserResponse | null | undefined {
  return latestResolvedProfile?.userId === userId ? latestResolvedProfile.user : undefined;
}

export function getResolvedPostAuthRoom(userId: string): FetchRoomResponse | null | undefined {
  return latestResolvedRoom?.userId === userId ? latestResolvedRoom.room : undefined;
}

export function setResolvedPostAuthRoom(
  userId: string,
  room: FetchRoomResponse | null,
): void {
  resolvedRoomRevision += 1;
  latestResolvedRoom = { userId, room };
  resolvedRoomListeners.forEach((listener) => listener(userId, room));
}

export function subscribeResolvedPostAuthRoom(
  userId: string,
  listener: (room: FetchRoomResponse | null) => void,
) {
  const cacheListener = (changedUserId: string, room: FetchRoomResponse | null) => {
    if (changedUserId === userId) listener(room);
  };
  resolvedRoomListeners.add(cacheListener);
  return () => {
    resolvedRoomListeners.delete(cacheListener);
  };
}

export function isValidPairedRoom(
  room: FetchRoomResponse | null | undefined,
  userId: string,
): room is FetchRoomResponse {
  if (!room?.room_id || !room.filled) return false;
  const members = [room.user_1, room.user_2].filter(Boolean);
  return members.length === 2 && members.includes(userId);
}

async function refreshResolvedRoom(userId: string): Promise<FetchRoomResponse | null> {
  if (pendingRoomResolution?.userId === userId) return pendingRoomResolution.promise;

  const requestRevision = resolvedRoomRevision;
  const promise = fetchRoomIfExists({ user_id: userId }).then((room) => {
    if (requestRevision !== resolvedRoomRevision) {
      return getResolvedPostAuthRoom(userId) ?? room;
    }
    setResolvedPostAuthRoom(userId, room);
    return room;
  });
  pendingRoomResolution = { userId, promise };

  try {
    return await promise;
  } finally {
    if (pendingRoomResolution?.promise === promise) pendingRoomResolution = undefined;
  }
}

export async function resolveSharedRoom(userId: string): Promise<FetchRoomResponse | null> {
  const cachedRoom = getResolvedPostAuthRoom(userId);
  if (isValidPairedRoom(cachedRoom, userId)) return cachedRoom;

  const refreshedRoom = await refreshResolvedRoom(userId);
  return isValidPairedRoom(refreshedRoom, userId) ? refreshedRoom : null;
}

export async function refreshSharedRoom(userId: string): Promise<FetchRoomResponse | null> {
  const refreshedRoom = await refreshResolvedRoom(userId);
  return isValidPairedRoom(refreshedRoom, userId) ? refreshedRoom : null;
}

function hasValidDate(value?: string) {
  if (!value?.trim()) return false;
  return !Number.isNaN(new Date(value).getTime());
}

export function isOnboardingComplete(user: FetchedUserResponse | null): boolean {
  return Boolean(user?.username?.trim() && hasValidDate(user.birthdate));
}

export async function resolvePostAuthDestination(
  userId: string,
  persistedUser?: FetchedUserResponse | null,
): Promise<PostAuthDestination> {
  const user = persistedUser === undefined ? await fetchUserIfExists(userId) : persistedUser;
  latestResolvedProfile = { userId, user };
  resolvedRoomRevision += 1;
  latestResolvedRoom = undefined;

  if (!isOnboardingComplete(user)) {
    return '/(onboard)/onboarding-flow';
  }

  const room = await refreshResolvedRoom(userId);
  const hasValidPairedRoom = isValidPairedRoom(room, userId);

  return hasValidPairedRoom ? '/(tabs)/home' : '/(onboard)/join-room';
}
