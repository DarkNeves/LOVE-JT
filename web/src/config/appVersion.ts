export const APP_VERSION = import.meta.env.VITE_APP_VERSION;

interface AppVersionManifest {
  version?: unknown;
}

export async function fetchDeployedAppVersion() {
  const versionUrl = new URL(`${import.meta.env.BASE_URL}version.json`, window.location.origin);
  versionUrl.searchParams.set('update', Date.now().toString());

  try {
    const response = await fetch(versionUrl, {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) return null;

    const manifest = await response.json() as AppVersionManifest;
    const version = typeof manifest.version === 'string' ? manifest.version.trim() : '';
    return version && version !== APP_VERSION ? version : null;
  } catch {
    return null;
  }
}
