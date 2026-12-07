import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MULTI_TERMINUS_GROUPS,
  buildScheduledBoards,
  rankMultiTerminusDepartures,
  fetchLiveMultiTerminus,
} from '../public/js/journey-planner.js';

test('Multi-terminus live (STP | KGX | MOG) -> WGC selects quickest non-cancelled train and cheapest valid off-peak crossover', () => {
  const liveBoards = [
    {
      originCrs: 'MOG',
      locationName: 'Moorgate',
      generatedAt: '2026-12-07T09:10:00Z',
      services: [
        {
          serviceId: 'mog-1',
          originCrs: 'MOG',
          std: '09:18',
          etd: 'On time',
          effectiveDep: '09:18',
          isCancelled: false,
          platform: '9',
          operator: 'Great Northern',
          operatorCode: 'GN',
          callingPoints: [{ crs: 'WGC', name: 'Welwyn Garden City', st: '10:01', et: 'On time' }],
          estimatedArrival: '10:01',
          journeyMinutes: 43,
        },
      ],
    },
    {
      originCrs: 'KGX',
      locationName: "London King's Cross",
      generatedAt: '2026-12-07T09:10:00Z',
      services: [
        {
          serviceId: 'kgx-cancelled',
          originCrs: 'KGX',
          std: '09:15',
          etd: 'Cancelled',
          effectiveDep: '09:15',
          isCancelled: true,
          cancelReason: 'Signalling fault',
          operator: 'Great Northern',
          operatorCode: 'GN',
          callingPoints: [{ crs: 'WGC', name: 'Welwyn Garden City', st: '09:38', et: 'Cancelled' }],
          estimatedArrival: '09:38',
          journeyMinutes: 23,
        },
        {
          serviceId: 'kgx-peak',
          originCrs: 'KGX',
          std: '09:22',
          etd: 'On time',
          effectiveDep: '09:22',
          isCancelled: false,
          platform: '10',
          operator: 'Great Northern',
          operatorCode: 'GN',
          callingPoints: [{ crs: 'WGC', name: 'Welwyn Garden City', st: '09:46', et: 'On time' }],
          estimatedArrival: '09:46',
          journeyMinutes: 24,
        },
        {
          serviceId: 'kgx-offpeak',
          originCrs: 'KGX',
          std: '09:36',
          etd: 'On time',
          effectiveDep: '09:36',
          isCancelled: false,
          platform: '9',
          operator: 'Great Northern',
          operatorCode: 'GN',
          callingPoints: [{ crs: 'WGC', name: 'Welwyn Garden City', st: '10:00', et: 'On time' }],
          estimatedArrival: '10:00',
          journeyMinutes: 24,
        },
      ],
    },
    {
      originCrs: 'STP',
      locationName: 'London St Pancras International',
      generatedAt: '2026-12-07T09:10:00Z',
      services: [
        {
          serviceId: 'stp-super',
          originCrs: 'STP',
          std: '10:04',
          etd: 'On time',
          effectiveDep: '10:04',
          isCancelled: false,
          platform: 'B',
          operator: 'Thameslink',
          operatorCode: 'TL',
          callingPoints: [{ crs: 'WGC', name: 'Welwyn Garden City', st: '10:36', et: 'On time' }],
          estimatedArrival: '10:36',
          journeyMinutes: 32,
        },
      ],
    },
  ];

  const result = rankMultiTerminusDepartures({
    origins: ['STP', 'KGX', 'MOG'],
    destination: 'WGC',
    boards: liveBoards,
    departTime: '09:10',
    dayType: 'weekday',
  });

  // Cancelled 09:15 KGX is excluded; quickest is 09:22 KGX arriving 09:46 (Anytime £21.80)
  assert.equal(result.quickest.serviceId, 'kgx-peak');
  assert.equal(result.quickest.estimatedArrival, '09:46');
  assert.equal(result.quickest.cheapestValidTier.restrictionCode, 'ANY');
  assert.equal(result.quickest.cheapestValidTier.price, 21.80);

  // Cheapest valid is 10:04 STP Super Off-Peak (£12.10, valid from 10:00)
  assert.equal(result.cheapestValid.serviceId, 'stp-super');
  assert.equal(result.cheapestValid.cheapestValidTier.restrictionCode, 'US');
  assert.equal(result.cheapestValid.cheapestValidTier.price, 12.10);

  // Tradeoff surfaces exact saving and arrival delta
  assert.ok(result.tradeoff);
  assert.equal(result.tradeoff.saveGbp, 9.70);
  assert.equal(result.tradeoff.extraMins, 50);

  // RDM attribution enforced
  assert.equal(result.licence.publisher, 'Rail Delivery Group');
  assert.match(result.licence.attribution, /National Rail/);
  assert.match(result.licence.disclaimer, /as is/i);
});

test('Scheduled mode plans (STP | KGX | MOG) -> WGC at a chosen evening peak time (17:10)', () => {
  const boards = buildScheduledBoards('WGC', { origins: ['STP', 'KGX', 'MOG'], departTime: '17:10', horizonMinutes: 120 });
  assert.equal(boards.length, 3);

  const result = rankMultiTerminusDepartures({
    origins: ['STP', 'KGX', 'MOG'],
    destination: 'WGC',
    boards,
    departTime: '17:10',
    dayType: 'weekday',
  });

  assert.ok(result.quickest);
  assert.equal(result.quickest.cheapestValidTier.restrictionCode, 'ANY');
  // At 19:01+ evening peak lifts, so cheapestValid should find a post-19:01 Super Off-Peak service
  assert.ok(result.cheapestValid);
  assert.equal(result.cheapestValid.cheapestValidTier.restrictionCode, 'US');
  assert.ok(result.tradeoff.saveGbp > 0);
});

test('requiredSplitCrs excludes non-stopping trains under NRCoT 14.2', () => {
  const result = rankMultiTerminusDepartures({
    origins: ['KGX'],
    destination: 'WGC',
    boards: [
      {
        originCrs: 'KGX',
        services: [
          {
            serviceId: 'fast-nonstop',
            originCrs: 'KGX',
            std: '10:05',
            etd: 'On time',
            effectiveDep: '10:05',
            isCancelled: false,
            callingPoints: [{ crs: 'WGC', st: '10:26', et: 'On time' }],
            estimatedArrival: '10:26',
            journeyMinutes: 21,
          },
          {
            serviceId: 'calls-potters-bar',
            originCrs: 'KGX',
            std: '10:12',
            etd: 'On time',
            effectiveDep: '10:12',
            isCancelled: false,
            callingPoints: [
              { crs: 'PBR', st: '10:29', et: 'On time' },
              { crs: 'WGC', st: '10:39', et: 'On time' },
            ],
            estimatedArrival: '10:39',
            journeyMinutes: 27,
          },
        ],
      },
    ],
    departTime: '10:00',
    requiredSplitCrs: 'PBR',
  });

  assert.equal(result.quickest.serviceId, 'calls-potters-bar');
  assert.equal(result.quickest.callsAtSplit, true);
});

test('fetchLiveMultiTerminus handles unconfigured / offline Worker gracefully', async () => {
  const res = await fetchLiveMultiTerminus({
    origins: MULTI_TERMINUS_GROUPS.WGC.origins,
    destination: 'WGC',
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, mode: 'unconfigured', error: 'No key' }), { status: 503 }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.mode, 'unconfigured');
  assert.equal(res.licence.publisher, 'Rail Delivery Group');
});
