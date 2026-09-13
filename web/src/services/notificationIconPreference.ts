export type NotificationIconStyle = 'neutral' | 'colored';

const STORAGE_KEY = 'love-jt/notification-icon-style-v1';
const CACHE_NAME = 'love-jt-notification-preferences-v1';
const CACHE_REQUEST_PATH = '/__love-jt/notification-icon-style';

export function readNotificationIconPreference(): NotificationIconStyle {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'colored' ? 'colored' : 'neutral';
  } catch {
    return 'neutral';
  }
}

export async function saveNotificationIconPreference(style: NotificationIconStyle) {
  try {
    window.localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // Cache Storage remains the source used by the Service Worker.
  }
  if (!('caches' in window)) return;
  const cache = await window.caches.open(CACHE_NAME);
  await cache.put(
    CACHE_REQUEST_PATH,
    new Response(style, { headers: { 'Content-Type': 'text/plain' } })
  );
}
