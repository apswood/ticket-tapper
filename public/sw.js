const CACHE_NAME = 'ticket-tapper-v39';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/404.html',
  '/why-this-price.html',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.webmanifest',
  '/fonts/SchibstedGrotesk-wght.woff2',
  '/styles/app.css',
  '/styles/br.css',
  '/styles/planner.css',
  '/styles/explain.css',
  '/js/theme-init.js',
  '/js/charts.js',
  '/js/app.js',
  '/js/sw-register.js',
  '/js/data.js',
  '/js/engine.js',
  '/js/tfl-lookup.js',
  '/js/tfl-zones.js',
  '/js/anomalies-data.js',
  '/js/anomalies.js',
  '/js/explain-data.js',
  '/js/explain.js',
  '/js/explain-ladder.js',
  '/js/explain-page.js',
  '/js/mined-anomalies-data.js',
  '/js/mined-anomalies.js',
  '/js/rail-splits-data.js',
  '/js/rail-splits.js',
  '/js/railcard-splits.js',
  '/js/travel-date.js',
  '/js/rdm-stations.js',
  '/js/planner-fares.js',
  '/js/journey-planner.js',
  '/js/line-patterns.js',
  '/js/london-graph.js',
  '/js/osi-data.js',
  '/js/pathfinder.js',
  '/js/ui-utils.js',
  '/js/corridor-svg.js',
  '/js/view-calculator.js',
  '/js/calc-context-links.js',
  '/js/season-callout.js',
  '/js/view-secondary.js',
  '/js/view-planner.js',
  '/js/planner-route.js',
  '/js/nf-dashboard.js',
  '/js/nf-sound.js',
  '/js/recent-searches.js',
  '/js/view-cross-london.js',
];

self.addEventListener('install', (event) => {
  // Wait for user-initiated reload (SKIP_WAITING) so open tabs keep their previous build's hashed chunks.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys(),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }),
    ])
      .then(([keys, clients]) => {
        const prevCaches = keys.filter(
          (key) => key !== CACHE_NAME && key.startsWith('ticket-tapper-')
        );
        const keepPrev = clients.length > 0 ? prevCaches[prevCaches.length - 1] : null;
        return Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== keepPrev)
            .map((key) => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  const isNavigation =
    request.mode === 'navigate' ||
    (request.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || (url.pathname === '/why-this-price' ? caches.match('/why-this-price.html') : null))
            .then((cached) => cached || caches.match('/index.html'))
            .then((cached) => cached || caches.match('/'))
        )
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const exactCached = await cache.match(request);
      if (exactCached) return exactCached;

      const prevCached = await caches.match(request);
      if (prevCached) return prevCached;

      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(async () => {
          if (url.search) {
            const bareCached = await caches.match(url.pathname);
            if (bareCached) return bareCached;
          }
          return Response.error();
        });
    })
  );
});
