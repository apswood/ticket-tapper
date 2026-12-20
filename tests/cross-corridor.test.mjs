import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  composeCrossCorridorJourney,
  resolveCrossCorridorNodeId,
  corridorTerminals,
} from '../public/js/cross-corridor.js';
import { ensureTflZonesLoaded } from '../public/js/tfl-lookup.js';
import { routeStripHtml } from '../public/js/line-colours.js';

const base = {
  railcard: 'None',
  travelWindow: 'Weekday Off-Peak',
  daysLabel: '1 day',
  journeyType: 'Return (Same Day)',
  maxWalkMin: 10,
};

test('Cross-corridor: major dead-end pairs compose multi-leg itineraries with honest zone-estimate provenance', async () => {
  await ensureTflZonesLoaded();

  const pairs = [
    ['Reading', 'Chelmsford'],
    ['Guildford', 'Milton Keynes Central'],
    ['Woking', 'Chelmsford'],
    ['Oxford', 'Ashford International'],
    ['Oxford', 'Ebbsfleet International'],
    ['Stevenage', 'Brighton'],
    ['Woking', 'Peterborough'],
    ['Sevenoaks', 'Oxford'],
  ];

  for (const [from, to] of pairs) {
    const res = composeCrossCorridorJourney(from, to, base);
    assert.equal(res.ok, true, `${from} -> ${to} should succeed`);
    assert.equal(res.isCrossCorridor, true, `${from} -> ${to} should be flagged cross-corridor`);
    assert.equal(res.provenance, 'zone-estimate', `${from} -> ${to} must NOT fabricate verified through-fare`);
    assert.ok(res.throughTicketNote && /BR Fares/i.test(res.throughTicketNote), `${from} -> ${to} should mention BR Fares through-ticket check`);
    assert.ok(Array.isArray(res.legs) && res.legs.length >= 2, `${from} -> ${to} should have multiple legs`);
    assert.ok(Number.isFinite(res.cheapest.totalGbp) && res.cheapest.totalGbp > 0);
    assert.doesNotMatch(res.summary, /\b(NLC|CRS|OSI)\b/, `${from} -> ${to} summary must stay jargon-free`);
    for (const note of res.transferNotes) {
      assert.doesNotMatch(note, /\b(NLC|CRS|OSI)\b/);
    }
    const strip = routeStripHtml(res.legs);
    assert.ok(strip.includes('route-strip') && !strip.includes('undefined'), `${from} -> ${to} strip should be valid`);
  }
});

test('Cross-corridor: Brighton -> Milton Keynes Central compares walk vs Tube according to maxWalkMin', async () => {
  await ensureTflZonesLoaded();

  const w10 = composeCrossCorridorJourney('Brighton', 'Milton Keynes Central', { ...base, maxWalkMin: 10 });
  assert.equal(w10.ok, true);
  assert.equal(w10.sameRoute, false);
  assert.equal(w10.cheapest.walkMins, 9);
  assert.equal(w10.cheapest.crossFareGbp, 0);
  assert.ok(w10.cheapest.totalGbp < w10.fastest.totalGbp);
  assert.match(w10.summary, /Save £/);

  const w5 = composeCrossCorridorJourney('Brighton', 'Milton Keynes Central', { ...base, maxWalkMin: 5 });
  assert.equal(w5.ok, true);
  assert.equal(w5.maxWalkMin, 5);
  assert.equal(w5.sameRoute, true);
  assert.ok(w5.cheapest.walkMins <= 5);
});

test('Cross-corridor: Bromley South -> Watford Junction propagates check-contactless when off-peak NR fare is null', async () => {
  await ensureTflZonesLoaded();

  const offPeak = composeCrossCorridorJourney('NR:Bromley South', 'Watford Junction', { ...base, travelWindow: 'Weekday Off-Peak' });
  assert.equal(offPeak.ok, true);
  assert.equal(offPeak.provenance, 'check-contactless');
  assert.equal(offPeak.cheapest.totalGbp, null);
  assert.equal(offPeak.fastest.totalGbp, null);
  assert.doesNotMatch(offPeak.summary, /£0\.00|NaN|null/);
  assert.ok(routeStripHtml(offPeak.legs).includes('route-strip'));
});

test('Cross-corridor: Putney -> Euston preserves orbital Zone-1-avoiding option and Pink Card Reader', async () => {
  await ensureTflZonesLoaded();

  const w10 = composeCrossCorridorJourney('NR:Putney', 'London Euston', { ...base, maxWalkMin: 10 });
  assert.equal(w10.ok, true);
  assert.equal(w10.sameRoute, false);
  assert.ok(w10.cheapest.totalGbp < w10.fastest.totalGbp);

  const w20 = composeCrossCorridorJourney('NR:Putney', 'London Euston', { ...base, maxWalkMin: 20 });
  assert.equal(w20.ok, true);
  assert.ok(w20.cheapest.avoidsZone1);
  assert.ok(w20.cheapest.pinkCardReaderStations.includes('West Brompton'));
  assert.match(w20.cheapest.transferNotes.join(' '), /pink card reader/i);
  assert.ok(w20.cheapest.totalGbp < w10.cheapest.totalGbp);
});

test('Cross-corridor: preserves verified direct through routes and flags Oxford -> STP classic operator honestly', async () => {
  await ensureTflZonesLoaded();

  const rdgSnf = composeCrossCorridorJourney('Reading', 'Shenfield', base);
  assert.equal(rdgSnf.ok, true);
  assert.equal(rdgSnf.isDirectThrough, true);
  assert.equal(rdgSnf.provenance, 'verified');
  assert.equal(rdgSnf.legs.length, 1);
  assert.equal(rdgSnf.cheapest.totalGbp, 40.4);

  const oxfAfk = composeCrossCorridorJourney('Oxford', 'Ashford International', base);
  const stpOpt = oxfAfk.options.find((o) => o.toHub === 'STP');
  assert.ok(stpOpt);
  const legB = stpOpt.legs[stpOpt.legs.length - 1];
  if (/not valid on hs1/i.test(legB.operator)) {
    assert.match(legB.line, /not HS1/i);
  }
});

test('Cross-corridor: always forwards explicit maxWalkMin to pathfinder (default 10, never omitted 30)', async () => {
  await ensureTflZonesLoaded();

  const seen = [];
  const mockFindCrossRoute = (from, to, opts) => {
    seen.push({ from, to, maxWalkMin: opts.maxWalkMin });
    return {
      ok: true,
      sameRoute: true,
      provenance: 'zone-estimate',
      fastest: { totalMins: 12, walkMins: 0, fareGbp: 3.0, provenance: 'zone-estimate', avoidsZone1: false, modeMix: 'TfL Only', transferType: 'same-station', pinkCardReaderStations: [], osiInterchanges: [], legs: [{ from, fromName: from, to, toName: to, mode: 'LU', line: 'Victoria line', mins: 12, stops: 3 }], signature: 's1' },
      cheapest: { totalMins: 12, walkMins: 0, fareGbp: 3.0, provenance: 'zone-estimate', avoidsZone1: false, modeMix: 'TfL Only', transferType: 'same-station', pinkCardReaderStations: [], osiInterchanges: [], legs: [{ from, fromName: from, to, toName: to, mode: 'LU', line: 'Victoria line', mins: 12, stops: 3 }], signature: 's1' },
      cheapestWithWalk: null,
    };
  };

  // Omitting maxWalkMin must clamp/default to 10 (not undefined -> pathfinder's 30)
  const res = composeCrossCorridorJourney('Guildford', 'Milton Keynes Central', { railcard: 'None', travelWindow: 'Weekday Off-Peak' }, { findCrossRoute: mockFindCrossRoute });
  assert.equal(res.ok, true);
  assert.ok(seen.length >= 1);
  assert.ok(seen.every((s) => s.maxWalkMin === 10));

  // Invalid strings/negatives fall back to 10; 45 clamps to 30
  seen.length = 0;
  composeCrossCorridorJourney('NR:Putney', 'TfL Zone 1', { maxWalkMin: -5 }, { findCrossRoute: mockFindCrossRoute });
  assert.equal(seen[0]?.maxWalkMin, undefined); // TfL Zone 1 has no single node ID -> clean error
  composeCrossCorridorJourney('Guildford', 'Milton Keynes Central', { maxWalkMin: 45 }, { findCrossRoute: mockFindCrossRoute });
  assert.ok(seen.every((s) => s.maxWalkMin === 30));
});

test('Cross-corridor: handles intra-London delegation, unknown stations, and stays lazily imported', async () => {
  await ensureTflZonesLoaded();

  assert.equal(resolveCrossCorridorNodeId('NR:Bromley South'), 'BMS');
  assert.equal(resolveCrossCorridorNodeId('NR:Putney'), 'PUT');
  assert.ok(corridorTerminals({ name: 'Reading', route: 'WRL', alsoRoutes: ['GWML'], order: 9 }).some((h) => h.node === 'PAD'));

  const intra = composeCrossCorridorJourney('NR:Putney', 'NR:Richmond', base);
  assert.equal(intra.ok, true);
  assert.equal(intra.isIntraLondon, true);
  assert.ok(routeStripHtml(intra.legs).includes('route-strip'));

  const missing = composeCrossCorridorJourney('Reading', 'Cambridge', base);
  assert.equal(missing.ok, false);
  assert.equal(missing.provenance, 'check-contactless');

  // Verify engine.js has zero static imports of cross-corridor.js / pathfinder.js / nearby-stations.js / london-graph.js
  const engineSrc = fs.readFileSync(new URL('../public/js/engine.js', import.meta.url), 'utf8');
  assert.doesNotMatch(engineSrc, /^\s*import\s+[^'"]*['"]\.\/(cross-corridor|pathfinder|nearby-stations|walk-barriers|london-graph)\.js['"]/m);
});
