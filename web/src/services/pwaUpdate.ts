import { APP_BUILD_ID, APP_VERSION, fetchPublishedAppBuildOnce } from '../config/appVersion';

export { APP_BUILD_ID, APP_VERSION };
export const PWA_UPDATE_ERROR = 'Não foi possível atualizar agora. Tente novamente mais tarde.';

const UPDATE_WAIT_MS = 25_000;
const BUILD_MESSAGE_WAIT_MS = 3000;
const UPDATE_BUILD_KEY = 'love-jt-updating-to-build';
let reloadRequested = false;
let noticeDismissed = false;
let updateInFlight: Promise<void> | null = null;
let registrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

function updatingToBuild() {
  try { return window.sessionStorage.getItem(UPDATE_BUILD_KEY); }
  catch { return null; }
}

export async function resolvePendingPwaBuild() {
  if (updatingToBuild() === APP_BUILD_ID) {
    try { window.sessionStorage.removeItem(UPDATE_BUILD_KEY); } catch { /* Optional storage. */ }
  }
  const published = await fetchPublishedAppBuildOnce();
  return published && published.buildId !== APP_BUILD_ID ? published : null;
}

export function dismissPwaUpdateNotice() { noticeDismissed = true; }
export function isPwaUpdateNoticeDismissed() { return noticeDismissed; }

export function registerPwaOnce(retry = false) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return Promise.resolve(null);
  if (!registrationPromise || retry) {
    registrationPromise = navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
      updateViaCache: 'none'
    }).catch(() => null);
  }
  return registrationPromise;
}

export function reloadPwaOnce(targetBuildId = APP_BUILD_ID) {
  if (reloadRequested) return;
  // A reload that still delivered the same old bundle cannot repeatedly reload
  // toward the same target in this tab. A normal reload can finish that update.
  if (targetBuildId !== APP_BUILD_ID && updatingToBuild() === targetBuildId) throw new Error(PWA_UPDATE_ERROR);
  try {
    if (targetBuildId !== APP_BUILD_ID) window.sessionStorage.setItem(UPDATE_BUILD_KEY, targetBuildId);
  } catch { /* Restricted storage still has the per-document reload guard. */ }
  reloadRequested = true;
  window.location.reload();
}

function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new Error(PWA_UPDATE_ERROR));
    if (signal.aborted) {
      void operation.catch(() => undefined);
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function workerBuildId(worker: ServiceWorker, signal: AbortSignal) {
  return new Promise<string | null>((resolve) => {
    if (signal.aborted || typeof MessageChannel === 'undefined') { resolve(null); return; }
    const channel = new MessageChannel();
    let timeout = 0;
    let settled = false;
    const finish = (buildId: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', onAbort);
      channel.port1.onmessage = null;
      channel.port1.close();
      channel.port2.close();
      resolve(buildId);
    };
    const onAbort = () => finish(null);
    signal.addEventListener('abort', onAbort, { once: true });
    channel.port1.onmessage = (event: MessageEvent) => {
      finish(typeof event.data?.buildId === 'string' ? event.data.buildId : null);
    };
    timeout = window.setTimeout(() => finish(null), BUILD_MESSAGE_WAIT_MS);
    try { worker.postMessage({ type: 'GET_APP_BUILD_ID' }, [channel.port2]); }
    catch { finish(null); }
  });
}

function waitForMatchingWorker(registration: ServiceWorkerRegistration, targetBuildId: string | undefined, signal: AbortSignal) {
  return new Promise<{ worker: ServiceWorker; buildId: string }>((resolve, reject) => {
    let settled = false;
    let installing: ServiceWorker | null = null;
    const queried = new Set<ServiceWorker>();
    const cleanup = () => {
      registration.removeEventListener('updatefound', onUpdateFound);
      installing?.removeEventListener('statechange', checkWorkers);
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(PWA_UPDATE_ERROR));
    };
    const checkWorkers = () => {
      // Existing explicit callers without a boot target can apply the latest
      // ready worker, while a pending installation must finish before reload.
      const candidates = !targetBuildId && (registration.waiting || registration.installing)
        ? [registration.waiting]
        : [registration.waiting, registration.active];
      for (const worker of candidates) {
        if (!worker || worker.state === 'redundant' || queried.has(worker)) continue;
        queried.add(worker);
        void workerBuildId(worker, signal).then((buildId) => {
          if (settled || signal.aborted || worker.state === 'redundant' || !buildId
            || (targetBuildId && buildId !== targetBuildId)) return;
          settled = true;
          cleanup();
          resolve({ worker, buildId });
        });
      }
    };
    const onUpdateFound = () => {
      installing?.removeEventListener('statechange', checkWorkers);
      installing = registration.installing;
      installing?.addEventListener('statechange', checkWorkers);
      checkWorkers();
    };
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener('abort', onAbort, { once: true });
    registration.addEventListener('updatefound', onUpdateFound);
    onUpdateFound();
  });
}

function activateWorker(worker: ServiceWorker, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      navigator.serviceWorker.removeEventListener('controllerchange', checkController);
      worker.removeEventListener('statechange', checkController);
      if (error) reject(error); else resolve();
    };
    const onAbort = () => finish(new Error(PWA_UPDATE_ERROR));
    const checkController = () => {
      if (worker.state === 'redundant') finish(new Error(PWA_UPDATE_ERROR));
      else if (worker.state === 'activated' && navigator.serviceWorker.controller === worker) finish();
    };
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener('abort', onAbort, { once: true });
    navigator.serviceWorker.addEventListener('controllerchange', checkController);
    worker.addEventListener('statechange', checkController);
    checkController();
    if (!settled && worker.state === 'installed') {
      try { worker.postMessage({ type: 'SKIP_WAITING' }); }
      catch { finish(new Error(PWA_UPDATE_ERROR)); }
    }
  });
}

async function performPwaUpdate(requestedBuildId?: string) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), UPDATE_WAIT_MS);
  try {
    if (requestedBuildId && requestedBuildId !== APP_BUILD_ID && updatingToBuild() === requestedBuildId) throw new Error(PWA_UPDATE_ERROR);
    if (!('serviceWorker' in navigator)) {
      reloadPwaOnce(requestedBuildId);
      return;
    }
    let registration = await abortable(registerPwaOnce(), controller.signal);
    if (!registration) registration = await abortable(registerPwaOnce(true), controller.signal);
    if (!registration) throw new Error(PWA_UPDATE_ERROR);
    // Listen before update(), including a worker already installing at boot.
    const workerReady = requestedBuildId ? waitForMatchingWorker(registration, requestedBuildId, controller.signal) : null;
    void workerReady?.catch(() => undefined);
    await abortable(registration.update(), controller.signal);
    const candidate = await (workerReady ?? waitForMatchingWorker(registration, undefined, controller.signal));
    await activateWorker(candidate.worker, controller.signal);
    if (controller.signal.aborted) throw new Error(PWA_UPDATE_ERROR);
    reloadPwaOnce(candidate.buildId);
  } finally {
    window.clearTimeout(timeout);
    controller.abort(); // Cleans up outstanding listeners and message ports.
  }
}

export function updatePwaAndReload(targetBuildId?: string) {
  if (reloadRequested) return Promise.resolve();
  if (!updateInFlight) updateInFlight = performPwaUpdate(targetBuildId).finally(() => { updateInFlight = null; });
  return updateInFlight;
}
