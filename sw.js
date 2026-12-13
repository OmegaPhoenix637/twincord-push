// Shows Twincord's pushes. Payload (JSON): { title, body, tag?, url? }. A tap opens Twincord in the Nexus app.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (_) { d = { body: event.data ? event.data.text() : '' }; }
  const title = d.title || 'Twincord';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    data: { url: d.url || 'nexus://open/twincord' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || 'nexus://open/twincord';
  // iOS may open the app's start page instead of open.html: that page picks the link up from here.
  const keep = caches.open('tc').then((c) => c.put('tap', new Response(JSON.stringify({ url, at: Date.now() })))).catch(() => {});
  event.waitUntil(keep.then(() => self.clients.openWindow('open.html#' + encodeURIComponent(url))));
});
