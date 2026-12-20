const CACHE_NAME = 'ticket-tapper-v47';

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
  '/js/split-solver.js',
  '/js/stack-corridors.js',
  '/js/stack-tiers-wcml.js',
  '/js/journey-planner.js',
  '/js/journey-solver.js',
  '/js/journey-state.js',
  '/js/line-patterns.js',
  '/js/london-graph.js',
  '/js/osi-data.js',
  '/js/pathfinder.js',
  '/js/cross-corridor.js',
  '/js/nearby-stations.js',
  '/js/walk-barriers.js',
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
  '/js/station-picker.js',
  '/js/bus-fares.js',
  '/js/line-colours.js',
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
        const cacheVersion = (key) => {
          const m = /^ticket-tapper-v(\d+)$/.exec(key);
          return m ? Number(m[1]) : -1;
        };
        const prevCaches = keys
          .filter((key) => key !== CACHE_NAME && key.startsWith('ticket-tapper-'))
          .sort((a, b) => cacheVersion(a) - cacheVersion(b) || a.localeCompare(b));
        const keepPrev = clients.length > 0 && prevCaches.length > 0 ? prevCaches[prevCaches.length - 1] : null;
        return Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== keepPrev)
            .map((key) => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
  );
});

const SPA_SHELL_PATHS = new Set([
  '/',
  '/index.html',
  '/calculator',
  '/planner',
  '/cross-london',
  '/anomalies',
  '/benchmark',
  '/fares',
  '/stations',
  '/zones',
  '/disclaimer',
]);

/** The cache key of a page shell, or null for any other page. */
function shellKey(pathname) {
  if (SPA_SHELL_PATHS.has(pathname)) return '/';
  if (pathname === '/why-this-price' || pathname === '/why-this-price.html') return '/why-this-price.html';
  return null;
}

function offlineShell(url) {
  return caches
    .match(url.pathname)
    .then((cached) => cached || (url.pathname === '/why-this-price' ? caches.match('/why-this-price.html') : null))
    .then((cached) => cached || caches.match('/index.html'))
    .then((cached) => cached || caches.match('/'));
}

// Only keep a fresh shell if every script and stylesheet it names is already cached. A shell from
// a newer deploy names new fingerprinted files: storing it would break the page offline, so it
// waits for the new worker, which precaches that build's shell and files together.
async function shellAssetsCached(html, cache) {
  const refs = [...html.matchAll(/(?:src|href)="(?:\.?\/)?((?:js|styles)\/[^"?#]+\.(?:js|css))"/g)].map((m) => `/${m[1]}`);
  for (const ref of refs) {
    if (!(await cache.match(ref))) return false;
  }
  return true;
}

async function shellFirst(event, request, key) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(key);
  const refresh = fetch(request).then(async (response) => {
    if (response && response.ok && response.type === 'basic') {
      const html = await response.clone().text();
      if (await shellAssetsCached(html, cache)) await cache.put(key, response.clone());
    }
    return response;
  });
  if (cached) {
    event.waitUntil(refresh.catch(() => {}));
    return cached;
  }
  return refresh.catch(() => offlineShell(new URL(request.url)));
}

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
    const key = shellKey(url.pathname);
    // TICK-P11-07 (P6): the two page shells open from cache at once and refresh in the
    // background; everything else that navigates stays network-first
    if (key) {
      event.respondWith(shellFirst(event, request, key));
      return;
    }
    event.respondWith(fetch(request).catch(() => offlineShell(url)));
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
          if (response && response.ok && response.type === 'basic' && !url.search) {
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
