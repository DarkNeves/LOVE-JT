type AvailabilityListener = () => void;

const listenersByRoom = new Map<string, Set<AvailabilityListener>>();

export function subscribeToAvailabilityInvalidation(
  roomId: string,
  listener: AvailabilityListener
) {
  const listeners = listenersByRoom.get(roomId) ?? new Set<AvailabilityListener>();
  listeners.add(listener);
  listenersByRoom.set(roomId, listeners);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) listenersByRoom.delete(roomId);
  };
}

/** Emits only an opaque room-scoped invalidation; event data never enters this channel. */
export function publishAvailabilityInvalidation(roomId: string) {
  for (const listener of listenersByRoom.get(roomId) ?? []) listener();
}
