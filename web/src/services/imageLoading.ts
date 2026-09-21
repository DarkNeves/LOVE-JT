export type ImageLoadPriority = 'high' | 'normal' | 'low';

const MAX_READY_SOURCES = 256;
const MAX_CONCURRENT_PRELOADS = 2;
const IOS_IMAGE_TIMEOUT_MS = 15_000;
const readySources = new Map<string, true>();

/**
 * Mark a URL as ready/decoded immediately.
 * Use when a browser `<img>` has already loaded the source (e.g. in a feed card)
 * so PhotoViewer can reuse it without going through the preload pipeline.
 */
export function markImageReady(source: string) {
  if (source) rememberReadySource(source);
}

type PreloadTask = {
  source: string;
  priority: ImageLoadPriority;
  started: boolean;
  image: HTMLImageElement | null;
  promise: Promise<boolean>;
  start: () => void;
};

const preloadTasks = new Map<string, PreloadTask>();
const iosImmediateTasks = new Map<string, Promise<boolean>>();
const decodeRequests = new Map<string, Promise<boolean>>();
const preloadQueue: PreloadTask[] = [];
let activePreloads = 0;

export function isIOSWebKitImageEnvironment() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function priorityRank(priority: ImageLoadPriority) {
  return priority === 'high' ? 2 : priority === 'normal' ? 1 : 0;
}

function imageFetchPriority(priority: ImageLoadPriority) {
  return priority === 'high' ? 'high' : priority === 'low' ? 'low' : 'auto';
}

function enqueuePreload(task: PreloadTask) {
  const insertionIndex = preloadQueue.findIndex((queued) => priorityRank(queued.priority) < priorityRank(task.priority));
  if (insertionIndex < 0) preloadQueue.push(task);
  else preloadQueue.splice(insertionIndex, 0, task);
}

function rememberReadySource(source: string) {
  readySources.delete(source);
  readySources.set(source, true);
  if (readySources.size <= MAX_READY_SOURCES) return;
  const oldestSource = readySources.keys().next().value as string | undefined;
  if (oldestSource) readySources.delete(oldestSource);
}

function runQueuedPreloads() {
  while (activePreloads < MAX_CONCURRENT_PRELOADS && preloadQueue.length > 0) {
    preloadQueue.shift()?.start();
  }
}

export function isImageReady(source?: string | null) {
  if (!source || !readySources.has(source)) return false;
  rememberReadySource(source);
  return true;
}

/**
 * If the source has an existing preload task that hasn't started yet,
 * start it immediately—bypassing the concurrency limit—so the active
 * image the user is looking at right now is never blocked behind queued
 * background preloads.  If the task already started, promote its priority.
 */
export function promotePreloadTask(source: string) {
  const task = preloadTasks.get(source);
  if (!task) return;
  if (task.started) {
    if (task.priority !== 'high' && task.image) {
      task.priority = 'high';
      task.image.fetchPriority = 'high';
    }
    return;
  }
  // Remove from queue and start immediately, even if at concurrency limit.
  const queueIndex = preloadQueue.indexOf(task);
  if (queueIndex >= 0) preloadQueue.splice(queueIndex, 1);
  task.priority = 'high';
  task.start();
}

function proportionalCloudinarySourceKey(source: string) {
  const match = source.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)c_limit,[^/]+\/(.+)$/);
  return match ? `${match[1]}${match[2]}` : null;
}

export function firstReadyImageSource(sources: Array<string | null | undefined>) {
  for (const source of sources) {
    if (!source) continue;
    if (isImageReady(source)) return source;
    const sourceKey = proportionalCloudinarySourceKey(source);
    if (!sourceKey) continue;
    const readyEntries = [...readySources.keys()];
    for (let index = readyEntries.length - 1; index >= 0; index -= 1) {
      const readySource = readyEntries[index];
      if (readySource && proportionalCloudinarySourceKey(readySource) === sourceKey) {
        rememberReadySource(readySource);
        return readySource;
      }
    }
  }
  return null;
}

export async function decodeImageElement(image: HTMLImageElement, source = image.currentSrc || image.src): Promise<boolean> {
  if (!source || image.naturalWidth <= 0) return Promise.resolve(false);
  if (isImageReady(source)) return Promise.resolve(true);

  if (isIOSWebKitImageEnvironment()) {
    // iOS/Safari: do not gate on decode(). If the image has valid
    // dimensions after onLoad, it is renderable — mark it ready
    // synchronously so callers can see the result within the same
    // microtask when possible.
    const loaded = image.naturalHeight > 0;
    if (loaded) rememberReadySource(source);
    return Promise.resolve(loaded);
  }

  // On non-iOS: only await a *started* preload.  If the task is queued
  // but hasn't started, do not block — proceed to a fresh decode below.
  const pending = preloadTasks.get(source);
  if (pending?.started && await pending.promise) return true;

  const pendingDecode = decodeRequests.get(source);
  if (pendingDecode && await pendingDecode) return true;

  const request: Promise<boolean> = (async () => {
    try {
      if (typeof image.decode === 'function') await image.decode();
    } catch {
      // A successful load is still usable when WebKit rejects decode().
    }

    if (image.naturalWidth <= 0) return false;
    rememberReadySource(source);
    return true;
  })().finally(() => {
    if (decodeRequests.get(source) === request) decodeRequests.delete(source);
  });
  decodeRequests.set(source, request);
  return request;
}

function loadIOSImageImmediately(source: string) {
  if (isImageReady(source)) return Promise.resolve(true);
  const existing = iosImmediateTasks.get(source);
  if (existing) return existing;

  const request = new Promise<boolean>((resolve) => {
    const image = new Image();
    let settled = false;
    let timeout = 0;
    const finish = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (loaded) rememberReadySource(source);
      image.onload = null;
      image.onerror = null;
      if (!loaded) image.src = '';
      resolve(loaded);
    };
    timeout = window.setTimeout(() => finish(false), IOS_IMAGE_TIMEOUT_MS);
    image.decoding = 'async';
    image.loading = 'eager';
    image.fetchPriority = 'high';
    image.onload = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0);
    image.onerror = () => finish(false);
    image.src = source;
  }).finally(() => {
    if (iosImmediateTasks.get(source) === request) iosImmediateTasks.delete(source);
  });
  iosImmediateTasks.set(source, request);
  return request;
}

export function preloadImage(source: string, priority: ImageLoadPriority = 'normal') {
  if (!source) return Promise.resolve(false);
  if (isImageReady(source)) return Promise.resolve(true);
  if (priority === 'high' && isIOSWebKitImageEnvironment()) return loadIOSImageImmediately(source);
  const pending = preloadTasks.get(source);
  if (pending) {
    if (priorityRank(priority) > priorityRank(pending.priority)) {
      pending.priority = priority;
      if (pending.image) pending.image.fetchPriority = imageFetchPriority(priority);
      if (!pending.started) {
        const queueIndex = preloadQueue.indexOf(pending);
        if (queueIndex >= 0) preloadQueue.splice(queueIndex, 1);
        enqueuePreload(pending);
        runQueuedPreloads();
      }
    }
    return pending.promise;
  }

  let resolveRequest: (loaded: boolean) => void = () => undefined;
  const request = new Promise<boolean>((resolve) => {
    resolveRequest = resolve;
  });
  const task: PreloadTask = {
    source,
    priority,
    started: false,
    image: null,
    promise: request,
    start: () => {
      if (task.started) return;
      task.started = true;
      if (isImageReady(source)) {
        preloadTasks.delete(source);
        resolveRequest(true);
        runQueuedPreloads();
        return;
      }

      activePreloads += 1;
      const image = new Image();
      task.image = image;
      let settled = false;
      const iosWebKit = isIOSWebKitImageEnvironment();
      let timeout = 0;
      image.decoding = 'async';
      image.fetchPriority = imageFetchPriority(task.priority);

      const finish = (loaded: boolean) => {
        if (settled) return;
        settled = true;
        if (timeout) window.clearTimeout(timeout);
        if (loaded) rememberReadySource(source);
        preloadTasks.delete(source);
        task.image = null;
        activePreloads -= 1;
        image.onload = null;
        image.onerror = null;
        if (!loaded && iosWebKit) image.src = '';
        resolveRequest(loaded);
        runQueuedPreloads();
      };
      if (iosWebKit) timeout = window.setTimeout(() => finish(false), IOS_IMAGE_TIMEOUT_MS);

      image.onload = () => {
        const complete = () => finish(image.naturalWidth > 0 && (!iosWebKit || image.naturalHeight > 0));
        if (iosWebKit) complete();
        else if (typeof image.decode === 'function') void image.decode().catch(() => undefined).then(complete);
        else complete();
      };
      image.onerror = () => finish(false);
      image.src = source;
    }
  };

  preloadTasks.set(source, task);
  enqueuePreload(task);
  runQueuedPreloads();
  return request;
}
