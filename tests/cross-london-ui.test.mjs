import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatCrossFare,
  renderProvenancePill,
  renderRouteCardHtml,
  sanitizeRecentList,
  buildQuickPicks,
  readWalkPref,
  writeWalkPref,
} from '../public/js/view-cross-london.js';
import {
  clampZonesLimit,
  stepFreeBadgeHtml,
  computeZoneStats,
  buildCalculatorHandoff,
} from '../public/js/view-secondary.js';
import { validHHMM, validIsoDate } from '../public/js/view-planner.js';
import { findCrossLondonRoutes } from '../public/js/pathfinder.js';
import { FARE_PROVENANCE, DEFAULT_MAX_WALK_MIN } from '../public/js/data.js';
import { ensureTflZonesLoaded, getTflStations } from '../public/js/tfl-lookup.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('no duplicated escapeHtml/routeStripHtml and no inline style attributes in owned view controllers', () => {
  const cross = fs.readFileSync(path.join(ROOT, 'public/js/view-cross-london.js'), 'utf8');
  const planner = fs.readFileSync(path.join(ROOT, 'public/js/view-planner.js'), 'utf8');
  const secondary = fs.readFileSync(path.join(ROOT, 'public/js/view-secondary.js'), 'utf8');

  assert.equal(/function escapeHtml\s*\(/.test(cross), false, 'view-cross-london.js must not duplicate escapeHtml');
  assert.equal(/function routeStripHtml\s*\(/.test(cross), false, 'view-cross-london.js must not duplicate routeStripHtml');
  assert.equal(/function escapeHtml\s*\(/.test(planner), false, 'view-planner.js must not duplicate escapeHtml');
  assert.equal(/\bstyle="/.test(secondary), false, 'view-secondary.js must have zero inline style="" attributes');
  assert.equal(/LONDON_NODES\[/.test(cross), false, 'view-cross-london.js must not use raw LONDON_NODES[...] bracket lookups');
});

test('formatCrossFare and renderProvenancePill render null/missing fares honestly as Check contactless', () => {
  assert.equal(formatCrossFare(null, FARE_PROVENANCE.CHECK_CONTACTLESS), 'Check contactless');
  assert.equal(formatCrossFare(undefined, FARE_PROVENANCE.ZONE_ESTIMATE), 'Check contactless');
  assert.equal(formatCrossFare(NaN, FARE_PROVENANCE.ZONE_ESTIMATE), 'Check contactless');
  assert.equal(formatCrossFare(0, FARE_PROVENANCE.CHECK_CONTACTLESS), 'Check contactless');
  assert.equal(formatCrossFare(0, FARE_PROVENANCE.VERIFIED), '£0.00');
  assert.equal(formatCrossFare(3.1, FARE_PROVENANCE.ZONE_ESTIMATE), '£3.10');

  assert.match(renderProvenancePill(FARE_PROVENANCE.VERIFIED, 3.1), /Verified fare/);
  assert.match(renderProvenancePill(FARE_PROVENANCE.ZONE_ESTIMATE, 3.1), /Zone estimate/);
  assert.match(renderProvenancePill(FARE_PROVENANCE.CHECK_CONTACTLESS, null), /Check contactless/);
  assert.match(renderProvenancePill(FARE_PROVENANCE.ZONE_ESTIMATE, null), /Check contactless/);
});

test('primary Cross-London route cards use plain English with no raw NLC/OSI codes', () => {
  const ghr = findCrossLondonRoutes('GHR', 'ECT', { window: 'offpeak', ticketMedia: 'contactless', maxWalkMin: 10 });
  assert.equal(ghr.ok, true);
  assert.equal(ghr.sameRoute, true);
  const html = renderRouteCardHtml('Fastest and cheapest', 'is-positive-price', ghr.cheapest);
  assert.ok(html.includes('Free transfer outside barriers'));
  assert.ok(html.includes('route-strip'));
  assert.ok(html.includes('line-dot'));
  assert.equal(/\b(NLC|OSI|CRS)\b/.test(html), false, `Primary card leaked jargon: ${html}`);

  const hxx = findCrossLondonRoutes('HXX', 'LST', { window: 'offpeak', ticketMedia: 'contactless', maxWalkMin: 10 });
  assert.equal(hxx.fastest.fareGbp, null);
  const hxxHtml = renderRouteCardHtml('Fastest route', 'is-accent-price', hxx.fastest);
  assert.ok(hxxHtml.includes('Check contactless'));
  assert.equal(/£0\.00|£NaN/.test(hxxHtml), false);
});

test('sanitizeRecentList and buildQuickPicks reject poisoned localStorage entries and cap length', () => {
  const poisoned = [
    null,
    'PUT',
    ['PUT', 'EUS'],
    { from: '__proto__', to: 'EUS' },
    { from: 'constructor', to: 'EUS' },
    { from: '<img src=x>', to: 'EUS' },
    { from: 'PUT', to: 'PUT' },
    { from: 'ZZZ', to: 'EUS' },
    { from: 'PUT\n', to: 'EUS' },
    { from: 'PUT', to: 'EUS' },
    { from: 'put', to: 'eus' },
    { from: 'RMD', to: 'SRA' },
  ];
  assert.deepEqual(sanitizeRecentList(poisoned), [
    { from: 'PUT', to: 'EUS' },
    { from: 'RMD', to: 'SRA' },
  ]);
  const many = ['PUT', 'RMD', 'WIM', 'GHR', 'ECT', 'EUS', 'PAD', 'LST', 'CLJ', 'CNW', 'SRA', 'BFR', 'VIC', 'WAT']
    .map((f) => ({ from: f, to: 'KGX' }));
  assert.equal(sanitizeRecentList(many).length, 12);
  assert.equal(buildQuickPicks({ recent: many }).length, 4);
});

test('walk preference uses shared localStorage key and clamps via data.js', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
  assert.equal(readWalkPref(storage), DEFAULT_MAX_WALK_MIN);
  assert.equal(writeWalkPref(15, storage), 15);
  assert.equal(map.get('ticket-tapper-max-walk-min'), '15');
  assert.equal(readWalkPref(storage), 15);
  map.set('ticket-tapper-max-walk-min', '999');
  assert.equal(readWalkPref(storage), 30);
  map.set('ticket-tapper-max-walk-min', '-5');
  assert.equal(readWalkPref(storage), DEFAULT_MAX_WALK_MIN);
  map.set('ticket-tapper-max-walk-min', 'abc');
  assert.equal(readWalkPref(storage), DEFAULT_MAX_WALK_MIN);
});

test('view-secondary helpers: dynamic stats, pagination clamp, 4-state stepFree, duplicate hub handoff', async () => {
  await ensureTflZonesLoaded();
  const stats = computeZoneStats(getTflStations());
  assert.ok(stats.total >= 663, `Expected >= 663 stations, got ${stats.total}`);
  assert.ok(stats.tube > 0 && stats.overground > 0 && stats.elizabeth > 0 && stats.dlr > 0 && stats.tram > 0 && stats.nr > 0);
  assert.ok(stats.stepFree > 0 && stats.pinkReader > 0);

  assert.equal(clampZonesLimit(50_000, stats.total), stats.total);
  assert.equal(clampZonesLimit(-10, stats.total), 50);
  assert.equal(clampZonesLimit(NaN, stats.total), 50);

  assert.match(stepFreeBadgeHtml('full'), /pill pos.*Step-free/);
  assert.match(stepFreeBadgeHtml('partial'), /pill neutral.*Partial step-free/);
  assert.match(stepFreeBadgeHtml('none'), /pill neutral.*Not step-free/);
  assert.match(stepFreeBadgeHtml('unknown'), /pill neutral.*Step-free not confirmed/);

  const handoffZone = buildCalculatorHandoff(
    { from: 'London Euston', to: 'Hemel Hempstead', fromTflName: null, toTflName: null },
    { useCalc: 'TfL Zone 2', useName: 'West Hampstead', useId: '910GWHMDSTD', useTarget: 'from' }
  );
  assert.equal(handoffZone.from, 'TfL Zone 2');
  assert.equal(handoffZone.fromTflName, 'West Hampstead');
  assert.equal(handoffZone.fromTflId, '910GWHMDSTD');

  const handoffNr = buildCalculatorHandoff(
    { from: 'London Euston', to: 'Hemel Hempstead', fromTflName: null, toTflName: null },
    { useCalc: "NR:Shepherd's Bush", useName: "Shepherd's Bush", useId: '910GSHPDSB', useTarget: 'to' }
  );
  assert.equal(handoffNr.to, "NR:Shepherd's Bush");
  assert.equal(handoffNr.toTflName, "Shepherd's Bush");
  assert.equal(handoffNr.toTflId, '910GSHPDSB');
});

test('view-planner time and date validators reject invalid HH:MM and impossible calendar dates', () => {
  assert.equal(validHHMM('00:00'), '00:00');
  assert.equal(validHHMM('23:59'), '23:59');
  assert.equal(validHHMM('24:00'), null);
  assert.equal(validHHMM('12:60'), null);
  assert.equal(validHHMM('9:00'), null);
  assert.equal(validHHMM('ab:cd'), null);

  assert.equal(validIsoDate('2026-02-28'), '2026-02-28');
  assert.equal(validIsoDate('2026-02-31'), null);
  assert.equal(validIsoDate('2026-13-01'), null);
  assert.equal(validIsoDate('not-a-date'), null);
});
