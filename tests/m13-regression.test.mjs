import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';

import {
  ensureTflZonesLoaded,
  getTflStations,
  getTflStationByName,
  getTflStationsByName,
  mapTflStationToCalculator,
  resolveStation,
} from '../public/js/tfl-lookup.js';
import { evaluateJourney } from '../public/js/engine.js';
import { composeCrossCorridorJourney } from '../public/js/cross-corridor.js';
import { estimateWalk, crossesThames, STEP_FREE_WALK_PACE_MPM } from '../public/js/walk-barriers.js';
import { clampWalkMinutes, buildSafeExternalUrl, FARE_PROVENANCE } from '../public/js/data.js';

const fixture = JSON.parse(
  fs.readFileSync(new URL('./fixtures/z16-journeys.json', import.meta.url), 'utf8')
);
const VALID_PROVENANCE = new Set(Object.values(FARE_PROVENANCE));

test.before(async () => {
  await ensureTflZonesLoaded();
});

test('M13 TfL station dataset meets minimum Z1-6 count', () => {
  const stations = getTflStations();
  assert.ok(
    stations.length >= fixture.meta.minTflStationCount,
    `Expected >= ${fixture.meta.minTflStationCount} TfL stations, got ${stations.length}`
  );
});

test('M13 intra-London Z1-6 golden journeys match fares, provenance and latency budget', () => {
  // Warm up lazy index once before timing steady-state per-journey latency.
  evaluateJourney(fixture.intraLondon[0].input);
  for (const tc of fixture.intraLondon) {
    const t0 = performance.now();
    const res = evaluateJourney(tc.input);
    const ms = performance.now() - t0;

    assert.equal(res.sameStation, tc.expect.sameStation, `${tc.id}: sameStation`);
    assert.equal(res.winner?.daily, tc.expect.daily, `${tc.id}: winner.daily`);
    assert.equal(res.winner?.provenance, tc.expect.provenance, `${tc.id}: provenance`);
    assert.ok(VALID_PROVENANCE.has(res.winner?.provenance), `${tc.id}: valid provenance enum`);
    assert.ok(ms < fixture.meta.latencyBudgetMs, `${tc.id}: took ${ms.toFixed(1)} ms (budget ${fixture.meta.latencyBudgetMs} ms)`);
  }
});

test('M13 Z4-6 National Rail stations resolve and price correctly', () => {
  for (const tc of fixture.nrZ4To6) {
    const stn = resolveStation(tc.stationId);
    assert.ok(stn, `${tc.id}: station should resolve`);
    assert.equal(stn.name, tc.expect.name, `${tc.id}: name`);
    assert.equal(stn.zone, tc.expect.zone, `${tc.id}: zone`);
    assert.equal(stn.isNr, tc.expect.isNr, `${tc.id}: isNr`);
    if (tc.expect.crs) {
      assert.equal(stn.crs, tc.expect.crs, `${tc.id}: crs`);
    }
    if (tc.journey && tc.expectJourney) {
      const res = evaluateJourney(tc.journey);
      assert.equal(res.sameStation, tc.expectJourney.sameStation, `${tc.id}: sameStation`);
      assert.equal(res.winner?.daily, tc.expectJourney.daily, `${tc.id}: daily`);
      assert.equal(res.winner?.provenance, tc.expectJourney.provenance, `${tc.id}: provenance`);
    }
  }
});

test('M13 dual-zone stations map cleanly and evaluate without throwing', () => {
  const base = {
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  };
  for (const tc of fixture.dualZone) {
    const fromStn = getTflStationByName(tc.fromName);
    const toStn = getTflStationByName(tc.toName);
    assert.ok(fromStn && toStn, `${tc.id}: stations exist`);
    assert.equal(fromStn.zone, tc.expect.fromZone, `${tc.id}: fromZone`);
    assert.equal(toStn.zone, tc.expect.toZone, `${tc.id}: toZone`);

    const fromCalc = mapTflStationToCalculator(fromStn).calcStation;
    const toCalc = mapTflStationToCalculator(toStn).calcStation;
    assert.equal(fromCalc, tc.expect.fromCalcStation, `${tc.id}: fromCalcStation`);
    assert.equal(toCalc, tc.expect.toCalcStation, `${tc.id}: toCalcStation`);

    const res = evaluateJourney({
      ...base,
      from: fromCalc,
      fromTflName: tc.fromName,
      to: toCalc,
      toTflName: tc.toName,
    });
    assert.equal(res.sameStation, tc.expect.sameStation, `${tc.id}: sameStation`);
    assert.equal(res.winner?.daily, tc.expect.daily, `${tc.id}: daily`);
    assert.equal(res.winner?.provenance, tc.expect.provenance, `${tc.id}: provenance`);
  }
});

test('M13 cross-corridor journeys compose routes without MISMATCH dead-ends', () => {
  const base = {
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  };
  // Warm lazy indexes/JIT once before measuring steady-state per-query latency
  composeCrossCorridorJourney('Reading', 'Chelmsford', base);

  for (const tc of fixture.crossCorridor) {
    const t0 = performance.now();
    const cc = composeCrossCorridorJourney(tc.from, tc.to, base);
    const ms = performance.now() - t0;

    assert.ok(cc, `${tc.id}: composeCrossCorridorJourney returned result`);
    assert.equal(cc.ok, tc.expect.ok, `${tc.id}: ok`);
    assert.ok(
      Array.isArray(cc.options) && cc.options.length >= tc.expect.minOptions,
      `${tc.id}: expected >= ${tc.expect.minOptions} options, got ${cc.options?.length}`
    );
    assert.equal(cc.sameRoute, tc.expect.sameRoute, `${tc.id}: sameRoute`);
    assert.equal(cc.provenance, tc.expect.provenance, `${tc.id}: provenance`);
    if (tc.expect.fromHub) assert.equal(cc.options[0].fromHub, tc.expect.fromHub, `${tc.id}: fromHub`);
    if (tc.expect.toHub) assert.equal(cc.options[0].toHub, tc.expect.toHub, `${tc.id}: toHub`);
    assert.ok(ms < fixture.meta.latencyBudgetMs, `${tc.id}: took ${ms.toFixed(1)} ms (budget ${fixture.meta.latencyBudgetMs} ms)`);
  }
});

test('M13 Thames-barrier negative walks and Woolwich foot-tunnel caveat', () => {
  const stations = getTflStations();
  const findStn = (name) => stations.find((s) => s.name.toLowerCase() === name.toLowerCase());

  for (const tc of fixture.thamesBarriers) {
    const fromStn = findStn(tc.fromName);
    const toStn = findStn(tc.toName);
    assert.ok(fromStn && toStn, `${tc.id}: endpoints exist`);
    assert.equal(crossesThames(fromStn.lat, fromStn.lon, toStn.lat, toStn.lon), tc.expect.crossesThames, `${tc.id}: crossesThames`);

    const walk = estimateWalk(fromStn, toStn);
    assert.equal(walk.ok, tc.expect.ok, `${tc.id}: walk.ok`);
    assert.equal(walk.barrierBlocked, tc.expect.barrierBlocked, `${tc.id}: barrierBlocked`);
    assert.equal(walk.barrierApplied, tc.expect.barrierApplied, `${tc.id}: barrierApplied`);
    assert.ok(
      String(walk.crossingName || '').includes(tc.expect.crossingIncludes),
      `${tc.id}: crossingName "${walk.crossingName}" should include "${tc.expect.crossingIncludes}"`
    );
    if (tc.expect.requiresStepFreeCaveat) {
      assert.ok(walk.stepFreeCaveat && walk.stepFreeCaveat.length > 0, `${tc.id}: stepFreeCaveat expected`);
      const slowWalk = estimateWalk(fromStn, toStn, { stepFree: true });
      assert.equal(slowWalk.paceMpm, STEP_FREE_WALK_PACE_MPM, `${tc.id}: step-free pace applied`);
      assert.ok(slowWalk.walkMin > walk.walkMin, `${tc.id}: step-free walk is slower`);
    }
  }
});

test('M13 Battersea Power Station name integrity and all 6 duplicate hubs disambiguate', () => {
  const { batterseaPowerStation, duplicateHubs } = fixture.nameIntegrity;
  const stations = getTflStations();

  const bps = stations.find((s) => s.id === batterseaPowerStation.id);
  assert.ok(bps, 'Battersea Power Station entry exists');
  assert.equal(bps.name, batterseaPowerStation.exactName);
  assert.ok(!stations.some((s) => s.name === batterseaPowerStation.forbiddenName), 'No truncated "Battersea Power"');

  for (const hub of duplicateHubs) {
    const hits = getTflStationsByName(hub.name);
    assert.ok(hits.length >= hub.minCount, `${hub.name}: expected >= ${hub.minCount} entries, got ${hits.length}`);
    for (const h of hits) {
      assert.ok(h.qualifier && h.qualifier.trim().length > 0, `${hub.name} (${h.id}): missing qualifier`);
    }
    const uniqueQualifiers = new Set(hits.map((h) => h.qualifier));
    assert.equal(uniqueQualifiers.size, hits.length, `${hub.name}: qualifiers must be distinct`);
  }
});

test('M13 clampWalkMinutes and buildSafeExternalUrl handle edge cases safely', () => {
  for (const tc of fixture.securityHelpers.clampWalkMinutes) {
    assert.equal(clampWalkMinutes(tc.input), tc.expected, `clampWalkMinutes(${JSON.stringify(tc.input)})`);
  }
  assert.equal(clampWalkMinutes(NaN), 10, 'clampWalkMinutes(NaN)');
  assert.equal(clampWalkMinutes(undefined), 10, 'clampWalkMinutes(undefined)');
  assert.equal(clampWalkMinutes(Infinity), 10, 'clampWalkMinutes(Infinity)');
  for (const tc of fixture.securityHelpers.buildSafeExternalUrl) {
    const got = buildSafeExternalUrl(tc.input);
    if (tc.valid) {
      assert.ok(typeof got === 'string' && got.startsWith('https://'), `Expected valid URL for ${tc.input}, got ${got}`);
    } else {
      assert.equal(got, null, `Expected null for unsafe URL ${tc.input}, got ${got}`);
    }
  }
});
