import test from 'node:test';
import assert from 'node:assert/strict';
import { mineAnomalies, bestSplit, createPricer, RETURN, SINGLE } from '../scripts/miner/mine.mjs';
import { calculatorBest, paygPrice, routeLabels, sourceHash, tfl } from '../scripts/miner/app-context.mjs';
import { MINED_ANOMALIES as mined } from '../public/js/mined-anomalies-data.js';

const call = (crs, t) => ({ crs, arr: t, dep: t, pickUp: true, setDown: true });
const train = (uid, toc, stops) => ({ uid, headcode: '1A00', toc, calls: stops.map(([c, t]) => call(c, t)) });
const fare = (pence, over = {}) => ({
  ticket: 'SDS', name: 'Anytime Day Single', type: 'S', pence, restriction: '', route: '00000', boj: { out: true, ret: false }, ...over,
});

// Far - Out - Mid - London, with fares set per test
function run(fares, { trains, boj = {}, unsure = [], payg = () => null } = {}) {
  const ok = { ok: true };
  return mineAnomalies({
    book: { fares: (a, b) => fares[`${a}-${b}`] || [] },
    validity: {
      ticketValid: ({ restriction }) => (unsure.includes(restriction) ? { ok: false, unsure: true } : ok),
      routeValid: ({ route, train: t }) => (route === 'ONLYA' ? { ok: t.toc === 'AA' } : ok),
      routeInfo: (c) => ({ code: c, name: c, tocsOnly: c === 'ONLYA' ? ['AA'] : null }),
    },
    trains: trains || [train('1', 'AA', [['FAR', 605], ['OUT', 620], ['MID', 640], ['LON', 660]])],
    stations: [['Out', 'OUT', 3], ['Mid', 'MID', 2], ['London', 'LON', 1]].map(([name, crs, order]) => ({ name, crs, route: 'T', routes: ['T'], order })),
    nameOf: (c) => c,
    bojByRestriction: boj,
    calculatorBest: () => null,
    paygPrice: payg,
    tfl: { ...tfl, hubs: {} },
    routeLabels: {},
  });
}

test('Miner: short-start is found only when break of journey is allowed', () => {
  const cheap = (over) => ({ 'OUT-LON': [fare(2000)], 'FAR-LON': [fare(1500, over)] });
  const [row] = run(cheap()).shortStarts;
  assert.equal(row.from, 'Out');
  assert.equal(row.saving, 5);
  assert.equal(row.best.legs[0].from, 'FAR');
  assert.equal(run(cheap({ boj: { out: false, ret: false } })).shortStarts.length, 0);
  assert.equal(run(cheap({ restriction: 'XX' })).shortStarts.length, 0, 'unread restriction code');
  assert.equal(run(cheap({ restriction: 'XX' }), { boj: { XX: false } }).shortStarts.length, 0);
  assert.equal(run(cheap({ restriction: 'XX' }), { boj: { XX: true } }).shortStarts.length, 1);
});

test('Miner: splits need the train to call at the split station', () => {
  const fares = { 'OUT-LON': [fare(2000)], 'OUT-MID': [fare(600)], 'MID-LON': [fare(700)] };
  const [row] = run(fares).splits;
  assert.equal(row.best.price, 13);
  assert.match(row.rules[0], /must call at MID/);
  const fast = [train('2', 'AA', [['OUT', 620], ['LON', 650]])];
  assert.equal(run(fares, { trains: fast }).splits.length, 0);
});

test('Miner: a return split needs both trains to call there', () => {
  const out = train('1', 'AA', [['OUT', 620], ['MID', 640], ['LON', 660]]);
  const fares = { 'OUT-MID': 600, 'MID-LON': 700, 'MID-OUT': 600, 'LON-MID': 700 };
  const ctx = {
    book: { fares: (a, b) => (fares[`${a}-${b}`] ? [fare(fares[`${a}-${b}`])] : []) },
    validity: { ticketValid: () => ({ ok: true }), routeValid: () => ({ ok: true }) },
  };
  const slow = train('3', 'AA', [['LON', 900], ['MID', 920], ['OUT', 940]]);
  const fast = train('4', 'AA', [['LON', 900], ['OUT', 930]]);
  assert.equal(bestSplit(createPricer({ ...ctx, out, ret: slow }), out, slow, 0, 2, RETURN).pence, 2600);
  assert.equal(bestSplit(createPricer({ ...ctx, out, ret: fast }), out, fast, 0, 2, RETURN), null);
  assert.equal(bestSplit(createPricer({ ...ctx, out, ret: null }), out, null, 0, 2, SINGLE).pence, 1300);
});

test('Miner: operator-only gaps name both sides and need a rival on the route', () => {
  const fares = { 'OUT-LON': [fare(2000), fare(1200, { route: 'ONLYA' })] };
  const a = train('1', 'AA', [['OUT', 620], ['LON', 660]]);
  const b = train('2', 'BB', [['OUT', 625], ['LON', 650]]);
  const [row] = run(fares, { trains: [a, b] }).operatorGaps;
  assert.deepEqual([row.operatorsCheap, row.operatorsDear, row.saving], [['AA'], ['BB'], 8]);
  assert.equal(run(fares, { trains: [a] }).operatorGaps.length, 0);
});

test('Miner: doubtful tickets shrink a saving and contactless must be beaten', () => {
  const fares = { 'OUT-LON': [fare(2000), fare(1600, { restriction: 'QQ' })], 'FAR-LON': [fare(1500)] };
  assert.equal(run(fares, { unsure: ['QQ'] }).shortStarts[0].saving, 1);
  const plain = { 'OUT-LON': [fare(2000)], 'FAR-LON': [fare(1500)] };
  assert.equal(run(plain, { payg: () => 1700 }).shortStarts[0].saving, 2);
  assert.equal(run(plain, { payg: () => 1500 }).shortStarts.length, 0);
  assert.equal(run(plain, { payg: () => undefined }).shortStarts.length, 0, 'contactless accepted, price unknown');
});

test('Mined data is current, complete and consistent', () => {
  assert.equal(mined.meta.sourceHash, sourceHash(), 'public/js/mined-anomalies-data.js is stale: run `npm run build:mined-anomalies`');
  for (const key of ['shortStarts', 'splits', 'operatorGaps', 'superSplits']) {
    const rows = mined[key];
    assert.ok(rows.length > 0 && rows.length <= 25, key);
    rows.forEach((r, i) => {
      assert.equal(r.rank, i + 1);
      assert.ok(!i || rows[i - 1].saving >= r.saving);
      assert.ok(r.rules.length > 0);
      assert.equal(Math.round(r.best.legs.reduce((s, l) => s + l.price, 0) * 100), Math.round(r.best.price * 100));
      assert.equal(Math.round((r.direct.price - r.best.price) * 100), Math.round(r.saving * 100));
      if (key !== 'operatorGaps') assert.ok((paygPrice(r.input) ?? Infinity) > r.best.price * 100);
    });
  }
  assert.ok(mined.shortStarts.every((r) => r.boj.out));
  assert.ok(Object.keys(routeLabels).length > 0);
});

test('Mined data holds the known cases', () => {
  assert.ok(mined.shortStarts.some((r) => r.to === 'TfL Zone 2' && r.best.legs[0].from === 'Luton'), 'Luton Zones 1-2 short-start');
  const mk = mined.operatorGaps.find((r) => [r.fromCrs, r.toCrs].sort().join() === 'EUS,MKC');
  assert.deepEqual([mk.operatorsCheap, mk.operatorsDear], [['Avanti West Coast'], ['Lumo', 'London Northwestern']]);
});

test('Mined combinations beat the calculator on every published journey', () => {
  for (const r of mined.superSplits) {
    const calc = calculatorBest(r.input);
    assert.ok(calc == null || r.best.price * 100 < calc, `${r.from} to ${r.to}`);
  }
});
