import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

import {
  TFL_STATIONS,
} from '../public/js/tfl-zones.js';
import {
  clampWalkMinutes,
  DEFAULT_MAX_WALK_MIN,
  FARE_PROVENANCE,
} from '../public/js/data.js';
import {
  haversineMeters,
  estimateWalk,
  crossesThames,
  STANDARD_WALK_PACE_MPM,
  STEP_FREE_WALK_PACE_MPM,
} from '../public/js/walk-barriers.js';
import {
  findNearbyStations,
  normalizeStepFree,
  MAX_NEARBY_CANDIDATES_CAP,
} from '../public/js/nearby-stations.js';

const byName = new Map();
for (const s of TFL_STATIONS) {
  if (!byName.has(s.name)) byName.set(s.name, s);
}
const stn = (name) => {
  const hit = byName.get(name);
  assert.ok(hit, `Expected station ${name} in TFL_STATIONS`);
  return hit;
};

test('Thames barrier negative tests block bogus straight-line river walks', () => {
  const blockedPairs = [
    ['Chiswick', 'Kew Gardens'],
    ['Barnes', 'Putney Bridge'],
    ['Barnes Bridge', 'Kew Gardens'],
    ['Greenwich', 'North Greenwich'],
    ['Woolwich Dockyard', 'King George V'],
    ['Woolwich Dockyard', 'London City Airport'],
    ['Woolwich', 'London City Airport'],
    ['Deptford', 'Island Gardens'],
    ['Deptford', 'Canary Wharf'],
    ['Wapping', 'Rotherhithe'],
    ['North Greenwich', 'East India'],
    ['North Greenwich', 'Blackwall'],
    ['North Greenwich', 'Canning Town'],
    ['North Greenwich', 'Island Gardens'],
    ['Charlton', 'Pontoon Dock'],
  ];

  for (const [aName, bName] of blockedPairs) {
    const a = stn(aName);
    const b = stn(bName);
    const ab = estimateWalk(a, b);
    const ba = estimateWalk(b, a);
    assert.equal(ab.ok, false, `${aName} -> ${bName} should be blocked`);
    assert.equal(ab.barrierBlocked, true, `${aName} -> ${bName} barrierBlocked`);
    assert.equal(ab.walkMin, null, `${aName} -> ${bName} walkMin must be null`);
    assert.ok(ab.barrierNote && ab.barrierNote.length > 10, `${aName} -> ${bName} barrierNote`);
    assert.equal(ba.barrierBlocked, true, `${bName} -> ${aName} must be symmetric`);
  }

  // Chiswick -> Kew Gardens must appear in blockedBarriers and never be evaluated as a cheap walk.
  let calledKew = false;
  const res = findNearbyStations({
    origin: stn('Chiswick'),
    dest: stn('Waterloo'),
    stations: TFL_STATIONS,
    maxWalkMin: 25,
    evaluateFare: ({ candidate }) => {
      if (candidate.name === 'Kew Gardens') calledKew = true;
      return { savingPerDay: 2.0 };
    },
  });
  assert.equal(calledKew, false, 'Kew Gardens must never be evaluated from Chiswick');
  assert.ok(
    res.blockedBarriers.some((b) => b.name === 'Kew Gardens'),
    'Chiswick -> Kew Gardens should be surfaced in blockedBarriers'
  );
});

test('Verified Thames bridges and foot tunnels apply realistic distances and lift caveats', () => {
  const cutty = estimateWalk(stn('Cutty Sark for Maritime Greenwich'), stn('Island Gardens'));
  assert.equal(cutty.ok, true);
  assert.equal(cutty.barrierApplied, true);
  assert.equal(cutty.crossingName, 'Greenwich Foot Tunnel');
  assert.ok(cutty.walkDistM > cutty.distM, 'Foot tunnel walk must exceed straight-line distance');
  assert.ok(cutty.stepFreeCaveat?.includes('lifts'));

  const gnwIsl = estimateWalk(stn('Greenwich'), stn('Island Gardens'));
  assert.equal(gnwIsl.ok, true);
  assert.equal(gnwIsl.barrierApplied, true);
  assert.equal(gnwIsl.crossingName, 'Greenwich Foot Tunnel');
  assert.ok(gnwIsl.walkDistM >= 1300);

  const wool = estimateWalk(stn('Woolwich'), stn('King George V'));
  assert.equal(wool.ok, true);
  assert.equal(wool.crossingName, 'Woolwich Foot Tunnel');
  assert.ok(wool.walkDistM >= 1400);
  assert.ok(wool.stepFreeCaveat?.includes('lifts'));

  const vxh = estimateWalk(stn('Vauxhall'), stn('Pimlico'));
  assert.equal(vxh.ok, true);
  assert.equal(vxh.crossingName, 'Vauxhall Bridge');
  assert.ok(vxh.walkDistM > vxh.distM);

  const put = estimateWalk(stn('Putney'), stn('Putney Bridge'));
  assert.equal(put.ok, true);
  assert.equal(put.crossingName, 'Putney Bridge');

  const emb = estimateWalk(stn('Embankment'), stn('Waterloo'));
  assert.equal(emb.ok, true);
  assert.equal(emb.crossingName, 'Golden Jubilee Footbridges');

  // Same-bank walks must not falsely trigger cross-Thames routing.
  for (const [a, b] of [
    ['Putney', 'East Putney'],
    ['Battersea Park', 'Battersea Power Station'],
    ['Greenwich', 'Deptford'],
    ['Camden Road', 'Camden Town'],
    ['Bowes Park', 'Bounds Green'],
    ['Hendon', 'Hendon Central'],
  ]) {
    const sa = stn(a);
    const sb = stn(b);
    assert.equal(crossesThames(sa.lat, sa.lon, sb.lat, sb.lon), false, `${a} <-> ${b} same bank`);
    const w = estimateWalk(sa, sb);
    assert.equal(w.ok, true);
    assert.equal(w.barrierApplied, false);
  }
});

test('maxWalkMin presets and clamping match canonical data.js clampWalkMinutes', () => {
  const inputs = [0, 5, 10, 15, 20, -1, 15.7, 99];
  for (const raw of inputs) {
    const expected = clampWalkMinutes(raw, DEFAULT_MAX_WALK_MIN);
    let calls = 0;
    const res = findNearbyStations({
      origin: stn('Putney'),
      dest: stn('Waterloo'),
      stations: TFL_STATIONS,
      maxWalkMin: raw,
      evaluateFare: () => {
        calls++;
        return { savingPerDay: 1.5 };
      },
    });
    assert.equal(res.effectiveMaxWalkMin, expected, `maxWalkMin=${raw}`);
    if (expected === 0) {
      assert.equal(calls, 0, 'maxWalkMin=0 must invoke evaluateFare 0 times');
      assert.equal(res.nearby.length, 0);
      assert.equal(res.suppressedNearby.length, 0);
      assert.equal(res.directWalk, null);
    } else {
      for (const item of [...res.nearby, ...res.suppressedNearby]) {
        assert.ok(item.walkMin <= expected, `walkMin ${item.walkMin} <= ${expected}`);
      }
    }
  }

  // Explicit bounds checks independent of fixup-131 merge timing.
  assert.equal(clampWalkMinutes(0, DEFAULT_MAX_WALK_MIN), 0);
  assert.equal(clampWalkMinutes(5, DEFAULT_MAX_WALK_MIN), 5);
  assert.equal(clampWalkMinutes(10, DEFAULT_MAX_WALK_MIN), 10);
  assert.equal(clampWalkMinutes(15, DEFAULT_MAX_WALK_MIN), 15);
  assert.equal(clampWalkMinutes(20, DEFAULT_MAX_WALK_MIN), 20);
  assert.equal(clampWalkMinutes(99, DEFAULT_MAX_WALK_MIN), 30);
});

test('step-free mode slows pace to 50 m/min and preserves honest 4-state stepFree warnings', () => {
  const std = estimateWalk(stn('Putney'), stn('East Putney'), { stepFree: false });
  const sf = estimateWalk(stn('Putney'), stn('East Putney'), { stepFree: true });
  assert.equal(std.paceMpm, STANDARD_WALK_PACE_MPM);
  assert.equal(sf.paceMpm, STEP_FREE_WALK_PACE_MPM);
  assert.ok(sf.walkMin > std.walkMin, `Expected step-free ${sf.walkMin} > standard ${std.walkMin}`);

  const sfDetour = estimateWalk(stn('Putney'), stn('East Putney'), { stepFree: true, stepFreeDetourMult: 1.15 });
  assert.ok(sfDetour.walkDistM > sf.walkDistM);

  assert.equal(normalizeStepFree('full'), 'full');
  assert.equal(normalizeStepFree('partial'), 'partial');
  assert.equal(normalizeStepFree('none'), 'none');
  assert.equal(normalizeStepFree('unknown'), 'unknown');
  assert.equal(normalizeStepFree(undefined), 'unknown');
  assert.equal(normalizeStepFree('maybe'), 'unknown');

  const synthetic = [
    { id: 'S_FULL', name: 'Full Hub', zone: '2', lines: ['District'], isTube: true, stepFree: 'full', lat: 51.501, lon: -0.100 },
    { id: 'S_PART', name: 'Partial Hub', zone: '3', lines: ['DLR'], isTube: false, stepFree: 'partial', lat: 51.5012, lon: -0.1005 },
    { id: 'S_NONE', name: 'Steps Hub', zone: '4', lines: ['National Rail'], isNr: true, stepFree: 'none', lat: 51.5015, lon: -0.100 },
    { id: 'S_UNK', name: 'Mystery Hub', zone: '5', lines: ['Weaver'], isTube: false, stepFree: 'unknown', lat: 51.5008, lon: -0.101 },
  ];
  const origin = { id: 'ORIG', name: 'Start NR', zone: '3', lines: ['National Rail'], isNr: true, stepFree: 'full', lat: 51.500, lon: -0.100 };

  const res = findNearbyStations({
    origin,
    dest: null,
    stations: synthetic,
    maxWalkMin: 20,
    stepFreeMode: true,
    evaluateFare: ({ candidate }) => ({ savingPerDay: 2.0 + (candidate.id === 'S_UNK' ? 0.4 : candidate.id === 'S_NONE' ? 0.3 : candidate.id === 'S_PART' ? 0.2 : 0.1) }),
  });

  const byId = new Map(res.nearby.map((c) => [c.id, c]));
  assert.equal(byId.get('S_FULL').stepFreeWarning, null);
  assert.match(byId.get('S_PART').stepFreeWarning, /Partially step-free/i);
  assert.match(byId.get('S_NONE').stepFreeWarning, /Not step-free/i);
  assert.match(byId.get('S_UNK').stepFreeWarning, /not confirmed/i);

  // Foot tunnel lift caveat surfaces when stepFreeMode is true.
  const ftRes = findNearbyStations({
    origin: stn('Cutty Sark for Maritime Greenwich'),
    dest: null,
    stations: [stn('Island Gardens')],
    maxWalkMin: 25,
    stepFreeMode: true,
    evaluateFare: () => ({ savingPerDay: 1.8 }),
  });
  assert.equal(ftRes.nearby.length, 1);
  assert.match(ftRes.nearby[0].stepFreeWarning, /lifts/i);
});

test('dual-zone identity (fromTflName/toTflName/id/qualifier) is preserved on Bowes Park and Hendon', () => {
  const bowes = stn('Bowes Park');
  const hendon = stn('Hendon');
  const seenCalls = [];

  const bowesRes = findNearbyStations({
    origin: bowes,
    dest: stn('Farringdon'),
    stations: TFL_STATIONS,
    maxWalkMin: 10,
    evaluateFare: (args) => {
      seenCalls.push(args);
      if (args.candidate.name === 'Bounds Green') return { savingPerDay: 1.2, provenance: FARE_PROVENANCE.ZONE_ESTIMATE };
      return null;
    },
  });
  const bg = bowesRes.nearby.find((c) => c.name === 'Bounds Green');
  assert.ok(bg, 'Bounds Green should be discovered from Bowes Park');
  assert.equal(bg.zone, '3/4');
  assert.equal(bg.fromTflName, 'Bounds Green');
  assert.equal(bg.toTflName, 'Farringdon');
  assert.equal(bg.id, '940GZZLUBDS');
  assert.ok(seenCalls.some((c) => c.fromTflName === 'Bounds Green' && c.candidate.zone === '3/4'));

  const hendonRes = findNearbyStations({
    origin: stn('Farringdon'),
    dest: hendon,
    stations: TFL_STATIONS,
    maxWalkMin: 20,
    evaluateFare: ({ candidate }) => (candidate.name === 'Hendon Central' ? { savingPerDay: 1.1 } : null),
  });
  // £1.10 / 15 min = £4.40/hr (< £5/hr threshold) -> calm suppressedNearby, dual-zone identity intact.
  const hc = hendonRes.suppressedNearby.find((c) => c.name === 'Hendon Central');
  assert.ok(hc, 'Hendon Central should be discovered in suppressedNearby (sub-£5/hr) within 20 min');
  assert.equal(hc.worthWalking, false);
  assert.equal(hc.convenienceCostPerHrGbp, 4.4);
  assert.equal(hc.zone, '3/4');
  assert.equal(hc.fromTflName, 'Farringdon');
  assert.equal(hc.toTflName, 'Hendon Central');
  assert.equal(hc.id, '940GZZLUHCL');
});

test('Convenience Cost classifies worthWalking vs suppressedNearby using net time delta', () => {
  const origin = { id: 'O', name: 'Origin NR', zone: '3', lines: ['National Rail'], isNr: true, lat: 51.500, lon: -0.100 };
  const stations = [
    { id: 'LOW_SAVE', name: 'Tiny Saver', zone: '3', lines: ['Tube'], isTube: true, lat: 51.5015, lon: -0.100 }, // ~3 min, £0.30
    { id: 'LOW_RATE', name: 'Long Low Rate', zone: '3', lines: ['DLR'], isTube: false, lat: 51.506, lon: -0.100 }, // ~11 min, £0.60 => ~£3.27/hr
    { id: 'HIGH_RATE', name: 'Great Value', zone: '2', lines: ['Elizabeth line'], isTube: false, lat: 51.502, lon: -0.100 }, // ~4 min, £1.50
    { id: 'NET_FASTER', name: 'Shorter Rail', zone: '3', lines: ['Mildmay'], isTube: false, lat: 51.504, lon: -0.100 }, // ~7 min walk, -10 min rail => extraMins -3
  ];

  const res = findNearbyStations({
    origin,
    dest: null,
    stations,
    maxWalkMin: 15,
    railTimeFn: ({ candidate }) => (
      candidate.id === 'NET_FASTER' ? { baseRailMins: 25, altRailMins: 15 } : null
    ),
    evaluateFare: ({ candidate }) => {
      if (candidate.id === 'LOW_SAVE') return { savingPerDay: 0.30 };
      if (candidate.id === 'LOW_RATE') return { savingPerDay: 0.60 };
      if (candidate.id === 'HIGH_RATE') return { savingPerDay: 1.50 };
      if (candidate.id === 'NET_FASTER') return { savingPerDay: 0.70 };
      return null;
    },
  });

  const worthIds = new Set(res.nearby.map((c) => c.id));
  const suppIds = new Set(res.suppressedNearby.map((c) => c.id));
  assert.ok(worthIds.has('HIGH_RATE'));
  assert.ok(worthIds.has('NET_FASTER'));
  assert.ok(suppIds.has('LOW_SAVE'));
  assert.ok(suppIds.has('LOW_RATE'));

  const net = res.nearby.find((c) => c.id === 'NET_FASTER');
  assert.ok(net.extraMins <= 0);
  assert.equal(net.convenienceCostPerHrGbp, null);
  assert.match(net.headline, /no extra journey time/i);

  // Zero raw HTML or rail jargon (NLC/CRS/OSI) in headlines.
  for (const item of [...res.nearby, ...res.suppressedNearby]) {
    assert.doesNotMatch(item.headline, /<|>/);
    assert.doesNotMatch(item.headline, /\b(NLC|CRS|OSI)\b/);
  }
});

test('skips distM=0, fareSaving<=0, mid-journey OSIs, and duplicate same-fare profiles', () => {
  const bgr = stn('Bethnal Green Rail');
  const bgWeaver = TFL_STATIONS.find((s) => s.id === '910GBTHNLGR');
  const bgCentral = TFL_STATIONS.find((s) => s.id === '940GZZLUBLG');

  const res = findNearbyStations({
    origin: bgr,
    dest: null,
    stations: [bgr, bgWeaver, bgCentral],
    maxWalkMin: 15,
    evaluateFare: ({ candidate }) => {
      if (candidate.id === bgr.id) throw new Error('Should never evaluate distM=0 self');
      return { savingPerDay: 0 };
    },
  });
  assert.equal(res.nearby.length, 0);
  assert.equal(res.suppressedNearby.length, 0);

  // Same saving across Bethnal Green Rail & Weaver collapses to one entry.
  const sameFare = findNearbyStations({
    origin: bgCentral,
    dest: null,
    stations: [bgr, bgWeaver],
    maxWalkMin: 15,
    evaluateFare: () => ({ savingPerDay: 1.0 }),
  });
  assert.equal(sameFare.nearby.length, 1);

  // Mid-journey OSIs excluded from walkStart/walkEnd.
  const osiSkipped = findNearbyStations({
    origin: bgCentral,
    dest: null,
    stations: [bgr, bgWeaver],
    maxWalkMin: 15,
    osiStationIds: [bgr.id, bgWeaver.id],
    evaluateFare: () => {
      throw new Error('OSI-excluded stations must not be evaluated');
    },
  });
  assert.equal(osiSkipped.evaluatedCount, 0);
});

test('direct walk works for short Central London hops and stays inside candidate cap', () => {
  const calls = [];
  const res = findNearbyStations({
    origin: stn('Euston'),
    dest: stn("King's Cross St Pancras"),
    stations: TFL_STATIONS,
    maxWalkMin: 15,
    evaluateFare: (args) => {
      calls.push(args);
      return args.which === 'direct' ? { savingPerDay: 3.0 } : { savingPerDay: 0.9 };
    },
  });
  assert.ok(res.directWalk);
  assert.equal(res.directWalk.which, 'direct');
  assert.equal(res.directWalk.worthWalking, true);
  assert.ok(calls.length <= MAX_NEARBY_CANDIDATES_CAP, `calls ${calls.length} <= ${MAX_NEARBY_CANDIDATES_CAP}`);
  assert.equal(res.evaluatedCount, calls.length);
});

test('Central London worst-case caps at <= 10 evaluations and completes in < 50 ms on 663 stations', () => {
  const origin = stn('Oxford Circus') || stn('Holborn');
  const dest = stn('Liverpool Street');
  let calls = 0;

  // Warm JIT once, then measure.
  findNearbyStations({
    origin,
    dest,
    stations: TFL_STATIONS,
    maxWalkMin: 30,
    evaluateFare: () => ({ savingPerDay: 0.8 }),
  });

  const t0 = performance.now();
  const res = findNearbyStations({
    origin,
    dest,
    stations: TFL_STATIONS,
    maxWalkMin: 30,
    evaluateFare: () => {
      calls++;
      return { savingPerDay: 0.8 };
    },
  });
  const elapsedMs = performance.now() - t0;

  assert.ok(calls <= 10, `Expected <= 10 evaluateFare calls, got ${calls}`);
  assert.ok(res.evaluatedCount <= 10);
  assert.ok(elapsedMs < 50, `Expected < 50 ms worst case, got ${elapsedMs.toFixed(2)} ms`);
});

test('NaN, null, and out-of-range coordinates are skipped cleanly with zero NaN propagation', () => {
  assert.equal(haversineMeters(NaN, -0.1, 51.5, -0.1), null);
  assert.equal(haversineMeters(51.5, Infinity, 51.5, -0.1), null);
  assert.equal(haversineMeters(99, -0.1, 51.5, -0.1), null);
  assert.equal(haversineMeters(51.5, -0.1, 51.5, 200), null);

  const origin = { id: 'O', name: 'Safe Start', zone: '2', lat: 51.51, lon: -0.12 };
  const stations = [
    { id: 'BAD1', name: 'NaN Lat', zone: '2', lat: NaN, lon: -0.12 },
    { id: 'BAD2', name: 'Missing Lon', zone: '2', lat: 51.51 },
    { id: 'BAD3', name: 'Out of Range', zone: '2', lat: 120, lon: -0.12 },
    { id: 'GOOD', name: 'Valid Alt', zone: '3', lines: ['Tube'], isTube: true, lat: 51.512, lon: -0.12 },
  ];
  const res = findNearbyStations({
    origin,
    dest: null,
    stations,
    maxWalkMin: 15,
    evaluateFare: () => ({ savingPerDay: 1.0 }),
  });
  assert.equal(res.skippedInvalidCoords, 3);
  assert.equal(res.nearby.length, 1);
  assert.equal(res.nearby[0].id, 'GOOD');
  assert.ok(Number.isFinite(res.nearby[0].distM));
  assert.ok(Number.isFinite(res.nearby[0].walkMin));
  assert.ok(Number.isFinite(res.nearby[0].convenienceCostPerHrGbp));
});

test('modules contain zero network calls, geolocation, or external routing APIs', () => {
  for (const rel of ['public/js/walk-barriers.js', 'public/js/nearby-stations.js']) {
    const src = readFileSync(rel, 'utf8');
    assert.doesNotMatch(src, /\bfetch\s*\(/, `${rel} must not call fetch()`);
    assert.doesNotMatch(src, /XMLHttpRequest/, `${rel} must not use XHR`);
    assert.doesNotMatch(src, /navigator\.geolocation/, `${rel} must not use geolocation`);
    assert.doesNotMatch(src, /https?:\/\//, `${rel} must not reference external URLs`);
    assert.doesNotMatch(src, /\bdocument\./, `${rel} must stay DOM-free`);
    assert.doesNotMatch(src, /\bwindow\./, `${rel} must stay DOM-free`);
  }
});
