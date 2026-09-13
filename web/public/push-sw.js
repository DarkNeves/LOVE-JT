const NOTIFICATION_ICON_CACHE = 'love-jt-notification-preferences-v1';
const NOTIFICATION_ICON_PREFERENCE = '/__love-jt/notification-icon-style';
const NOTIFICATION_ICONS = {
  neutral: '/icons/neutro.png',
  colored: '/icons/notification-icon.png'
};

async function getNotificationIcon() {
  try {
    const cache = await caches.open(NOTIFICATION_ICON_CACHE);
    const response = await cache.match(NOTIFICATION_ICON_PREFERENCE);
    const style = response ? await response.text() : 'neutral';
    return style === 'colored' ? NOTIFICATION_ICONS.colored : NOTIFICATION_ICONS.neutral;
  } catch {
    return NOTIFICATION_ICONS.neutral;
  }
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = typeof payload.title === 'string' ? payload.title : 'Love JT';
  const body = typeof payload.body === 'string' ? payload.body : 'Vocês têm um momento chegando.';
  const url = typeof payload.url === 'string' ? payload.url : '/app/agenda';
  event.waitUntil((async () => {
    const notificationIcon = await getNotificationIcon();
    return self.registration.showNotification(title, {
      body,
      icon: notificationIcon,
      badge: notificationIcon,
      tag: typeof payload.tag === 'string' ? payload.tag : 'love-jt-agenda-reminder',
      renotify: false,
      data: { url }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || '/app/agenda', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      if ('navigate' in existing) {
        try { await existing.navigate(targetUrl); } catch { /* Focus the existing PWA if navigation is unavailable. */ }
      }
      return existing.focus();
    }
    return self.clients.openWindow(targetUrl);
  })());
});
