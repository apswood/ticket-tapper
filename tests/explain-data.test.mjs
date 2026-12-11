import assert from 'node:assert/strict';
import test from 'node:test';

import { EXPLAIN_DATA as D } from '../public/js/explain-data.js';
import { appStations } from '../scripts/miner/app-context.mjs';
import { explainPairs, explainSourceHash } from '../scripts/explain/scope.mjs';

const fares = (from, to) => D.fares[`${from}${to}`] || [];

test('explain data is not stale (run `npm run build:explain-data` when the miner code changes)', () => {
  assert.equal(D.meta.sourceHash, explainSourceHash());
  assert.equal(D.meta.schemaVersion, 1);
});

test('explain data covers the in-scope pairs and nothing else', () => {
  const scope = new Set(explainPairs(appStations, { terminusOnly: D.meta.terminusOnly }).flatMap(([a, b]) => [`${a}${b}`, `${b}${a}`]));
  const keys = Object.keys(D.fares);
  assert.ok(keys.length > 1000, `only ${keys.length} directed pairs`);
  for (const k of keys) assert.ok(scope.has(k), `${k} is out of scope`);
  assert.equal(keys.length, D.meta.pairs);
  for (const k of keys) {
    assert.ok(D.stations[k.slice(0, 3)] && D.stations[k.slice(3)], `${k} has no station name`);
    // reversible fares exist both ways
    assert.ok(D.fares[k.slice(3) + k.slice(0, 3)], `${k} has no reverse direction`);
  }
});

test('every fare points at known tickets, routes, restrictions and operators', () => {
  for (const [k, list] of Object.entries(D.fares)) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i][1] >= list[i - 1][1], `${k} is not cheapest first`);
    for (const [ticket, pence, restriction, route, toc, boj, cards] of list) {
      assert.ok(Number.isInteger(cards) && cards >= 0 && cards < 1 << D.meta.railcards.length);
      assert.ok(D.tickets[ticket], `${k}: ticket ${ticket}`);
      assert.ok(Number.isInteger(pence) && pence > 0 && pence < 99900);
      assert.ok(!restriction || D.restrictions[restriction], `${k}: restriction ${restriction}`);
      assert.ok(D.routes[route], `${k}: route ${route}`);
      assert.ok(D.tocs[toc], `${k}: operator ${toc}`);
      assert.ok(boj >= 0 && boj <= 3);
    }
  }
});

test('Euston to Milton Keynes keeps the Lumo-only and Avanti-only walk-up fares', () => {
  for (const [from, to] of [['EUS', 'MKC'], ['MKC', 'EUS']]) {
    const f = fares(from, to);
    const has = (ticket, route, pence) => f.some((x) => x[0] === ticket && x[3] === route && x[1] === pence);
    assert.ok(has('LSO', '01476', 1750), `${from}${to} Lumo Off-Peak Single`);
    assert.ok(has('LSA', '01476', 2500), `${from}${to} Lumo Anytime Single`);
    assert.ok(has('LRO', '01476', 2500), `${from}${to} Lumo Off-Peak Return`);
    assert.ok(has('SOK', '00043', 1790), `${from}${to} Avanti-only Super Off-Peak Day Single`);
    assert.ok(has('SOK', '00000', 1920), `${from}${to} any permitted Super Off-Peak Day Single`);
    assert.ok(!f.some((x) => x[1] === 690), 'the £6.90 Lumo fixed-train fare is a quota fare and is not in the feed');
  }
  const info = D.routes['01476'];
  assert.deepEqual(info[1], ['LF'], 'route 01476 is Lumo only');
  assert.equal(D.tocs.FRS !== undefined, true);
  assert.deepEqual(D.routes['00043'][1], ['VT']);
  assert.ok(D.routes['00023'][2].includes('VT'), 'route 00023 excludes Avanti');
});

test('restriction bars are given by day type', () => {
  const [name, , , bars] = D.restrictions.MK;
  assert.match(name, /MKC-LONDON/);
  assert.ok(Array.isArray(bars.wd), 'MK bars on a weekday');
  assert.equal(bars.sa, 0, 'MK does not apply on a Saturday');
  assert.equal(bars.su, 0, 'or a Sunday');
  const departBars = bars.wd[1].filter((b) => b[0] === 'D').map((b) => [b[2], b[3]]);
  assert.ok(departBars.some(([from, to]) => from === 960 && to === 1139), 'no departures from London 16:00-18:59');
});

test('licence and basis strings are present', () => {
  assert.match(D.meta.licence, /Rail Delivery Group/);
  assert.match(D.meta.licence, /National Rail/);
  assert.match(D.meta.licence, /"as is"/);
  assert.match(D.meta.licence, /Neither endorses/);
  assert.match(D.meta.basis, /Quota fares/);
  assert.match(D.meta.faresSequence, /^\d+$/);
});

test('explainPairs: corridor pairs, Thameslink and Elizabeth line through pairs, terminus-only subset', () => {
  const all = explainPairs(appStations);
  const kinds = new Set(all.map((p) => p[2]));
  assert.deepEqual([...kinds].sort(), ['TL', 'XR', 'corridor']);
  const term = explainPairs(appStations, { terminusOnly: true });
  assert.ok(term.length < all.length && term.length > 100);
  const order = new Map(appStations.map((s) => [s.crs, s.order]));
  for (const [a, b] of term) assert.ok(order.get(a) === 1 || order.get(b) === 1);
  assert.ok(all.every(([a, b]) => a < b));
});
