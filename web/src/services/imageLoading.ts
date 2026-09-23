export type ImageLoadPriority = 'high' | 'normal' | 'low';

const MAX_READY_SOURCES = 256;
const MAX_CONCURRENT_PRELOADS = 2;
const IMAGE_PRELOAD_TIMEOUT_MS = 15_000;
const readySources = new Map<string, true>();
const retainedSources = new Map<string, number>();

/**
 * Mark a URL as known renderable immediately.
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
  owners: Set<symbol>;
  hasUnownedConsumer: boolean;
  promise: Promise<boolean>;
  start: () => void;
  cancel: () => void;
};

const preloadTasks = new Map<string, PreloadTask>();
const preloadQueue: PreloadTask[] = [];
let activePreloads = 0;

export function isIOSWebKitImageEnvironment() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function normalizedImageSource(source: string) {
  if (!source || typeof document === 'undefined') return source;
  try {
    return new URL(source, document.baseURI).href;
  } catch {
    return source;
  }
}

export function imageElementMatchesSource(image: HTMLImageElement, source: string) {
  const expectedSource = normalizedImageSource(source);
  if (!expectedSource) return false;
  const elementSource = image.currentSrc || image.src;
  return Boolean(elementSource) && normalizedImageSource(elementSource) === expectedSource;
}

export function isImageElementRenderable(
  image: HTMLImageElement,
  source = image.currentSrc || image.src
) {
  return Boolean(
    source
    && image.complete
    && image.naturalWidth > 0
    && image.naturalHeight > 0
    && imageElementMatchesSource(image, source)
  );
}

function priorityRank(priority: ImageLoadPriority) {
  return priority === 'high' ? 2 : priority === 'normal' ? 1 : 0;
}

function imageFetchPriority(priority: ImageLoadPriority) {
  return priority === 'high' ? 'high' : priority === 'low' ? 'low' : 'auto';
}

function enqueuePreload(task: PreloadTask, aheadOfSamePriority = false) {
  const taskRank = priorityRank(task.priority);
  const insertionIndex = preloadQueue.findIndex((queued) => {
    const queuedRank = priorityRank(queued.priority);
    return queuedRank < taskRank || (aheadOfSamePriority && queuedRank === taskRank);
  });
  if (insertionIndex < 0) preloadQueue.push(task);
  else preloadQueue.splice(insertionIndex, 0, task);
}

function trimReadySources() {
  while (readySources.size > MAX_READY_SOURCES) {
    let removableSource: string | undefined;
    for (const source of readySources.keys()) {
      if (retainedSources.has(source)) continue;
      removableSource = source;
      break;
    }
    if (!removableSource) return;
    readySources.delete(removableSource);
  }
}

function rememberReadySource(source: string) {
  readySources.delete(source);
  readySources.set(source, true);
  trimReadySources();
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
 * Protect the viewer's small active working set from metadata eviction.
 * This retains URL readiness only; the browser remains responsible for bytes.
 */
export function retainImageSources(sources: Array<string | null | undefined>) {
  const retained = [...new Set(sources.filter((source): source is string => Boolean(source)))];
  retained.forEach((source) => retainedSources.set(source, (retainedSources.get(source) ?? 0) + 1));
  let released = false;
  return () => {
    if (released) return;
    released = true;
    retained.forEach((source) => {
      const count = retainedSources.get(source) ?? 0;
      if (count <= 1) retainedSources.delete(source);
      else retainedSources.set(source, count - 1);
    });
    // Defer trimming until React has installed the next current/adjacent
    // retention set, avoiding an eviction gap during slide reconciliation.
    if (readySources.size > MAX_READY_SOURCES) void Promise.resolve().then(trimReadySources);
  };
}

/**
 * If the source has an existing preload task that hasn't started yet,
 * move it to the front of the bounded queue. The visible `<img>` owns the
 * foreground request; detached preloads must not create an unbounded lane.
 */
export function promotePreloadTask(source: string, owner?: symbol) {
  const task = preloadTasks.get(source);
  if (!task) return;
  if (owner) task.owners.add(owner);
  else task.hasUnownedConsumer = true;
  if (task.started) {
    if (task.priority !== 'high' && task.image) {
      task.priority = 'high';
      task.image.fetchPriority = 'high';
    }
    return;
  }
  // Reinsert at the front priority without bypassing the concurrency cap.
  const queueIndex = preloadQueue.indexOf(task);
  if (queueIndex >= 0) preloadQueue.splice(queueIndex, 1);
  task.priority = 'high';
  enqueuePreload(task, true);
  runQueuedPreloads();
}

export function cancelImagePreload(source: string, owner: symbol) {
  const task = preloadTasks.get(source);
  if (!task || !task.owners.delete(owner)) return;
  if (task.owners.size > 0 || task.hasUnownedConsumer) return;
  task.cancel();
}

function proportionalCloudinarySourceKey(source: string) {
  const match = source.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)c_limit,[^/]+\/(.+)$/);
  return match ? `${match[1]}${match[2]}` : null;
}

export function firstReadyImageSource(
  sources: Array<string | null | undefined>,
  excludedSources: Array<string | null | undefined> = []
) {
  const excluded = new Set(excludedSources.filter((source): source is string => Boolean(source)));
  // Prefer an exact candidate before considering another proportional
  // Cloudinary variant. This prevents a ready viewer URL from masking an
  // actually loaded feed-sized fallback later in the candidate list.
  for (const source of sources) {
    if (source && !excluded.has(source) && isImageReady(source)) return source;
  }
  for (const source of sources) {
    if (!source) continue;
    const sourceKey = proportionalCloudinarySourceKey(source);
    if (!sourceKey) continue;
    const readyEntries = [...readySources.keys()];
    for (let index = readyEntries.length - 1; index >= 0; index -= 1) {
      const readySource = readyEntries[index];
      if (readySource && !excluded.has(readySource) && proportionalCloudinarySourceKey(readySource) === sourceKey) {
        rememberReadySource(readySource);
        return readySource;
      }
    }
  }
  return null;
}

export async function decodeImageElement(image: HTMLImageElement, source = image.currentSrc || image.src): Promise<boolean> {
  if (!isImageElementRenderable(image, source)) return false;

  // A successful load with natural dimensions is already safe to display.
  // Decode is only a best-effort warm-up and never the visibility gate.
  rememberReadySource(source);
  if (isIOSWebKitImageEnvironment() || typeof image.decode !== 'function') return true;
  try {
    await image.decode();
  } catch {
    // Browsers may reject decode() even though the loaded pixels are usable.
  }
  return isImageElementRenderable(image, source);
}

export function preloadImage(source: string, priority: ImageLoadPriority = 'normal', owner?: symbol) {
  if (!source) return Promise.resolve(false);
  if (isImageReady(source)) return Promise.resolve(true);
  const pending = preloadTasks.get(source);
  if (pending) {
    if (owner) pending.owners.add(owner);
    else pending.hasUnownedConsumer = true;
    if (priorityRank(priority) > priorityRank(pending.priority)) {
      pending.priority = priority;
      if (pending.image) pending.image.fetchPriority = imageFetchPriority(priority);
      if (!pending.started) {
        const queueIndex = preloadQueue.indexOf(pending);
        if (queueIndex >= 0) preloadQueue.splice(queueIndex, 1);
        enqueuePreload(pending, true);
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
    owners: new Set(owner ? [owner] : []),
    hasUnownedConsumer: !owner,
    promise: request,
    cancel: () => {
      const queueIndex = preloadQueue.indexOf(task);
      if (queueIndex >= 0) preloadQueue.splice(queueIndex, 1);
      if (preloadTasks.get(source) !== task) return;
      preloadTasks.delete(source);
      resolveRequest(false);
      runQueuedPreloads();
    },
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
        if (!loaded) image.src = '';
        resolveRequest(loaded);
        runQueuedPreloads();
      };
      task.cancel = () => finish(false);
      timeout = window.setTimeout(() => finish(false), IMAGE_PRELOAD_TIMEOUT_MS);

      image.onload = () => {
        finish(isImageElementRenderable(image, source));
      };
      image.onerror = () => finish(false);
      image.src = source;
    }
  };

  preloadTasks.set(source, task);
  enqueuePreload(task, priority === 'high');
  runQueuedPreloads();
  return request;
}
