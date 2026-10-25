interface CacheEntry<T> {
  value?: T;
  hasValue: boolean;
  request?: Promise<T>;
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
let contextEpoch = 0;
const FRESH_MS = 30_000;
const RETAIN_MS = 15 * 60_000;
const MAX_ENTRIES = 96;

export function isSessionDataAccessDenied(reason: unknown) {
  return reason instanceof Error && reason.name === 'ApiError' && 'status' in reason
    && (reason.status === 401 || reason.status === 403);
}

function touch(key: string, entry: CacheEntry<unknown>) {
  cache.delete(key);
  cache.set(key, entry);
  // Pending reads are bounded by their consumers, not evicted into duplicate GETs.
  for (const [oldKey, old] of cache) {
    if (cache.size <= MAX_ENTRIES) break;
    if (!old.request) cache.delete(oldKey);
  }
}

export function readSessionData<T>(key: string) {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (entry?.hasValue && Date.now() - entry.fetchedAt >= RETAIN_MS) {
    if (!entry.request) cache.delete(key);
    return { hit: false as const };
  }
  if (!entry?.hasValue) return { hit: false as const };
  touch(key, entry);
  return { hit: true as const, value: entry.value as T, stale: Date.now() - entry.fetchedAt >= FRESH_MS };
}

export function writeSessionData<T>(key: string, value: T) {
  // A confirmed mutation supersedes an older pending read of this key.
  touch(key, { value, hasValue: true, fetchedAt: Date.now() });
}

export function clearAllSessionData() { contextEpoch++; cache.clear(); }
export function sessionDataContextEpoch() { return contextEpoch; }

export function updateSessionDataByPrefix<T>(prefix: string, update: (value: T) => T) {
  for (const [key, entry] of cache) {
    if (!key.startsWith(prefix) || !entry.hasValue) continue;
    const value = update(entry.value as T);
    if (value !== entry.value) cache.set(key, { value, hasValue: true, fetchedAt: entry.fetchedAt });
  }
}

export function clearSessionDataByPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export function loadSessionData<T>(key: string, loader: () => Promise<T>, force = false): Promise<T> {
  const snapshot = readSessionData<T>(key);
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (entry?.request) return entry.request;
  if (!force && snapshot.hit && !snapshot.stale) return Promise.resolve(snapshot.value);

  const request: Promise<T> = loader()
    .then((value): T => {
      const current = cache.get(key) as CacheEntry<T> | undefined;
      if (current && current.request === request) {
        touch(key, { ...current, value, hasValue: true, fetchedAt: Date.now() });
        return value;
      }
      // Never return a response invalidated by logout/membership or a mutation.
      if (current?.hasValue) return current.value as T;
      throw new Error('Os dados mudaram durante a leitura. Tente novamente.');
    })
    .catch((reason: unknown) => {
      if (isSessionDataAccessDenied(reason) && cache.get(key)?.request === request) cache.delete(key);
      throw reason;
    })
    .finally(() => {
      const current = cache.get(key) as CacheEntry<T> | undefined;
      if (current && current.request === request) delete current.request;
    });

  touch(key, { ...entry, hasValue: entry?.hasValue ?? false, fetchedAt: entry?.fetchedAt ?? 0, request });
  return request;
}
