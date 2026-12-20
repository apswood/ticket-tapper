import test from 'node:test';
import assert from 'node:assert/strict';
import * as workerModule from '../src/worker.js';
import {
  ALLOWED_CRS_CODES,
  handleDepartures,
  isAllowedCrs,
  isAllowedOrigin,
  normalizeDarwinBoard,
  RDM_LICENCE_ENVELOPE,
  validateRdmBaseUrl,
} from '../src/departures.js';

const worker = workerModule.default;

test('src/worker.js exports only default ExportedHandler for Cloudflare workerd compatibility', () => {
  assert.deepEqual(Object.keys(workerModule), ['default']);
  assert.equal(typeof workerModule.default.fetch, 'function');
});

function createMemoryCache() {
  const store = new Map();
  return {
    async match(req) {
      const hit = store.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req, res) {
      store.set(req.url, res.clone());
    },
  };
}

const SAMPLE_DARWIN_KGX = {
  locationName: "London King's Cross",
  generatedAt: '2026-12-07T08:45:00Z',
  trainServices: [
    {
      serviceID: 'kgx-1',
      std: '08:52',
      etd: 'On time',
      platform: '9',
      operator: 'Great Northern',
      operatorCode: 'GN',
      destination: [{ locationName: 'Cambridge', crs: 'CBG' }],
      subsequentCallingPoints: [
        {
          callingPoint: [
            { locationName: 'Finsbury Park', crs: 'FPK', st: '08:57', et: 'On time' },
            { locationName: 'Welwyn Garden City', crs: 'WGC', st: '09:16', et: 'On time' },
          ],
        },
      ],
    },
  ],
};

test('normalizeDarwinBoard computes estimated arrival and journeyMinutes', () => {
  const board = normalizeDarwinBoard(SAMPLE_DARWIN_KGX, 'KGX', 'WGC');
  assert.equal(board.originCrs, 'KGX');
  assert.equal(board.services.length, 1);
  assert.equal(board.services[0].estimatedArrival, '09:16');
  assert.equal(board.services[0].journeyMinutes, 24);
  assert.equal(board.services[0].isCancelled, false);
});

test('/api/departures validates CRS codes and rejects cross-origin resale', async () => {
  const bad = await handleDepartures(new Request('https://fares.apswood.uk/api/departures?from=INVALID'), {
    RDM_LDBWS_API_KEY: 'test-key',
  });
  assert.equal(bad.status, 400);

  const cors = await handleDepartures(
    new Request('https://fares.apswood.uk/api/departures?from=KGX&to=WGC', {
      headers: { Origin: 'https://evil-reseller.example' },
    }),
    { RDM_LDBWS_API_KEY: 'test-key' }
  );
  assert.equal(cors.status, 403);
});

test('/api/departures degrades gracefully with 503 when RDM_LDBWS_API_KEY is unset', async () => {
  const res = await handleDepartures(new Request('https://fares.apswood.uk/api/departures?from=KGX&to=WGC'), {});
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.mode, 'unconfigured');
  assert.equal(body.licence.publisher, 'Rail Delivery Group');
  assert.match(body.licence.attribution, /National Rail/);
  assert.match(body.licence.disclaimer, /as is/i);
});

test('/api/departures caches multi-origin responses for 30s and includes RDM licence envelope', async () => {
  let fetchCalls = 0;
  const mockFetch = async (url, init) => {
    fetchCalls += 1;
    assert.equal(init.headers['x-apikey'], 'secret-rdm-key-1234');
    return new Response(JSON.stringify(SAMPLE_DARWIN_KGX), { status: 200 });
  };
  const cache = createMemoryCache();
  const env = { RDM_LDBWS_API_KEY: 'secret-rdm-key-1234' };
  const req = new Request('https://fares.apswood.uk/api/departures?origins=STP,KGX,MOG&to=WGC');

  const first = await handleDepartures(req, env, {}, { fetchImpl: mockFetch, cacheImpl: cache });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('X-Cache'), 'MISS');
  assert.match(first.headers.get('Cache-Control'), /max-age=30/);
  assert.equal(fetchCalls, 3);
  const body1 = await first.json();
  assert.equal(body1.ok, true);
  assert.equal(body1.boards.length, 3);
  assert.deepEqual(body1.licence, RDM_LICENCE_ENVELOPE);

  // Second request with reordered origins should hit canonical cache key
  const req2 = new Request('https://fares.apswood.uk/api/departures?origins=MOG,STP,KGX&to=WGC');
  const second = await handleDepartures(req2, env, {}, { fetchImpl: mockFetch, cacheImpl: cache });
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('X-Cache'), 'HIT');
  assert.equal(fetchCalls, 3);
});

test('Worker falls through to env.ASSETS.fetch for static routes', async () => {
  let assetCalled = false;
  const res = await worker.fetch(
    new Request('https://fares.apswood.uk/index.html'),
    {
      ASSETS: {
        async fetch() {
          assetCalled = true;
          return new Response('<html>ok</html>', { status: 200 });
        },
      },
    },
    {}
  );
  assert.equal(assetCalled, true);
  assert.equal(res.status, 200);
});

test('Worker serves / for allowlisted SPA paths, 301 redirects trailing slashes, and preserves 404 for unknown paths', async () => {
  const spaPaths = ['/calculator', '/planner', '/cross-london', '/anomalies', '/benchmark', '/fares', '/stations', '/zones', '/disclaimer'];
  for (const p of spaPaths) {
    let fetchedPath = null;
    const res = await worker.fetch(
      new Request(`https://fares.apswood.uk${p}?from=MKC&to=EUS`),
      {
        ASSETS: {
          async fetch(req) {
            fetchedPath = new URL(req.url).pathname;
            return new Response('<html>spa</html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
          },
        },
      },
      {}
    );
    assert.equal(res.status, 200, `expected 200 for ${p}`);
    assert.equal(fetchedPath, '/', `expected ASSETS.fetch('/') for ${p}`);

    const redir = await worker.fetch(
      new Request(`https://fares.apswood.uk${p}/?from=MKC`),
      { ASSETS: { async fetch() { throw new Error('should redirect before ASSETS'); } } },
      {}
    );
    assert.equal(redir.status, 301, `expected 301 for ${p}/`);
    assert.equal(redir.headers.get('location'), `https://fares.apswood.uk${p}?from=MKC`);
  }

  let unknownPath = null;
  const miss = await worker.fetch(
    new Request('https://fares.apswood.uk/does-not-exist'),
    {
      ASSETS: {
        async fetch(req) {
          unknownPath = new URL(req.url).pathname;
          return new Response('Not found', { status: 404 });
        },
      },
    },
    {}
  );
  assert.equal(miss.status, 404);
  assert.equal(unknownPath, '/does-not-exist');
});

test('/api/departures rejects unknown/random CRS codes before hitting cache or upstream', async () => {
  let fetchCalls = 0;
  let cacheCalls = 0;
  const mockFetch = async () => {
    fetchCalls += 1;
    return new Response('{}', { status: 200 });
  };
  const mockCache = {
    async match() {
      cacheCalls += 1;
      return undefined;
    },
    async put() {
      cacheCalls += 1;
    },
  };
  const env = { RDM_LDBWS_API_KEY: 'test-key-1234' };

  assert.equal(isAllowedCrs('KGX'), true);
  assert.equal(isAllowedCrs('ZZZ'), false);
  assert.ok(ALLOWED_CRS_CODES.size >= 200);

  for (const qs of ['from=ZZZ', 'origins=KGX,QQQ', 'from=KGX&to=ZZZ']) {
    const res = await handleDepartures(
      new Request(`https://fares.apswood.uk/api/departures?${qs}`),
      env,
      {},
      { fetchImpl: mockFetch, cacheImpl: mockCache }
    );
    assert.equal(res.status, 400, `expected 400 for ?${qs}`);
  }
  assert.equal(fetchCalls, 0);
  assert.equal(cacheCalls, 0);
});

test('isAllowedOrigin tightens localhost and cross-site access in production', () => {
  const prodReq = (headers = {}) =>
    new Request('https://fares.apswood.uk/api/departures?from=KGX', { headers });

  assert.equal(isAllowedOrigin(prodReq({ Origin: 'https://fares.apswood.uk' }), {}), true);
  assert.equal(isAllowedOrigin(prodReq({ Origin: 'https://evil-reseller.example' }), {}), false);
  assert.equal(isAllowedOrigin(prodReq({ Origin: 'http://localhost:8787' }), {}), false);
  assert.equal(isAllowedOrigin(prodReq({ Origin: 'http://127.0.0.1:9999' }), {}), false);
  assert.equal(isAllowedOrigin(prodReq({ Origin: 'http://localhost:8787' }), { DEV_ALLOW_LOCALHOST: '1' }), true);
  assert.equal(
    isAllowedOrigin(prodReq({ Origin: 'https://preview.apswood.uk' }), { ALLOWED_ORIGINS: 'https://preview.apswood.uk' }),
    true
  );
  assert.equal(isAllowedOrigin(prodReq({ 'Sec-Fetch-Site': 'cross-site' }), {}), false);
  assert.equal(isAllowedOrigin(prodReq({ 'Sec-Fetch-Site': 'same-origin' }), {}), true);
  assert.equal(isAllowedOrigin(prodReq({}), { REQUIRE_ORIGIN: '1' }), false);

  // Local dev server request itself allows localhost origins
  const localReq = new Request('http://127.0.0.1:8787/api/departures?from=KGX', {
    headers: { Origin: 'http://localhost:8787' },
  });
  assert.equal(isAllowedOrigin(localReq, {}), true);
});

test('/api/departures validates RDM_LDBWS_BASE_URL before sending x-apikey', async () => {
  let fetchCalls = 0;
  const mockFetch = async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify(SAMPLE_DARWIN_KGX), { status: 200 });
  };

  const badUrls = [
    'http://api1.raildata.org.uk/ldbws',
    'https://evil.example/ldbws',
    'https://user:pass@api1.raildata.org.uk/ldbws',
    'https://api1.raildata.org.uk:8443/ldbws',
    'https://api1.raildata.org.uk\\@evil.example/ldbws',
    'not-a-url',
  ];
  for (const badUrl of badUrls) {
    assert.throws(() => validateRdmBaseUrl(badUrl), `should reject ${badUrl}`);
    const res = await handleDepartures(
      new Request('https://fares.apswood.uk/api/departures?from=KGX'),
      { RDM_LDBWS_API_KEY: 'secret-key-1234', RDM_LDBWS_BASE_URL: badUrl },
      {},
      { fetchImpl: mockFetch, cacheImpl: createMemoryCache() }
    );
    assert.equal(res.status, 503, `expected 503 for ${badUrl}`);
  }
  assert.equal(fetchCalls, 0);
});

test('/api/departures sanitises upstream errors and supports rate limiting', async () => {
  const secretLeak = 'SUPER_SECRET_UPSTREAM_TOKEN_XYZ';
  const resErr = await handleDepartures(
    new Request('https://fares.apswood.uk/api/departures?from=KGX'),
    { RDM_LDBWS_API_KEY: 'secret-key-1234' },
    {},
    {
      fetchImpl: async () => new Response(secretLeak, { status: 500 }),
      cacheImpl: createMemoryCache(),
    }
  );
  assert.equal(resErr.status, 502);
  const bodyErr = await resErr.json();
  assert.equal(bodyErr.mode, 'upstream-error');
  assert.equal(bodyErr.error, 'Failed to fetch live departures from Rail Data Marketplace.');
  assert.ok(!JSON.stringify(bodyErr).includes(secretLeak));

  const resThrown = await handleDepartures(
    new Request('https://fares.apswood.uk/api/departures?from=KGX'),
    { RDM_LDBWS_API_KEY: 'secret-key-1234' },
    {},
    {
      fetchImpl: async () => {
        throw new Error(`boom ${secretLeak}`);
      },
      cacheImpl: createMemoryCache(),
    }
  );
  assert.equal(resThrown.status, 502);
  const bodyThrown = await resThrown.json();
  assert.ok(!JSON.stringify(bodyThrown).includes(secretLeak));

  const resLimited = await handleDepartures(
    new Request('https://fares.apswood.uk/api/departures?from=KGX'),
    {
      RDM_LDBWS_API_KEY: 'secret-key-1234',
      DEPARTURES_RATE_LIMITER: { async limit() { return { success: false }; } },
    },
    {}
  );
  assert.equal(resLimited.status, 429);
  assert.equal(resLimited.headers.get('Retry-After'), '30');
});
