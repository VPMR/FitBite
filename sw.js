/*
 * FitBite service worker: makes the app work offline once it has been opened through the server
 * (Start-FitBite.bat or npm start). Pages and files are served from the cache when the network is
 * unavailable. AI requests (/api/) and weather requests always go to the network.
 * VERSION and SHELL are written by tools/build-sw.mjs (npm run build-sw; Start-FitBite.bat runs it),
 * so every app file is cached and browsers get changes. Do not edit them by hand.
 */
const VERSION = 'fitbite-2497f3cf6a';
const SHELL = [
  './',
  'habits.html',
  'index.html',
  'manifest.webmanifest',
  'phone.html',
  'planner.html',
  'profiles.html',
  'progress.html',
  'saved.html',
  'settings.html',
  'swapper.html',
  'sync.html',
  'tracker.html',
  'water.html',
  'css/fonts/baloo-2-latin-ext.woff2',
  'css/fonts/baloo-2-latin.woff2',
  'css/fonts/mukta-400-latin-ext.woff2',
  'css/fonts/mukta-400-latin.woff2',
  'css/fonts/mukta-500-latin-ext.woff2',
  'css/fonts/mukta-500-latin.woff2',
  'css/fonts/mukta-600-latin-ext.woff2',
  'css/fonts/mukta-600-latin.woff2',
  'css/fonts/mukta-700-latin-ext.woff2',
  'css/fonts/mukta-700-latin.woff2',
  'css/style.css',
  'js/agent.js',
  'js/app.js',
  'js/charts.js',
  'js/config.js',
  'js/data.js',
  'js/pages/habits.js',
  'js/pages/home.js',
  'js/pages/meal-log.js',
  'js/pages/meal-search.js',
  'js/pages/planner.js',
  'js/pages/profiles.js',
  'js/pages/progress.js',
  'js/pages/saved.js',
  'js/pages/settings.js',
  'js/pages/swapper.js',
  'js/pages/tracker.js',
  'js/pages/water.js',
  'js/pet.js',
  'js/phone.js',
  'js/providers/ai-provider.js',
  'js/providers/builtin-agent.js',
  'js/providers/builtin-food.js',
  'js/providers/builtin.js',
  'js/providers/food-data.js',
  'js/providers/swap-data.js',
  'js/schemas.js',
  'js/skill.js',
  'js/storage.js',
  'js/sync-phone.js',
  'js/theme.js',
  'js/ui.js',
  'js/vendor/qrcode.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // Pages and config: network first (fresh when online), cache when offline.
  if (req.mode === 'navigate' || url.pathname.endsWith('/js/config.js')) {
    event.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      if (res.ok) caches.open(VERSION).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
    return;
  }
  // Everything else: cache first, refreshed in the background.
  event.respondWith(caches.match(req).then((cached) => {
    const fresh = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => cached || new Response('Offline, and this file is not saved yet.', { status: 503, headers: { 'Content-Type': 'text/plain' } }));
    return cached || fresh;
  }));
});

// Tapping a water reminder opens (or focuses) FitBite.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow ? self.clients.openWindow('water.html') : null;
  }));
});
