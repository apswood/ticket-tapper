import test from 'node:test';
import assert from 'node:assert/strict';
import * as workerModule from '../src/worker.js';
import { handleDepartures, normalizeDarwinBoard, RDM_LICENCE_ENVELOPE } from '../src/departures.js';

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
