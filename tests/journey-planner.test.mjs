import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MULTI_TERMINUS_GROUPS,
  buildScheduledBoards,
  rankMultiTerminusDepartures,
  fetchLiveMultiTerminus,
} from '../public/js/journey-planner.js';
import { PATTERN_STATION_NAMES } from '../public/js/line-patterns.js';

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

  // Cancelled 09:15 KGX is excluded; quickest is 09:22 KGX arriving 09:46 (Anytime £19.70)
  assert.equal(result.quickest.serviceId, 'kgx-peak');
  assert.equal(result.quickest.estimatedArrival, '09:46');
  assert.equal(result.quickest.cheapestValidTier.restrictionCode, 'ANY');
  assert.equal(result.quickest.cheapestValidTier.price, 19.70);

  // Cheapest valid is 09:36 KGX Off-Peak (£16.70, valid after 09:29)
  assert.equal(result.cheapestValid.serviceId, 'kgx-offpeak');
  assert.equal(result.cheapestValid.cheapestValidTier.restrictionCode, 'B1');
  assert.equal(result.cheapestValid.cheapestValidTier.price, 16.70);

  // Tradeoff surfaces exact saving and arrival delta
  assert.ok(result.tradeoff);
  assert.equal(result.tradeoff.saveGbp, 3.00);
  assert.equal(result.tradeoff.extraMins, 14);
  // The hint spells out the station, keeping the CRS in brackets (TICK-P08-02)
  assert.match(result.tradeoff.summary, /^Take 09:36 from (London King's Cross|King's Cross|London Kings Cross)[^(]*\(KGX\) \(/);

  // RDM attribution enforced
  assert.equal(result.licence.publisher, 'Rail Delivery Group');
  assert.match(result.licence.attribution, /National Rail/);
  assert.match(result.licence.disclaimer, /as is/i);
});

test('Scheduled mode plans (KGX | MOG) -> SVG at a chosen evening peak time (17:10)', () => {
  const boards = buildScheduledBoards('SVG', { origins: ['KGX', 'MOG'], departTime: '17:10', horizonMinutes: 180 });
  assert.equal(boards.length, 2);

  const result = rankMultiTerminusDepartures({
    origins: ['KGX', 'MOG'],
    destination: 'SVG',
    boards,
    departTime: '17:10',
    dayType: 'weekday',
  });

  assert.ok(result.quickest);
  assert.equal(result.quickest.cheapestValidTier.restrictionCode, 'ANY');
  // The evening bar lifts after 19:00, so cheapestValid should find a later Off-Peak service
  assert.ok(result.cheapestValid);
  assert.equal(result.cheapestValid.cheapestValidTier.restrictionCode, 'PZ');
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

test('Midnight rollover sorts late-night 23:22 train BEFORE 00:11 post-midnight train (live & scheduled)', () => {
  const lateBoards = [
    {
      originCrs: 'KGX',
      locationName: "London King's Cross",
      generatedAt: '2026-12-07T23:15:00+00:00',
      services: [
        {
          serviceId: 'kgx-midnight',
          originCrs: 'KGX',
          std: '00:11',
          etd: 'On time',
          effectiveDep: '00:11',
          isCancelled: false,
          operator: 'Great Northern',
          operatorCode: 'GN',
          callingPoints: [{ crs: 'WGC', st: '00:41', et: 'On time' }],
          estimatedArrival: '00:41',
          journeyMinutes: 30,
        },
        {
          serviceId: 'kgx-late',
          originCrs: 'KGX',
          std: '23:22',
          etd: 'On time',
          effectiveDep: '23:22',
          isCancelled: false,
          operator: 'Great Northern',
          operatorCode: 'GN',
          callingPoints: [{ crs: 'WGC', st: '23:52', et: 'On time' }],
          estimatedArrival: '23:52',
          journeyMinutes: 30,
        },
      ],
    },
  ];

  const liveRanked = rankMultiTerminusDepartures({
    origins: ['KGX'],
    destination: 'WGC',
    boards: lateBoards,
    departTime: null,
    dayType: 'weekday',
  });
  assert.equal(liveRanked.candidates[0].std, '23:22');
  assert.equal(liveRanked.candidates[1].std, '00:11');
  assert.equal(liveRanked.quickest.std, '23:22');
  assert.ok(liveRanked.candidates[1].arrivalMinutes > liveRanked.candidates[0].arrivalMinutes);

  // Also test scheduled mode crossing midnight at 23:15
  const schedBoards = buildScheduledBoards('WGC', {
    origins: ['KGX', 'STP'],
    departTime: '23:15',
    horizonMinutes: 90,
  });
  const schedRanked = rankMultiTerminusDepartures({
    origins: ['KGX', 'STP'],
    destination: 'WGC',
    boards: schedBoards,
    departTime: '23:15',
    dayType: 'weekday',
  });
  assert.ok(schedRanked.candidates.length >= 2);
  assert.ok(schedRanked.candidates[0].std.startsWith('23:'), `Expected 23:xx first, got ${schedRanked.candidates[0].std}`);
  const idx00 = schedRanked.candidates.findIndex((c) => c.std.startsWith('00:'));
  assert.ok(idx00 > 0, '00:xx services should appear after 23:xx services');
});

test('Elizabeth line presets (RDG & HXX) and non-preset RDM destinations plan cleanly across multi-selected origins', () => {
  const rdgPreset = MULTI_TERMINUS_GROUPS.RDG;
  assert.ok(rdgPreset.origins.includes('PAD') && rdgPreset.origins.includes('EAL') && rdgPreset.origins.includes('ZFD'));
  const rdgBoards = buildScheduledBoards('RDG', { origins: ['PAD', 'EAL', 'ZFD', 'WAT'], departTime: '10:00' });
  const rdgRanked = rankMultiTerminusDepartures({
    origins: ['PAD', 'EAL', 'ZFD', 'WAT'],
    destination: 'RDG',
    boards: rdgBoards,
    departTime: '10:00',
  });
  assert.ok(rdgRanked.quickest);
  assert.equal(rdgRanked.quickest.originCrs, 'PAD');

  // Custom RDM station not in MULTI_TERMINUS_GROUPS (e.g. SLO Slough)
  const sloBoards = buildScheduledBoards('SLO', { origins: ['PAD', 'EAL'], departTime: '10:00' });
  assert.equal(sloBoards.length, 2);
  const sloRanked = rankMultiTerminusDepartures({ origins: ['PAD', 'EAL'], destination: 'SLO', boards: sloBoards, departTime: '10:00' });
  assert.ok(sloRanked.quickest);
});

// ---- Calling at / called at + line-grouped destinations ----
import { PLANNER_LINE_GROUPS } from '../public/js/journey-planner.js';
import { RDM_STATIONS } from '../public/js/rdm-stations.js';
import { findPatternsBetween, buildServiceRoute, locateTrain } from '../public/js/line-patterns.js';
import { normalizeDarwinBoard } from '../src/departures.js';

test('Every RDM station is a "Going to" destination grouped by line and terminus', () => {
  for (const crs of Object.keys(RDM_STATIONS)) {
    const preset = MULTI_TERMINUS_GROUPS[crs];
    assert.ok(preset, `${crs} has no planner preset`);
    assert.ok(PLANNER_LINE_GROUPS.includes(preset.corridorGroup), `${crs} group ${preset.corridorGroup} is not listed`);
  }
  assert.equal(MULTI_TERMINUS_GROUPS.HML.corridorGroup, MULTI_TERMINUS_GROUPS.MKC.corridorGroup);
  assert.equal(MULTI_TERMINUS_GROUPS.HML.origins[0], 'EUS');
  // Watford Junction: Euston plus the West London Line from Clapham Junction / West Brompton
  for (const o of ['EUS', 'CLJ', 'WBP', 'WIJ']) assert.ok(MULTI_TERMINUS_GROUPS.WFJ.origins.includes(o), `WFJ missing ${o}`);
  assert.ok(findPatternsBetween('WBP', 'WFJ').length > 0);
  assert.ok(findPatternsBetween('CLJ', 'WFJ').length > 0);
  // Inbound termini check restrictions against London arrival
  assert.equal(MULTI_TERMINUS_GROUPS.EUS.direction, 'toLondon');
});

test('Timetable mode attaches called-at and calling-at stops from the stopping pattern', () => {
  const boards = buildScheduledBoards('WFJ', { origins: ['WBP'], departTime: '10:00' });
  const svc = boards[0].services[0];
  assert.ok(svc.previousCallingPoints.some((s) => s.crs === 'CLJ'), 'should have called at Clapham Junction');
  assert.ok(svc.callingPoints.some((s) => s.crs === 'KPA'), 'should call at Kensington (Olympia)');
  assert.equal(svc.callingPoints[svc.callingPoints.length - 1].crs, 'WFJ');
  const ranked = rankMultiTerminusDepartures({ origins: ['WBP'], destination: 'WFJ', boards, departTime: '10:00' });
  assert.ok(ranked.quickest.previousCallingPoints.length > 0);
  assert.ok(ranked.quickest.cheapestValidTier, 'indicative fare tier for WBP');

  // Existing presets keep their own clock-face times but gain the route diagram
  const wgc = buildScheduledBoards('WGC', { origins: ['STP'], departTime: '10:00' })[0].services[0];
  assert.equal(wgc.operatorCode, 'TL');
  assert.ok(wgc.previousCallingPoints.some((s) => s.crs === 'LBG'));
  assert.equal(wgc.callingPoints.find((s) => s.crs === 'WGC').st, wgc.estimatedArrival);
});

test('locateTrain places the train at or between stops', () => {
  const svc = {
    originCrs: 'WBP', originName: 'West Brompton', destinationCrs: 'WFJ', std: '10:37', etd: 'On time',
    previousCallingPoints: [
      { crs: 'CLJ', name: 'Clapham Junction', st: '10:31', et: null, at: '10:31' },
      { crs: 'IMW', name: 'Imperial Wharf', st: '10:35', et: null, at: 'On time' },
    ],
    callingPoints: [
      { crs: 'KPA', name: 'Kensington (Olympia)', st: '10:40', et: 'On time' },
      { crs: 'WFJ', name: 'Watford Junction', st: '11:04', et: '11:06' },
    ],
  };
  const stops = buildServiceRoute(svc);
  assert.deepEqual(stops.map((s) => s.role), ['previous', 'previous', 'origin', 'next', 'destination']);
  assert.equal(stops[4].displayTime, '11:06');
  const between = locateTrain(stops, 10 * 60 + 36);
  assert.equal(between.state, 'between');
  assert.equal(stops[between.index].crs, 'IMW');
  assert.equal(locateTrain(stops, 10 * 60 + 37).state, 'at');
  // Live actual times win over the clock: Imperial Wharf has reported, so the train is past it.
  assert.equal(locateTrain(stops, 10 * 60 + 20).state, 'between');
  const noActuals = buildServiceRoute({
    ...svc,
    previousCallingPoints: svc.previousCallingPoints.map((s) => ({ ...s, at: null, et: 'On time' })),
  });
  assert.equal(locateTrain(noActuals, 10 * 60 + 20).state, 'not-started');
  assert.equal(locateTrain(stops, 11 * 60 + 30).state, 'finished');
  // Late-evening service viewed after midnight
  const late = buildServiceRoute({ ...svc, std: '23:58', previousCallingPoints: [], callingPoints: [{ crs: 'WFJ', name: 'Watford Junction', st: '00:25', et: 'On time' }] });
  assert.equal(locateTrain(late, 10).state, 'between');
});

test('normalizeDarwinBoard keeps previous calling points with actual times', () => {
  const board = normalizeDarwinBoard(
    {
      locationName: 'West Brompton',
      trainServices: [
        {
          serviceID: 'x1', std: '10:37', etd: 'On time', operator: 'Southern', operatorCode: 'SN',
          origin: [{ locationName: 'East Croydon', crs: 'ECR' }],
          destination: [{ locationName: 'Watford Junction', crs: 'WFJ' }],
          previousCallingPoints: [{ callingPoint: [{ locationName: 'Clapham Junction', crs: 'CLJ', st: '10:31', at: '10:32' }] }],
          subsequentCallingPoints: [{ callingPoint: [{ locationName: 'Watford Junction', crs: 'WFJ', st: '11:04', et: 'On time' }] }],
        },
      ],
    },
    'WBP',
    'WFJ'
  );
  const svc = board.services[0];
  assert.equal(svc.previousCallingPoints[0].at, '10:32');
  assert.equal(svc.originOfService, 'East Croydon');
  assert.equal(svc.estimatedArrival, '11:04');
  assert.equal(svc.trainKey, 'sched:SN:WFJ:11:04');
});

// ---- Same train across boarding points + "next fastest to" board ----
import { groupSameTrain, buildScheduledStationBoards, buildNextFastestBoard } from '../public/js/journey-planner.js';

test('The same train seen on the Moorgate and Finsbury Park boards is grouped into one row', () => {
  const wgcCall = (st) => [{ crs: 'WGC', name: 'Welwyn Garden City', st, et: 'On time' }];
  const boards = [
    { originCrs: 'MOG', generatedAt: '2026-12-08T00:20:00Z', services: [
      { serviceId: 'mog-a', rsid: 'GN123400', trainKey: 'rsid:GN123400', std: '00:31', etd: 'On time', operator: 'Great Northern', operatorCode: 'GN', callingPoints: wgcCall('01:21'), estimatedArrival: '01:21', journeyMinutes: 50 },
    ] },
    { originCrs: 'FPK', generatedAt: '2026-12-08T00:20:00Z', services: [
      { serviceId: 'fpk-a', rsid: 'GN123400', trainKey: 'rsid:GN123400', std: '00:45', etd: 'On time', operator: 'Great Northern', operatorCode: 'GN', callingPoints: wgcCall('01:21'), estimatedArrival: '01:21', journeyMinutes: 36 },
      { serviceId: 'fpk-b', rsid: 'GN999900', trainKey: 'rsid:GN999900', std: '00:55', etd: 'On time', operator: 'Great Northern', operatorCode: 'GN', callingPoints: wgcCall('01:31'), estimatedArrival: '01:31', journeyMinutes: 36 },
    ] },
  ];
  const ranked = rankMultiTerminusDepartures({ origins: ['MOG', 'FPK'], destination: 'WGC', boards, dayType: 'weekday' });
  const groups = groupSameTrain(ranked.candidates);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].boardings.map((b) => b.originCrs), ['MOG', 'FPK']);
});

test('Next fastest board picks the earliest arrival per destination across several stations', () => {
  const boards = buildScheduledStationBoards(['KGX', 'STP', 'MOG'], { departTime: '10:00' });
  const board = buildNextFastestBoard({ boards, departTime: '10:00' });
  const byCrs = Object.fromEntries(board.rows.map((r) => [r.destCrs, r]));
  assert.ok(byCrs.SVG && byCrs.BTN && byCrs.HFN, 'covers GN, Thameslink and Hertford loop');
  assert.equal(byCrs.BTN.originCrs, 'STP');
  assert.equal(byCrs.HFN.originCrs, 'MOG');
  assert.ok(!byCrs.KGX && !byCrs.STP, 'boarding stations are not destinations');
  for (const r of board.rows) assert.ok(r.journeyMinutes > 0 && r.departure >= '10:00');
  // A station along the line gets both directions
  const wfj = buildNextFastestBoard({ boards: buildScheduledStationBoards(['WFJ'], { departTime: '10:00' }), departTime: '10:00' });
  const dests = new Set(wfj.rows.map((r) => r.destCrs));
  assert.ok(dests.has('EUS') && dests.has('HML') && dests.has('CLJ'));
});

// ---- Contextual links + arbitrary 3-letter NR CRS planner support (TICK-P03-05) ----
import { evaluateJourney } from '../public/js/engine.js';
import { ensureTflZonesLoaded } from '../public/js/tfl-lookup.js';
import { ensureContextDataLoaded, buildContextualLinksData } from '../public/js/calc-context-links.js';

test('Scheduled and ranked planning supports non-RDM 3-letter NR CRS stations such as BSH (Bushey)', () => {
  const boards = buildScheduledBoards('BSH', { origins: ['EUS'], departTime: '09:00', horizonMinutes: 60 });
  assert.equal(boards.length, 1);
  assert.equal(boards[0].originCrs, 'EUS');
  assert.equal(boards[0].filterToCrs, 'BSH');
  assert.ok(boards[0].services.length >= 2);
  assert.ok(boards[0].services.some((s) => s.callingPoints.some((cp) => cp.crs === 'BSH' && cp.name === 'Bushey')));

  const ranked = rankMultiTerminusDepartures({
    origins: ['EUS'],
    destination: 'BSH',
    boards,
    departTime: '09:00',
  });
  assert.ok(ranked.quickest);
  assert.equal(ranked.destination, 'BSH');
  assert.equal(ranked.quickest.originCrs, 'EUS');
  assert.deepEqual(buildScheduledBoards('Z5', { origins: ['EUS'] }), []);
});

test('buildContextualLinksData renders truthful cross-London links and Next trains for non-RDM NR CRS stations', async () => {
  await Promise.all([ensureTflZonesLoaded(), ensureContextDataLoaded()]);

  // 1. TfL Zone 5 -> Bushey (BSH): no fake "Putney to Euston", shows Next trains to Bushey (BSH) with ?origins=EUS
  const bshEval = evaluateJourney({
    from: 'TfL Zone 5',
    to: 'Bushey',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  const bshCtx = buildContextualLinksData(bshEval);
  const bshPlanner = bshCtx.links.find((l) => l.kind === 'planner');
  const bshCross = bshCtx.links.find((l) => l.kind === 'cross-london');
  assert.ok(bshPlanner, 'Expected Next trains link for Bushey (BSH)');
  assert.equal(bshPlanner.label, 'Next trains to Bushey (BSH)');
  assert.equal(bshPlanner.href, '/planner?to=BSH&origins=EUS');
  assert.ok(bshCross, 'Expected neutral cross-London link');
  assert.equal(bshCross.label, 'Explore cross-London routes');
  assert.equal(bshCross.href, '/cross-london?window=peak&rc=None');
  assert.ok(!bshCtx.links.some((l) => /putney/i.test(l.label) || /from=PUT/i.test(l.href)));

  // 2. TfL Zone 2/3 -> Hemel Hempstead (HML): no fake "Putney to Euston", HML preset link without origins override
  const hmlEval = evaluateJourney({
    from: 'TfL Zone 2/3',
    to: 'Hemel Hempstead',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '2 days',
    journeyType: 'Return (Same Day)',
  });
  const hmlCtx = buildContextualLinksData(hmlEval);
  const hmlPlanner = hmlCtx.links.find((l) => l.kind === 'planner');
  const hmlCross = hmlCtx.links.find((l) => l.kind === 'cross-london');
  assert.equal(hmlPlanner?.label, 'Next trains to Hemel Hempstead (HML)');
  assert.equal(hmlPlanner?.href, '/planner?to=HML');
  assert.equal(hmlCross?.label, 'Explore cross-London routes');
  assert.equal(hmlCross?.href, '/cross-london?window=offpeak&rc=None');
  assert.ok(!hmlCtx.links.some((l) => /putney/i.test(l.label) || /from=PUT/i.test(l.href)));

  // 3. Genuine LONDON_NODES pair (NR:Putney -> London Euston) renders Cross-London routes (Putney to Euston)
  const putEusEval = evaluateJourney({
    from: 'NR:Putney',
    to: 'London Euston',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  const putEusCtx = buildContextualLinksData(putEusEval);
  const putEusCross = putEusCtx.links.find((l) => l.kind === 'cross-london');
  assert.equal(putEusCross?.label, 'Cross-London routes (Putney to Euston)');
  const crossParams = new URLSearchParams(putEusCross?.href.split('?')[1]);
  assert.equal(crossParams.get('from'), 'PUT');
  assert.equal(crossParams.get('to'), 'EUS');
  assert.equal(crossParams.get('window'), 'offpeak');
  assert.equal(crossParams.get('rc'), '16-25');

  // 4. Non-RDM ECML station (Hatfield HAT) gets ECML default origins
  const hatEval = evaluateJourney({
    from: 'TfL Zone 3',
    to: 'Hatfield',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  const hatPlanner = buildContextualLinksData(hatEval).links.find((l) => l.kind === 'planner');
  assert.equal(hatPlanner?.label, 'Next trains to Hatfield (HAT)');
  const hatParams = new URLSearchParams(hatPlanner?.href.split('?')[1]);
  assert.equal(hatParams.get('to'), 'HAT');
  assert.equal(hatParams.get('origins'), 'KGX,STP,MOG');
});

test('Calculator "Next trains to" link follows the selected To station (TICK-P08-02)', async () => {
  await ensureTflZonesLoaded();
  const base = {
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  };
  const planner = (from, to) =>
    buildContextualLinksData(evaluateJourney({ ...base, from, to })).links.find((l) => l.kind === 'planner');

  // Different lines: To Potters Bar, then swapped
  assert.equal(planner('Watford Junction', 'Potters Bar')?.label, 'Next trains to Potters Bar (PBR)');
  assert.match(planner('Watford Junction', 'Potters Bar')?.href, /^\/planner\?to=PBR/);
  assert.equal(planner('Potters Bar', 'Watford Junction')?.label, 'Next trains to Watford Junction (WFJ)');

  // The engine swaps London terminals for a Zone 1 stand-in; the link must still use the picked To
  assert.match(planner('London Euston', 'London Paddington')?.href, /^\/planner\?to=PAD/);
  assert.match(planner('Harrow & Wealdstone', 'London Victoria')?.href, /^\/planner\?to=VIC/);
});

test('TICK-P12-01: All 10 SWR commuter LINE_PATTERNS, AFS CRS fix, RDM_STATIONS.WNR, and WAT multi-terminus resolve', () => {
  assert.equal(PATTERN_STATION_NAMES.AFS, 'Ashford (Surrey)');
  assert.equal(PATTERN_STATION_NAMES.ASF, undefined);
  assert.equal(RDM_STATIONS.WNR?.name, 'Windsor & Eton Riverside');
  assert.equal(RDM_STATIONS.WNR?.contactless, true);
  assert.equal(RDM_STATIONS.WNR?.stepFree, 'full');
  assert.ok(MULTI_TERMINUS_GROUPS.WAT.origins.includes('WNR'));

  const expectedPatterns = [
    ['WAT', 'WNR', 'swr-wnr'],
    ['WAT', 'HOU', 'swr-hou'],
    ['WAT', 'KNG', 'swr-kng'],
    ['WAT', 'SHP', 'swr-shp'],
    ['WAT', 'HMC', 'swr-hmc'],
    ['WAT', 'CSS', 'swr-css'],
    ['WAT', 'DKG', 'swr-dkg'],
    ['WAT', 'CSD', 'swr-cob'],
    ['WAT', 'CHY', 'swr-chy'],
    ['WAT', 'AON', 'swr-aon'],
  ];
  for (const [from, to, patternId] of expectedPatterns) {
    const matches = findPatternsBetween(from, to);
    assert.ok(
      matches.some((m) => m.pattern.id === patternId),
      `Expected pattern ${patternId} between ${from} and ${to}`
    );
  }
});
