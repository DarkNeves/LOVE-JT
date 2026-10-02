import { APP_VERSION, fetchDeployedAppVersion } from '../config/appVersion';

export { APP_VERSION };

export async function resolvePendingPwaVersion() {
  return fetchDeployedAppVersion();
}

const UPDATE_WAIT_MS = 4_000;
const ACTIVATE_WAIT_MS = 2_500;
let reloadRequested = false;
let updateInFlight: Promise<void> | null = null;

export function reloadPwaOnce() {
  if (reloadRequested) return;
  reloadRequested = true;
  window.location.reload();
}

function waitForWaitingWorker(registration: ServiceWorkerRegistration) {
  return new Promise<ServiceWorker | null>((resolve) => {
    let settled = false;
    let installing: ServiceWorker | null = null;
    let timeout = 0;
    const finish = (worker: ServiceWorker | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      registration.removeEventListener('updatefound', onUpdateFound);
      installing?.removeEventListener('statechange', onStateChange);
      resolve(worker);
    };
    const onStateChange = () => {
      if (registration.waiting) finish(registration.waiting);
      else if (installing?.state === 'activated') finish(installing);
      else if (installing?.state === 'redundant') finish(null);
    };
    const onUpdateFound = () => {
      installing?.removeEventListener('statechange', onStateChange);
      installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', onStateChange);
      onStateChange();
    };
    registration.addEventListener('updatefound', onUpdateFound);
    timeout = window.setTimeout(() => finish(registration.waiting), UPDATE_WAIT_MS);
    if (registration.waiting) finish(registration.waiting);
    else onUpdateFound();
  });
}

async function performPwaUpdate() {
  if (!('serviceWorker' in navigator)) {
    reloadPwaOnce();
    return;
  }

  let controllerChanged = false;
  let resolveControllerChange: () => void = () => undefined;
  const controllerChange = new Promise<void>((resolve) => { resolveControllerChange = resolve; });
  const onControllerChange = () => {
    controllerChanged = true;
    resolveControllerChange();
  };
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });
  let activationTimer = 0;

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const waitingWorkers = registrations.map(waitForWaitingWorker);
    await Promise.allSettled(registrations.map((registration) => registration.update()));
    const workers = await Promise.all(waitingWorkers);
    const latestWorker = registrations.find((registration) => registration.waiting)?.waiting
      ?? workers.find((worker): worker is ServiceWorker => Boolean(worker));

    if (latestWorker) latestWorker.postMessage({ type: 'SKIP_WAITING' });
    if (latestWorker && !controllerChanged) {
      await Promise.race([
        controllerChange,
        new Promise<void>((resolve) => { activationTimer = window.setTimeout(resolve, ACTIVATE_WAIT_MS); })
      ]);
    }
  } finally {
    window.clearTimeout(activationTimer);
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    reloadPwaOnce();
  }
}

export function updatePwaAndReload() {
  if (!updateInFlight) updateInFlight = performPwaUpdate().finally(() => { updateInFlight = null; });
  return updateInFlight;
}
