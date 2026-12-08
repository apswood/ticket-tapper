import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRdmStation, buildRdmStationsModule } from '../scripts/sync-rdm-knowledgebase.mjs';
import { RDM_STATIONS, RDM_STATIONS_META, getRdmStationInfo } from '../public/js/rdm-stations.js';
import { PLANNER_FARES, PLANNER_FARES_META } from '../public/js/planner-fares.js';
import { checkTier, fareTiersBetween } from '../public/js/journey-planner.js';

test('RDM stations metadata enforces ADR-0007 Open Licence attribution and disclaimer', () => {
  assert.equal(RDM_STATIONS_META.publisher, 'Rail Delivery Group');
  assert.equal(RDM_STATIONS_META.attribution, 'National Rail');
  assert.match(RDM_STATIONS_META.nonEndorsement, /endorses/i);
  assert.match(RDM_STATIONS_META.disclaimer, /as is/i);
  assert.ok(RDM_STATIONS_META.stationCount >= 35);
});

test('RDM stations cover key multi-terminus & orbital hubs', () => {
  for (const crs of ['STP', 'KGX', 'MOG', 'WGC', 'PUT', 'EUS', 'CLJ', 'WIJ', 'WBP']) {
    const info = getRdmStationInfo(crs);
    assert.ok(info, `Missing CRS ${crs}`);
    assert.equal(info.crs, crs);
  }
  assert.equal(getRdmStationInfo('CLJ').pinkReader, true);
  assert.equal(getRdmStationInfo('WIJ').pinkReader, true);
  assert.equal(getRdmStationInfo('WBP').pinkReader, true);
});

test('normalizeRdmStation rejects invalid CRS codes and normalises step-free', () => {
  assert.equal(normalizeRdmStation({ crs: 'INVALID' }), null);
  const norm = normalizeRdmStation({ crsCode: 'kgx', stationName: 'Kings Cross', stepFreeAccess: 'wholeStation' });
  assert.equal(norm.crs, 'KGX');
  assert.equal(norm.stepFree, 'full');
  const mod = buildRdmStationsModule([norm], { source: 'test', generatedAt: '2026-12-07T00:00:00Z' });
  assert.match(mod, /Rail Delivery Group/);
  assert.match(mod, /National Rail/);
});

test('Planner fares carry attribution and well-formed barred times', () => {
  assert.equal(PLANNER_FARES_META.publisher, 'Rail Delivery Group');
  assert.equal(PLANNER_FARES_META.attribution, 'National Rail');
  for (const [pair, fares] of Object.entries(PLANNER_FARES)) {
    for (const f of fares) {
      assert.ok(f.price > 0, pair);
      for (const ranges of [...Object.values(f.weekday || {}), ...Object.values(f.weekend || {})]) {
        assert.ok(ranges.every(([a, b]) => a >= 0 && a <= b && b <= 1439), pair);
      }
    }
  }
});

test('Planner tickets follow the published restrictions', () => {
  const find = (from, to, code, toc) =>
    fareTiersBetween(from, to).find((t) => t.restrictionCode === code && (!toc || t.tocs?.includes(toc)));
  const ok = (tier, time, operatorCode, dayType) => checkTier(tier, time, { operatorCode, dayType }).valid;

  // B1: valid after 09:29, no evening bar
  const wgc = find('KGX', 'WGC', 'B1');
  assert.equal(ok(wgc, '09:12', 'GN'), false);
  assert.equal(ok(wgc, '17:12', 'GN'), true);
  assert.equal(ok(wgc, '08:12', 'GN', 'weekend'), true);

  // PZ: not leaving London 16:00-19:00
  const svg = find('KGX', 'SVG', 'PZ');
  assert.deepEqual(['15:12', '17:12', '19:30'].map((t) => ok(svg, t, 'GN')), [true, false, true]);

  // KM from Euston: from 10:30, not 16:00-19:00. MK to Euston: arrive from 13:00
  const lnr = find('EUS', 'MKC', 'KM', 'LM');
  assert.deepEqual(['10:00', '12:00', '17:00', '19:40'].map((t) => ok(lnr, t, 'LM')), [false, true, false, true]);
  assert.equal(ok(lnr, '12:00', 'VT'), false, 'LNR ticket on Avanti');
  const mk = find('MKC', 'EUS', 'MK', 'LM');
  assert.deepEqual(['11:00', '13:30'].map((t) => ok(mk, t, 'LM')), [false, true]);

  // Operator unknown or not seen on the route: barred if any operator is
  assert.equal(ok(svg, '17:12'), false);
  assert.equal(ok(svg, '17:12', 'GR'), false);
});
