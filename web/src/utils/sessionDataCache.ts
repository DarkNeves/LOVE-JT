interface CacheEntry<T> {
  value?: T;
  hasValue: boolean;
  request?: Promise<T>;
}

const cache = new Map<string, CacheEntry<unknown>>();

export function readSessionData<T>(key: string) {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  return entry?.hasValue ? { hit: true as const, value: entry.value as T } : { hit: false as const };
}

export function writeSessionData<T>(key: string, value: T) {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  cache.set(key, { ...entry, value, hasValue: true });
}

export function clearSessionDataByPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export function loadSessionData<T>(key: string, loader: () => Promise<T>, force = false) {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (entry?.request) return entry.request;
  if (!force && entry?.hasValue) return Promise.resolve(entry.value as T);

  const request = loader()
    .then((value) => {
      const current = cache.get(key) as CacheEntry<T> | undefined;
      if (current?.request === request) {
        cache.set(key, { ...current, value, hasValue: true });
      }
      return value;
    })
    .finally(() => {
      const current = cache.get(key) as CacheEntry<T> | undefined;
      if (current?.request === request) delete current.request;
    });

  cache.set(key, { ...entry, hasValue: entry?.hasValue ?? false, request });
  return request;
}
