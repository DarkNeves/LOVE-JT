export const APP_VERSION = import.meta.env.VITE_APP_VERSION;
export const APP_BUILD_ID = import.meta.env.VITE_APP_BUILD_ID;

export interface AppBuildManifest {
  version: string;
  buildId: string;
}

let publishedBuildPromise: Promise<AppBuildManifest | null> | null = null;

async function fetchPublishedBuild() {
  const versionUrl = new URL(`${import.meta.env.BASE_URL}version.json`, window.location.origin);
  versionUrl.searchParams.set('update', Date.now().toString());

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(versionUrl, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) return null;

    const manifest: unknown = await response.json();
    if (!manifest || typeof manifest !== 'object') return null;
    const { version, buildId } = manifest as Record<string, unknown>;
    if (typeof version !== 'string' || !version.trim() || version.length > 64
      || typeof buildId !== 'string' || !/^(?:[a-f0-9]{40,64}|development)$/i.test(buildId)) return null;
    return { version: version.trim(), buildId: buildId.toLowerCase() };
  } catch {
    // Offline, invalid JSON and timeouts must never block application startup.
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

// One promise per document, including StrictMode remounts and failed requests.
export function fetchPublishedAppBuildOnce() {
  if (!publishedBuildPromise) publishedBuildPromise = fetchPublishedBuild();
  return publishedBuildPromise;
}
