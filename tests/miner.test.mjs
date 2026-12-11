import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  mineAnomalies,
  bestSplit,
  createPricer,
  representativeTrains,
  matchReturnTrains,
  WEEKEND_WINDOWS,
  RETURN,
  SINGLE,
} from '../scripts/miner/mine.mjs';
import { loadTrainsByDate } from '../scripts/miner/timetable.mjs';
import { loadValidity } from '../scripts/miner/validity.mjs';
import { calculatorBest, paygPrice, routeLabels, sourceHash, tfl } from '../scripts/miner/app-context.mjs';
import { MINED_ANOMALIES as mined } from '../public/js/mined-anomalies-data.js';

const call = (crs, t) => ({ crs, arr: t, dep: t, pickUp: true, setDown: true });
const train = (uid, toc, stops) => ({ uid, headcode: '1A00', toc, calls: stops.map(([c, t]) => call(c, t)) });
const fare = (pence, over = {}) => ({
  ticket: 'SDS', name: 'Anytime Day Single', type: 'S', pence, restriction: '', route: '00000', boj: { out: true, ret: false }, ...over,
});

// Far - Out - Mid - London, with fares set per test
function run(fares, { trains, boj = {}, unsure = [], payg = () => null, ticketValid, stations, windows, weekend, mustPass } = {}) {
  const ok = { ok: true };
  return mineAnomalies({
    book: { fares: (a, b, opt) => fares[`${a}-${opt?.dest || b}`] || [] },
    validity: {
      ticketValid: ticketValid || (({ restriction }) => (unsure.includes(restriction) ? { ok: false, unsure: true } : ok)),
      routeValid: ({ route, train: t }) => (route === 'ONLYA' ? { ok: t.toc === 'AA' } : route === 'ONLYB' ? { ok: t.toc === 'BB' } : ok),
      routeInfo: (c) => ({ code: c, name: c, tocsOnly: c === 'ONLYA' ? ['AA'] : c === 'ONLYB' ? ['BB'] : null }),
      ...(mustPass ? { mustPass } : {}),
    },
    trains: trains || [train('1', 'AA', [['FAR', 605], ['OUT', 620], ['MID', 640], ['LON', 660]])],
    stations:
      stations ||
      [['Out', 'OUT', 3], ['Mid', 'MID', 2], ['London', 'LON', 1]].map(([name, crs, order]) => ({
        name, crs, route: 'T', routes: ['T'], order,
      })),
    nameOf: (c) => c,
    bojByRestriction: boj,
    calculatorBest: () => null,
    paygPrice: payg,
    tfl: { ...tfl, hubs: {} },
    routeLabels: {},
    windows,
    weekend,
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

test('Miner (TICK-P09-06): a split part can use a ticket to a station past the split, with break of journey', () => {
  // No Out-Mid fare at all, but Out to Branch (one stop past Mid on another line, always via Mid) is cheap
  const main = train('1', 'AA', [['OUT', 620], ['MID', 640], ['LON', 660]]);
  const branch = train('2', 'BB', [['MID', 700], ['BR1', 710]]);
  const fares = { 'OUT-LON': [fare(2000)], 'OUT-BR1': [fare(500)], 'MID-LON': [fare(700)] };
  const via = (a, b, x) => a === 'OUT' && b === 'BR1' && x === 'MID';
  const [row] = run(fares, { trains: [main, branch], mustPass: via }).splits;
  assert.equal(row.best.price, 12);
  assert.deepEqual(row.best.legs[0].printed, { from: 'OUT', to: 'BR1' });
  assert.match(row.best.legs[0].ticket, /ticket OUT to BR1/);
  assert.ok(row.rules.some((r) => /Break of journey is allowed/.test(r)));
  // Not without break of journey, and not when the ticket need not go via the split station
  const noBoj = { ...fares, 'OUT-BR1': [fare(500, { boj: { out: false, ret: false } })] };
  assert.equal(run(noBoj, { trains: [main, branch], mustPass: via }).splits.length, 0);
  assert.equal(run(fares, { trains: [main, branch], mustPass: () => false }).splits.length, 0);
});

test('Miner (TICK-P09-06): the fewest tickets within 50p of the cheapest is offered too', () => {
  const t = train('1', 'AA', [['OUT', 620], ['MID', 630], ['BBB', 640], ['LON', 660]]);
  const fares = {
    'OUT-LON': [fare(3000)], 'OUT-MID': [fare(500)], 'MID-BBB': [fare(500)], 'BBB-LON': [fare(500)], 'OUT-BBB': [fare(1030)],
  };
  const [row] = run(fares, { trains: [t] }).splits.filter((r) => r.from === 'Out' && r.to === 'London');
  assert.equal(row.best.price, 15);
  assert.equal(row.best.legs.length, 3);
  assert.equal(row.simpler.price, 15.3);
  assert.equal(row.simpler.legs.length, 2);
  assert.ok(row.rules.some((r) => r === 'Or 2 tickets for £15.30, within 50p of the cheapest.'));
  // 60p dearer is not offered
  const far = { ...fares, 'OUT-BBB': [fare(1060)] };
  assert.equal(run(far, { trains: [t] }).splits.find((r) => r.from === 'Out' && r.to === 'London').simpler, undefined);
});

test('Miner (TICK-P09-12): a Day Travelcard as the last part, and contactless from outside the zones', () => {
  const tc = (pence) => fare(pence, { ticket: 'ADT', name: 'Anytime Day Travelcard', type: 'R' });
  const fares = { 'OUT-LON': [fare(3000)], 'OUT-MID': [fare(500)], 'MID-0035': [tc(1200)] };
  const zone1 = (rows) => rows.superSplits.find((r) => r.from === 'Out' && r.to === 'TfL Zone 1' && r.journeyType === SINGLE);
  const card = zone1(run(fares));
  assert.equal(card.best.price, 17);
  assert.match(card.best.legs[1].ticket, /Anytime Day Travelcard \(ADT\), Zones 1-6/);
  assert.ok(card.rules.some((r) => /Day Travelcard covers the rest of the way and any Tube or bus in Zones 1-6/.test(r)));
  // Contactless from Mid (outside the zones, but it takes contactless): rail to Mid, then touch in
  const payg = (input) => (input.from === 'Mid' && input.to === 'TfL Zone 1' ? 900 : null);
  const tap = zone1(run({ 'OUT-LON': [fare(3000)], 'OUT-MID': [fare(500)] }, { payg }));
  assert.equal(tap.best.price, 14);
  assert.equal(tap.best.legs[1].kind, 'payg');
  assert.ok(tap.rules.some((r) => /Get off at MID and touch in with contactless \(you have to leave the train/.test(r)));
});

test('Miner (TICK-P09-12): a Travelcard is suggested for more Tube trips only when it beats the daily cap', () => {
  const tc = (pence) => fare(pence, { ticket: 'ADT', name: 'Anytime Day Travelcard', type: 'R' });
  // Cheapest for one trip: rail to Mid + rail to London + Tube. With two more Tube trips the Travelcard from Mid wins.
  const base = { 'OUT-LON': [fare(3000)], 'OUT-MID': [fare(500)], 'MID-LON': [fare(600)] };
  const zone1 = (rows) => rows.superSplits.find((r) => r.from === 'Out' && r.to === 'TfL Zone 1' && r.journeyType === SINGLE);
  const near = zone1(run({ ...base, 'MID-0035': [tc(1000)] }));
  assert.ok(near.rules.some((r) => /^Making 2 more Tube trips that day\? Then .*Travelcard.* works out cheaper at £15\.00 in all/.test(r)), near.rules.join(' | '));
  // A dear Travelcard is not suggested
  const dear = zone1(run({ ...base, 'MID-0035': [tc(2500)] }));
  assert.ok(!dear.rules.some((r) => /more Tube trips/.test(r)));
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
  assert.ok(mined.shortStarts.some((r) => r.to === 'TfL Zone 2'), 'Zones 1-2 short-start');
  const mk = mined.operatorGaps.find((r) => [r.fromCrs, r.toCrs].sort().join() === 'EUS,MKC');
  assert.deepEqual([mk.operatorsCheap, mk.operatorsDear], [['Avanti West Coast'], ['Lumo', 'London Northwestern']]);
  // TICK-P09-10: out one day and back another, one open return beats a single each way
  const open = mined.openReturns.find((r) => [r.fromCrs, r.toCrs].sort().join() === 'EUS,MKC');
  assert.ok(open && open.best.price < open.direct.price, 'Milton Keynes open return');
  // TICK-P09-09: journeys with a change, split at the change station, on the real data
  const change = mined.splits.find((r) => r.change);
  assert.ok(change, 'a journey with a change');
  assert.equal(change.best.legs.length, 2);
  assert.equal(change.best.legs[0].to, change.best.legs[1].from);
  assert.equal(change.exampleTrain.change.at, change.change);
});

test('Mined combinations beat the calculator on every published journey', () => {
  for (const r of mined.superSplits) {
    const calc = calculatorBest(r.input);
    assert.ok(calc == null || r.best.price * 100 < calc, `${r.from} to ${r.to}`);
  }
});

test('Miner: mixed-time days mine Peak Out, Evening Back and Off-Peak Out, Peak Back as returns only', () => {
  const peakOut = train('P1', 'AA', [['OUT', 450], ['MID', 470], ['LON', 490]]); // 07:30
  const offOut = train('O1', 'AA', [['OUT', 620], ['MID', 640], ['LON', 660]]); // 10:20
  const peakRet = train('P2', 'AA', [['LON', 1050], ['MID', 1070], ['OUT', 1090]]); // 17:30
  const eveRet = train('E1', 'AA', [['LON', 1170], ['MID', 1190], ['OUT', 1210]]); // 19:30

  const fares = {
    'OUT-LON': [fare(2550), fare(1400, { ticket: 'CDS', name: 'Off-Peak Day Single', restriction: 'EV' })],
    'LON-OUT': [fare(2550), fare(1200, { ticket: 'CDS', name: 'Off-Peak Day Single', restriction: 'EV' })],
    'OUT-MID': [fare(1600), fare(600, { ticket: 'CDS', name: 'Off-Peak Day Single', restriction: 'OP' })],
    'MID-LON': [fare(750), fare(500, { ticket: 'CDS', name: 'Off-Peak Day Single', restriction: 'OP' })],
    'LON-MID': [fare(1500), fare(450, { ticket: 'CDS', name: 'Off-Peak Day Single', restriction: 'EV' })],
    'MID-OUT': [fare(1500), fare(450, { ticket: 'CDS', name: 'Off-Peak Day Single', restriction: 'EV' })],
  };
  const ticketValid = ({ restriction, train: t, fromIdx }) => {
    const dep = t.calls[fromIdx].dep;
    if (restriction === 'OP') return { ok: dep >= 570 }; // valid from 09:30
    if (restriction === 'EV') return { ok: dep >= 570 && (dep < 960 || dep >= 1140) }; // valid off-peak & after 19:00
    return { ok: true };
  };

  const res = run(fares, { trains: [peakOut, offOut, peakRet, eveRet], ticketValid });
  const mixedSplits = res.all.splits.filter(
    (r) => r.fromCrs === 'OUT' && r.toCrs === 'LON' && (r.window === 'Peak Out, Evening Back' || r.window === 'Off-Peak Out, Peak Back')
  );
  assert.ok(mixedSplits.every((r) => r.journeyType === RETURN), 'mixed windows must not emit singles');

  const peakEve = mixedSplits.find((r) => r.window === 'Peak Out, Evening Back');
  assert.ok(peakEve, 'Peak Out, Evening Back split found');
  assert.equal(peakEve.direct.price, 37.5); // 25.50 out SDS + 12.00 back CDS
  assert.equal(peakEve.best.price, 32.5); // (16.00 + 7.50) out + (4.50 + 4.50) back
  assert.equal(peakEve.exampleTrain.dep, '07:30');
  assert.equal(peakEve.exampleTrain.returnDep, '19:30');

  const offPeak = mixedSplits.find((r) => r.window === 'Off-Peak Out, Peak Back');
  assert.ok(offPeak, 'Off-Peak Out, Peak Back split found');
  assert.equal(offPeak.direct.price, 39.5); // 14.00 out CDS + 25.50 back SDS
  assert.equal(offPeak.best.price, 36.5); // (6.00 + 5.00) out + 25.50 direct back? Wait: 11.00 + 25.50 = 36.50!
});

test('Miner: asymmetric return splits, shared return tickets, and never dearer than symmetric', () => {
  const out = train('1', 'AA', [['OUT', 450], ['M1', 470], ['M2', 480], ['LON', 500]]);
  const ret = train('2', 'AA', [['LON', 1050], ['M1', 1080], ['OUT', 1100]]); // skips M2 on return

  // Case 1: Outward splits at M2 (1660+750=2410 vs 2550 direct), Return uses direct single (1160)
  const asymFares = {
    'OUT-LON': [fare(2550)],
    'LON-OUT': [fare(1160, { ticket: 'CDS', name: 'Off-Peak Day Single' })],
    'OUT-M2': [fare(1660)],
    'M2-LON': [fare(750)],
    'OUT-M1': [fare(1500)],
    'M1-LON': [fare(1500)],
    'LON-M1': [fare(1000)],
    'M1-OUT': [fare(1000)],
  };
  const pricer1 = createPricer({
    book: { fares: (a, b) => asymFares[`${a}-${b}`] || [] },
    validity: { ticketValid: () => ({ ok: true }), routeValid: () => ({ ok: true }) },
    out,
    ret,
  });
  const split1 = bestSplit(pricer1, out, ret, 0, 3, RETURN);
  assert.equal(split1.pence, 3570);
  assert.equal(split1.symmetric, false);
  assert.deepEqual(split1.outSplits, ['M2']);
  assert.deepEqual(split1.retSplits, []);
  assert.equal(split1.legs.length, 3);

  // Case 2: Shared Return ticket on OUT<->M1 (1400 < 900+900) combined with asymmetric M1->M2->LON out + LON->M1 back
  const sharedFares = {
    'OUT-LON': [fare(2550)],
    'LON-OUT': [fare(2550)],
    'OUT-M1': [
      fare(900),
      fare(1400, { ticket: 'SDR', name: 'Anytime Day Return', type: 'R', boj: { out: true, ret: true } }),
    ],
    'M1-OUT': [fare(900)],
    'M1-M2': [fare(400)],
    'M2-LON': [fare(450)],
    'LON-M1': [fare(1000)],
    'M1-LON': [fare(1200)],
  };
  const pricer2 = createPricer({
    book: { fares: (a, b) => sharedFares[`${a}-${b}`] || [] },
    validity: { ticketValid: () => ({ ok: true }), routeValid: () => ({ ok: true }) },
    out,
    ret,
  });
  const split2 = bestSplit(pricer2, out, ret, 0, 3, RETURN);
  assert.equal(split2.pence, 3250); // 1400 (OUT-M1 return) + 400 (M1-M2) + 450 (M2-LON) + 1000 (LON-M1)
  assert.equal(split2.symmetric, false);
  assert.deepEqual(split2.outSplits, ['M1', 'M2']);
  assert.deepEqual(split2.retSplits, ['M1']);

  // Never dearer than symmetric split at M1 (1400 + 1200 + 1000 = 3600)
  assert.ok(split2.pence <= 3600);
});

test('Miner: allows a different operator on the return leg', () => {
  const outFast = train('1', 'AA', [['OUT', 615], ['LON', 655]]);
  const retSlow = train('2', 'BB', [['LON', 900], ['MID', 920], ['OUT', 940]]);

  const matched = matchReturnTrains(outFast, [retSlow], [870, 929], new Set(['OUT', 'MID', 'LON']));
  assert.deepEqual(matched.map((t) => t.uid), ['2']);

  const fares = {
    'OUT-LON': [fare(2000)],
    'LON-OUT': [fare(2000)],
    'LON-MID': [fare(700, { route: 'ONLYB' })],
    'MID-OUT': [fare(600, { route: 'ONLYB' })],
  };
  const res = run(fares, { trains: [outFast, retSlow] });
  const row = res.all.splits.find((r) => r.fromCrs === 'OUT' && r.toCrs === 'LON' && r.journeyType === RETURN);
  assert.ok(row, 'split using different return operator found');
  assert.equal(row.operator, 'AA / BB');
  assert.equal(row.best.price, 33); // 20.00 out + (7.00 + 6.00) back
  assert.match(row.rules[0], /Return train must call at MID/);
});

test('Miner: samples multiple trains per stopping pattern across restriction thresholds', () => {
  const early = train('1', 'AA', [['OUT', 430], ['MID', 450], ['LON', 470]]); // 07:10
  const mid = train('2', 'AA', [['OUT', 480], ['MID', 500], ['LON', 520]]); // 08:00
  const post0930Downstream = train('3', 'AA', [['OUT', 535], ['MID', 575], ['LON', 605]]); // 08:55 out, 09:35 at MID
  const ret1900 = train('4', 'AA', [['LON', 1140], ['MID', 1160], ['OUT', 1180]]); // 19:00 (barred if <= 19:00)
  const ret1915 = train('5', 'AA', [['LON', 1155], ['MID', 1175], ['OUT', 1195]]); // 19:15 (valid post-19:00)

  const reps = representativeTrains([early, mid, post0930Downstream], [420, 539], new Set(['OUT', 'MID', 'LON']));
  assert.deepEqual(reps.map((t) => t.uid), ['1', '3']);
  const eveReps = representativeTrains([ret1900, ret1915], [1140, 1290], new Set(['OUT', 'MID', 'LON']));
  assert.deepEqual(eveReps.map((t) => t.uid), ['4', '5']);

  // Ticket valid only before 08:00 (dep < 480) on OUT-MID, and after 19:00 (dep > 1140) on return
  const fares = {
    'OUT-LON': [fare(2500)],
    'LON-OUT': [fare(2500)],
    'OUT-MID': [fare(1200), fare(600, { restriction: 'EB' })], // early bird < 08:00
    'MID-LON': [fare(1000)],
    'LON-MID': [fare(1200), fare(500, { restriction: 'EV' })], // post-19:00 (> 1140)
    'MID-OUT': [fare(1000)],
  };
  const ticketValid = ({ restriction, train: t, fromIdx }) => {
    const dep = t.calls[fromIdx].dep;
    if (restriction === 'EB') return { ok: dep < 480 };
    if (restriction === 'EV') return { ok: dep > 1140 };
    return { ok: true };
  };
  const res = run(fares, { trains: [early, mid, post0930Downstream, ret1900, ret1915], ticketValid });
  const row = res.all.splits.find((r) => r.window === 'Peak Out, Evening Back' && r.fromCrs === 'OUT' && r.toCrs === 'LON');
  assert.ok(row, 'found split combining earliest Peak out (07:10) and post-19:00 return (19:15)');
  assert.equal(row.best.price, 31); // 6+10 out + 5+10 back
  assert.equal(row.exampleTrain.dep, '07:10');
  assert.equal(row.exampleTrain.returnDep, '19:15');
});

test('Miner: Weekend runs use Saturday 2027-01-16 trains and Saturday restriction rules', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'miner-wknd-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ttDir = path.join(dir, 'tt');
  const fareDir = path.join(dir, 'fares');
  const rgDir = path.join(dir, 'rg');
  await Promise.all([mkdir(ttDir), mkdir(fareDir), mkdir(rgDir)]);

  const rec = (...parts) => {
    let line = '';
    for (const [col, text] of parts) line = line.padEnd(col) + text;
    return line.padEnd(80);
  };
  const msn = (name, tpl, crs) => rec([0, 'A'], [5, name], [35, '2'], [36, tpl], [43, crs], [49, crs]);
  await writeFile(
    path.join(ttDir, 'RJTTF999MSN.txt'),
    [
      'A                             FILE-SPEC=05 1.00 17/11/26 18.08.01   26',
      msn('OUT STATION', 'OUTSTN', 'OUT'),
      msn('MID STATION', 'MIDSTN', 'MID'),
      msn('LONDON TERMINUS', 'LONSTN', 'LON'),
    ].join('\r\n')
  );
  // Sat-only out (days=0000010) and Sat-only return, plus Mon-Fri train (days=1111100) that must NOT run on 2027-01-16
  await writeFile(
    path.join(ttDir, 'RJTTF999MCA.txt'),
    [
      rec([0, 'HD']),
      rec([0, 'BSN'], [3, 'SAT001'], [9, '270101'], [15, '270131'], [21, '0000010'], [29, 'P'], [30, 'OO'], [32, '1A01'], [79, 'P']),
      rec([0, 'BX'], [11, 'AA'], [13, 'Y']),
      rec([0, 'LO'], [2, 'OUTSTN'], [10, '1000'], [15, '1000'], [29, 'TB']),
      rec([0, 'LI'], [2, 'MIDSTN'], [10, '1020'], [15, '1021'], [25, '1020'], [29, '1021'], [42, 'T']),
      rec([0, 'LT'], [2, 'LONSTN'], [10, '1040'], [15, '1040'], [25, 'TF']),
      rec([0, 'BSN'], [3, 'SAT002'], [9, '270101'], [15, '270131'], [21, '0000010'], [29, 'P'], [30, 'OO'], [32, '1A02'], [79, 'P']),
      rec([0, 'BX'], [11, 'AA'], [13, 'Y']),
      rec([0, 'LO'], [2, 'LONSTN'], [10, '1700'], [15, '1700'], [29, 'TB']),
      rec([0, 'LI'], [2, 'MIDSTN'], [10, '1720'], [15, '1721'], [25, '1720'], [29, '1721'], [42, 'T']),
      rec([0, 'LT'], [2, 'OUTSTN'], [10, '1740'], [15, '1740'], [25, 'TF']),
      rec([0, 'BSN'], [3, 'MF0001'], [9, '270101'], [15, '270131'], [21, '1111100'], [29, 'P'], [30, 'OO'], [32, '1A03'], [79, 'P']),
      rec([0, 'BX'], [11, 'AA'], [13, 'Y']),
      rec([0, 'LO'], [2, 'OUTSTN'], [10, '0800'], [15, '0800'], [29, 'TB']),
      rec([0, 'LT'], [2, 'LONSTN'], [10, '0840'], [15, '0840'], [25, 'TF']),
      'ZZ'.padEnd(80),
    ].join('\r\n')
  );
  // RST for Saturday 2027-01-16: WK bars Mon-Fri 0001-2359, open Sat/Sun; MF bars Sat 0001-2359
  await writeFile(
    path.join(fareDir, 'RJFAF001RST.txt'),
    [
      'RRDC0101202731012027',
      `RRHCWK${'WEEKEND ONLY'.padEnd(30)}${'NOT MON-FRI'.padEnd(50)}${'NOT MON-FRI'.padEnd(50)}NNY`,
      'RHDCWK01011231YYYYYNN',
      'RTRCWK0001O00012359D   TAN',
      `RRHCMF${'MON-FRI ONLY'.padEnd(30)}${'NOT SAT'.padEnd(50)}${'NOT SAT'.padEnd(50)}NNY`,
      'RHDCMF01011231NNNNNYN',
      'RTRCMF0001O00012359D   TAN',
    ].join('\r\n')
  );
  await writeFile(path.join(fareDir, 'RJFAF001RTE.txt'), `RR00000311229990101201801012018${'ANY PERMITTED'.padEnd(16)}ANY PERMITTED\r\n`);
  await writeFile(path.join(rgDir, 'RJRG0001RGK.txt'), '');
  await writeFile(path.join(rgDir, 'RJRG0001RGC.txt'), 'LON,Y,Y\r\n');

  const byDate = await loadTrainsByDate({ dir: ttDir, dates: ['2027-01-12', '2027-01-16'], appCrs: ['OUT', 'MID', 'LON'] });
  assert.deepEqual(byDate['2027-01-12'].trains.map((x) => x.uid), ['MF0001']);
  assert.deepEqual(byDate['2027-01-16'].trains.map((x) => x.uid), ['SAT001', 'SAT002']);

  const wkndValidity = await loadValidity({ dirFares: fareDir, dirRouteing: rgDir, date: '2027-01-16' });
  const fares = {
    'OUT-LON': [fare(2200, { ticket: 'CDR', name: 'Off-Peak Day Return', type: 'R' })],
    'OUT-MID': [
      fare(900, { ticket: 'CDR', name: 'Off-Peak Day Return', type: 'R', restriction: 'WK' }),
      fare(600, { ticket: 'CDR', name: 'Off-Peak Day Return', type: 'R', restriction: 'MF' }), // barred on Sat
    ],
    'MID-LON': [fare(1000, { ticket: 'CDR', name: 'Off-Peak Day Return', type: 'R', restriction: 'WK' })],
  };
  const res = mineAnomalies({
    book: { fares: () => [] },
    validity: wkndValidity,
    trains: [],
    weekend: {
      book: { fares: (a, b) => fares[`${a}-${b}`] || [] },
      validity: wkndValidity,
      trains: byDate['2027-01-16'].trains,
    },
    stations: [['Out', 'OUT', 3], ['Mid', 'MID', 2], ['London', 'LON', 1]].map(([name, crs, order]) => ({
      name, crs, route: 'T', routes: ['T'], order,
    })),
    nameOf: (c) => c,
    bojByRestriction: {},
    calculatorBest: () => null,
    paygPrice: () => null,
    tfl: { ...tfl, hubs: {} },
    routeLabels: {},
  });
  const wkndRow = res.splits.find((r) => r.window === 'Weekend' && r.fromCrs === 'OUT' && r.toCrs === 'LON');
  assert.ok(wkndRow, 'Weekend split found on Saturday trains');
  assert.equal(wkndRow.best.price, 19); // 900 (WK allowed Sat) + 1000, NOT 600 (MF barred Sat)
  assert.equal(wkndRow.exampleTrain.dep, '10:00');
  assert.equal(wkndRow.exampleTrain.returnDep, '17:00');
});
