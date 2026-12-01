/* Batch service worker. Cache number MUST equal APP_VERSION in index.html. */
const CACHE = 'batch-v5';
const SHELL = ['./', 'index.html', 'core.js', 'storeapi.mjs', 'store.mjs', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // Only ever delete our own old caches.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('batch-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // The pinned Firebase SDK never changes at a given version: cache-first so the app opens offline.
  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  if (url.origin !== location.origin) return; // Firebase data, fonts: straight to the network

  if (req.mode === 'navigate') {
    // Network-first, bypassing the HTTP cache (GitHub Pages sends max-age=600).
    e.respondWith(fetch(req, { cache: 'reload' })
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); } return res; })
      .catch(() => caches.match('./').then((r) => r || caches.match('index.html'))));
    return;
  }

  // Scripts: network-first (bypassing the HTTP cache) so a fresh index.html never runs against an
  // older cached core.js after a deploy; the cached copy is only the offline fallback.
  if (/\.m?js$/.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'reload' })
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req)));
    return;
  }

  // Other same-origin assets (icon, manifest): stale-while-revalidate.
  e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => {
    const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  })));
});
