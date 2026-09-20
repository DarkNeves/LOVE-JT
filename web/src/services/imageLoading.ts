export type ImageLoadPriority = 'high' | 'normal' | 'low';

const MAX_READY_SOURCES = 256;
const MAX_CONCURRENT_PRELOADS = 2;
const readySources = new Map<string, true>();

type PreloadTask = {
  source: string;
  priority: ImageLoadPriority;
  started: boolean;
  image: HTMLImageElement | null;
  promise: Promise<boolean>;
  start: () => void;
};

const preloadTasks = new Map<string, PreloadTask>();
const decodeRequests = new Map<string, Promise<boolean>>();
const preloadQueue: PreloadTask[] = [];
let activePreloads = 0;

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

export async function decodeImageElement(image: HTMLImageElement, source = image.currentSrc || image.src) {
  if (!source || image.naturalWidth <= 0) return false;
  if (isImageReady(source)) return true;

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

export function preloadImage(source: string, priority: ImageLoadPriority = 'normal') {
  if (!source) return Promise.resolve(false);
  if (isImageReady(source)) return Promise.resolve(true);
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
      image.decoding = 'async';
      image.fetchPriority = imageFetchPriority(task.priority);

      const finish = (loaded: boolean) => {
        if (settled) return;
        settled = true;
        if (loaded) rememberReadySource(source);
        preloadTasks.delete(source);
        task.image = null;
        activePreloads -= 1;
        resolveRequest(loaded);
        runQueuedPreloads();
      };

      image.onload = () => {
        const complete = () => finish(image.naturalWidth > 0);
        if (typeof image.decode === 'function') void image.decode().catch(() => undefined).then(complete);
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
