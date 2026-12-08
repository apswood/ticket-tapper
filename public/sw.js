const CACHE_NAME = 'ticket-tapper-v22';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/404.html',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.webmanifest',
  '/fonts/SchibstedGrotesk-wght.woff2',
  '/styles/app.css',
  '/styles/br.css',
  '/styles/planner.css',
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
  '/js/mined-anomalies-data.js',
  '/js/mined-anomalies.js',
  '/js/rail-splits-data.js',
  '/js/rail-splits.js',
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
  '/js/view-cross-london.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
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
            .then((cached) => cached || caches.match('/index.html'))
            .then((cached) => cached || caches.match('/'))
        )
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((exactCached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(async () => {
            if (exactCached) return exactCached;
            if (url.search) {
              const bareCached = await cache.match(url.pathname);
              if (bareCached) return bareCached;
            }
            return Response.error();
          });

        return exactCached || networkFetch;
      })
    )
  );
});
