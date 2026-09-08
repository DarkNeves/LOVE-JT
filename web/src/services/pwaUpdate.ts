const UPDATE_WAIT_MS = 4_000;
const ACTIVATE_WAIT_MS = 2_500;

function wait(timeout: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, timeout));
}

function waitForWaitingWorker(registration: ServiceWorkerRegistration) {
  return new Promise<ServiceWorker | null>((resolve) => {
    let settled = false;
    let installing: ServiceWorker | null = null;
    const finish = (worker: ServiceWorker | null) => {
      if (settled) return;
      settled = true;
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
      installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', onStateChange);
      onStateChange();
    };
    registration.addEventListener('updatefound', onUpdateFound);
    if (registration.waiting) finish(registration.waiting);
    window.setTimeout(() => finish(registration.waiting), UPDATE_WAIT_MS);
  });
}

export async function updatePwaAndReload() {
  if (!('serviceWorker' in navigator)) {
    window.location.reload();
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

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const waitingWorkers = registrations.map(waitForWaitingWorker);
    await Promise.allSettled(registrations.map((registration) => registration.update()));
    const workers = await Promise.all(waitingWorkers);
    const latestWorker = registrations.find((registration) => registration.waiting)?.waiting
      ?? workers.find((worker): worker is ServiceWorker => Boolean(worker));

    if (latestWorker) latestWorker.postMessage({ type: 'SKIP_WAITING' });
    if (latestWorker && !controllerChanged) {
      await Promise.race([controllerChange, wait(ACTIVATE_WAIT_MS)]);
    }
  } finally {
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    window.location.reload();
  }
}
