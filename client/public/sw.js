/* Apraizal service worker: offline app shell, push notifications and notification taps. */
const VERSION = 'v1';
const SHELL_CACHE = `apraizal-shell-${VERSION}`;
const ASSET_CACHE = `apraizal-assets-${VERSION}`;
const SHELL_URL = '/index.html';
const PRECACHE = [SHELL_URL, '/site.webmanifest', '/icons/icon-192.png', '/icons/badge-96.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('apraizal-') && key !== SHELL_CACHE && key !== ASSET_CACHE).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

const sameOrigin = (url) => url.origin === self.location.origin;

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // The API lives on another origin and is never cached.
  if (!sameOrigin(url)) return;

  // Pages: always try the network so people get the latest version; fall back to the saved app shell offline.
  if (request.mode === 'navigate') {
    const isMarketingPage = url.pathname.endsWith('.html') && url.pathname !== SHELL_URL;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !isMarketingPage) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(SHELL_URL, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(isMarketingPage ? request : SHELL_URL)) || Response.error()),
    );
    return;
  }

  // Built files have a content hash in their name, so a saved copy is always correct.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })),
    );
  }
});

// Push payload: { title, body, url, tag }
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Apraizal';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || '/dashboard' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/dashboard', self.location.origin);
  // Only ever open pages of this app.
  if (!sameOrigin(target)) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const path = target.pathname + target.search + target.hash;
    for (const client of windows) {
      if (sameOrigin(new URL(client.url)) && 'focus' in client) {
        // The app moves to the page itself, without reloading.
        client.postMessage({ type: 'navigate', url: path });
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});

// The browser can replace a subscription; tell the app so it can register the new one at its next start.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((client) => client.postMessage({ type: 'push-subscription-changed' }));
  })());
});
