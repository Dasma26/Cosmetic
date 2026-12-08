/* Service worker : application installable (PWA), mode hors ligne et notifications push. */
const VERSION = 'v4';

// En développement (localhost) les fichiers /_next/static ne sont PAS versionnés : les garder en cache
// servirait un vieux code mélangé au nouveau (« reading 'call' », boutons morts…). Le service worker
// s'y désinstalle donc de lui-même et vide ses caches.
const IS_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(self.location.hostname) || self.location.hostname.endsWith('.localhost');
const STATIC_CACHE = `static-${VERSION}`;
const PAGES_CACHE = `pages-${VERSION}`;
const OFFLINE_URL = '/hors-ligne';

self.addEventListener('install', (event) => {
  if (IS_LOCAL) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    caches
      .open(PAGES_CACHE)
      .then((c) => c.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  if (IS_LOCAL) {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .then(() => self.registration.unregister())
        .then(() => self.clients.matchAll({ type: 'window' }))
        .then((clients) => clients.forEach((c) => c.navigate(c.url).catch(() => undefined))),
    );
    return;
  }
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC_CACHE, PAGES_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

// Jamais de cache pour l'API, l'authentification, les paiements ni l'administration : données toujours fraîches.
const isDynamic = (url) => url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/_next/data');

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (IS_LOCAL) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || isDynamic(url)) return;

  // Pages : réseau d'abord, page « hors ligne » si l'appareil n'a plus de connexion
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.open(PAGES_CACHE).then((c) => c.match(OFFLINE_URL)).then((r) => r || new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))),
    );
    return;
  }

  // Fichiers de l'application (JS, CSS, polices, icônes) : cache d'abord, ils ne changent jamais (noms hachés)
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/pwa/icon')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        // Une seule reprise en cas de coupure réseau brève (mobile) : évite un fichier manquant et une page « morte »
        const res = await fetch(req).catch(() => new Promise((r) => setTimeout(r, 800)).then(() => fetch(req)));
        // Jamais de page d'erreur HTML en cache à la place d'un fichier JS/CSS (sinon « Unexpected token '<' » à vie)
        const type = res.headers.get('content-type') || '';
        if (res.ok && !type.includes('text/html')) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Notification', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Les Soins Dasma';
  const options = {
    body: data.body || '',
    icon: data.icon || '/pwa/icon?size=192',
    badge: data.badge || '/pwa/icon?size=192',
    tag: data.tag,
    data: { url: data.url || '/' },
  };
  // Pastille sur l'icône de l'application installée (sans nombre : le nombre exact est recalculé à l'ouverture)
  if (self.navigator && typeof self.navigator.setAppBadge === 'function') self.navigator.setAppBadge().catch(() => undefined);
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
