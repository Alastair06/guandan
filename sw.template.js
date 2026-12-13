const CACHE_NAME = 'guandan-trainer-__HASH__';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/app.css',
  './styles/table.css',
  './icons/dealer-token.webp',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './engine/cards.js',
  './engine/combos.js',
  './engine/analyzer.js',
  './engine/tribute.js',
  './engine/endgame-ai.js',
  './engine/midgame-gen.js',
  './engine/scenario-dealer.js',
  './engine/coach-reviewer.js',
  './engine/memory-drill.js',
  './app/utils.js',
  './app/store.js',
  './app/sync.js',
  './app/bundle-data.js',
  './app/view-deal.js',
  './app/view-arena.js',
  './app/view-guide.js',
  './app/view-ref.js',
  './app/view-review.js',
  './app/view-table.js',
  './app/main.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const req = event.request;
  const isNav = req.mode === 'navigate' || req.url.endsWith('/index.html') || req.url.endsWith('/');

  if (isNav) {
    // 导航文档走 Network-First，断网时回退缓存
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
