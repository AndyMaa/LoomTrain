const CACHE_NAME = 'loomtrain-shell-v23';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/offline-engine.js',
  '/libraries-fx.js',
  '/liquid-glass.js',
  '/i18n-tips.js',
  '/i18n.js',
  '/explore-catalog.js',
  '/app.js',
  '/manifest.webmanifest',
  '/icons/loomtrain-app.svg',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Network-first so desktop updates apply immediately, falling back to cached shell when offline on Android
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || caches.match('/index.html')))
  );
});
