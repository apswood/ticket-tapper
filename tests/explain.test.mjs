import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { EXPLAIN_DATA as D } from '../public/js/explain-data.js';
import { explainPrice, STATES } from '../public/js/explain.js';
import { bankHolidays, isBankHoliday, restrictionDay } from '../public/js/travel-date.js';

const fixture = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'fixtures', 'explain-journeys.json'), 'utf8'));
const sat = { from: 'EUS', to: 'MKC', date: '2026-12-12' };
const only = (r) => {
  assert.equal(r.matches.length, 1, JSON.stringify(r.matches.map((c) => [c.ticket, c.pence])));
  return r.matches[0];
};

test('the six Euston to Milton Keynes singles on Saturday 12 December 2026', () => {
  const avanti = explainPrice(D, { ...sat, time: '16:16', price: 17.9, operator: 'VT' });
  assert.equal(avanti.state, 'exact');
  assert.equal(only(avanti).ticket, 'SOK');
  assert.equal(only(avanti).operators, 'Avanti West Coast only');
  assert.equal(only(avanti).when.status, 'not-applicable', 'Super Off-Peak KM does not bar anything on a Saturday');
  assert.match(avanti.explanation, /Super Off-Peak Day Single \(SOK\), valid on Avanti West Coast trains only/);

  const any = explainPrice(D, { ...sat, time: '16:23', price: 19.2, operator: 'LM' });
  assert.equal(only(any).ticket, 'SOK');
  assert.match(only(any).operators, /Any permitted/);

  const lumo = explainPrice(D, { ...sat, time: '16:19', price: 17.5, operator: 'LF' });
  assert.equal(lumo.state, 'exact');
  assert.equal(only(lumo).ticket, 'LSO');
  assert.equal(only(lumo).operators, 'Lumo only');

  assert.equal(only(explainPrice(D, { ...sat, time: '16:23', price: 24.2 })).ticket, 'CDS');
  assert.equal(only(explainPrice(D, { ...sat, time: '16:23', price: 25.9 })).ticket, 'SDS');
  assert.equal(only(explainPrice(D, { ...sat, time: '16:16', price: 25.3, operator: 'VT', fareName: 'Anytime Day Single' })).ticket, 'SDS');
});

test('£25.30 is ambiguous until the fare name narrows it', () => {
  const r = explainPrice(D, { ...sat, time: '16:23', price: 25.3 });
  assert.equal(r.state, 'ambiguous');
  assert.deepEqual(r.matches.map((c) => c.ticket).sort(), ['CDR', 'SDS']);
  assert.ok(r.narrowing.length);
  assert.equal(explainPrice(D, { ...sat, time: '16:23', price: 25.3, fareName: 'Off-Peak Day Return' }).state, 'exact');
});

test('the £6.90 Lumo fixed-train fare is a quota fare, never predicted', () => {
  const named = explainPrice(D, { ...sat, time: '16:19', price: 6.9, fareName: 'LUMOFIXED', operator: 'LF' });
  assert.equal(named.state, 'quota');
  assert.equal(named.quota.reason, 'name');
  assert.equal(named.quota.cheapestPublished.pence, 1750);
  assert.match(named.explanation, /cannot verify or predict/);
  const bare = explainPrice(D, { ...sat, time: '16:19', price: 6.9 });
  assert.equal(bare.state, 'quota');
  assert.equal(bare.quota.reason, 'below-every-published-fare');
  // the return leg is unknown: its fare name was never captured
  const u = fixture.unknown[0];
  assert.equal(explainPrice(D, { from: u.from, to: u.to, date: u.date, time: '19:24', price: u.pence / 100 }).state, 'quota');
});

test('route operators decide which trains a fare is valid on (both screenshot train lists)', () => {
  const lists = fixture.screenshots.returnsWithNetwork.trainLists;
  const check = (from, to, date, key, price) => {
    for (const t of lists[key]) {
      const r = explainPrice(D, { from, to, date, time: t.dep, price, operator: t.operator, fareName: 'Return' });
      assert.equal(r.state, 'exact', `${key} ${t.dep}`);
      assert.equal(only(r).validOnOperator, true, `${key} ${t.dep}`);
    }
  };
  check('EUS', 'MKC', '2026-12-12', 'avantiOnlyOut', 18.9);
  check('MKC', 'EUS', '2026-12-19', 'avantiOnlyBack', 18.9);
  check('EUS', 'MKC', '2026-12-12', 'anyPermittedOut', 19.7);
  check('MKC', 'EUS', '2026-12-19', 'anyPermittedBack', 19.7);
  // and the other operator's trains are not
  const wrong = explainPrice(D, { ...sat, time: '16:23', price: 18.9, operator: 'LM', fareName: 'Return' });
  assert.notEqual(wrong.state, 'exact');
  assert.ok(wrong.narrowing.some((n) => /not valid on that operator/.test(n)));
  assert.equal(explainPrice(D, { ...sat, time: '16:19', price: 19.7, operator: 'LF', fareName: 'Return' }).matches.length, 0, 'Lumo trains are not on the LNR-only fare');
});

test('Network Railcard prices from the second screenshot', () => {
  for (const c of fixture.screenshots.returnsWithNetwork.checks) {
    const r = explainPrice(D, { ...sat, time: '16:23', price: c.adultPence / 100, fareName: c.ticket === 'SOK' ? 'Single' : 'Return', railcard: 'Network Railcard', operator: c.route === '00043' ? 'VT' : 'LM' });
    const m = r.matches.find((x) => x.ticket === c.ticket && x.route === c.route);
    assert.ok(m, `${c.ticket} ${c.route}`);
    assert.equal(m.railcard.pence, Math.round(c.screenshotNetworkPounds * 100), `${c.ticket} ${c.adultPence}`);
    assert.equal(m.railcard.minimumFareApplied, false, 'no minimum fare at weekends');
  }
});

test('weekday evening peak: restriction bars and the Network £13 minimum', () => {
  const r = explainPrice(D, { from: 'EUS', to: 'HML', date: '2027-01-12', time: '17:30', railcard: 'Network Railcard' });
  assert.equal(r.state, 'list');
  assert.equal(r.day.kind, 'wd');
  const off = r.candidates.find((c) => c.ticket === 'DOS');
  assert.equal(off.when.status, 'barred');
  assert.match(off.when.bars[0].text, /between 16:00 and 19:00/);
  assert.equal(off.usable, false);
  const any = r.candidates.find((c) => c.ticket === 'SDS');
  assert.equal(any.when.status, 'open');
  assert.equal(any.railcard.pence, 1300);
  assert.equal(any.railcard.minimumFareApplied, true, '£14.00 x 0.666 is under the £13 weekday minimum');
  assert.match(any.railcard.note, /£13.00 weekday min fare/);
  // the same train an hour earlier is not barred
  const early = explainPrice(D, { from: 'EUS', to: 'HML', date: '2027-01-12', time: '15:00' });
  assert.equal(early.candidates.find((c) => c.ticket === 'DOS').when.status, 'open');
  // and Saturday has no bar
  const satR = explainPrice(D, { from: 'EUS', to: 'HML', date: '2027-01-16', time: '17:30' });
  assert.notEqual(satR.candidates.find((c) => c.ticket === 'DOS').when.status, 'barred');
  // a price whose only fare is barred at that time is still matched, with a warning
  const priced = explainPrice(D, { from: 'EUS', to: 'HML', date: '2027-01-12', time: '17:30', price: 10 });
  assert.equal(priced.state, 'exact');
  assert.ok(priced.warnings.some((w) => /barred at the departure time/.test(w)));
});

test('16-25 Railcard minimum fare on a weekday morning', () => {
  const r = explainPrice(D, { from: 'WAT', to: 'WOK', date: '2027-01-12', time: '08:00', railcard: '16-25 Railcard' });
  const cheap = r.candidates.filter((c) => c.railcard.applies).sort((a, b) => a.pence - b.pence)[0];
  assert.ok(cheap, 'some ticket takes the 16-25 Railcard');
  assert.ok(cheap.railcard.pence >= 1200 || cheap.railcard.pence >= cheap.pence, 'the £12 minimum applies before 10:00 on weekdays');
  const july = explainPrice(D, { from: 'WAT', to: 'WOK', date: '2027-07-13', time: '08:00', railcard: '16-25 Railcard' });
  assert.ok(july.warnings.length, 'a date months after the feed carries a warning');
});

test('out of scope pairs, unknown fare names and bad input', () => {
  const oos = explainPrice(D, { from: 'EUS', to: 'EDB', date: '2027-01-12', time: '10:00' });
  assert.equal(oos.state, 'out-of-scope');
  assert.equal(oos.scope.ok, false);
  assert.match(oos.scope.message, /Other journeys may be missing or wrong/);
  assert.equal(explainPrice(D, { from: 'EUS', to: 'EUS' }).state, 'out-of-scope');
  const unknown = explainPrice(D, { ...sat, time: '16:23', price: 30.0, fareName: 'Mystery saver' });
  assert.equal(unknown.state, 'unknown');
  const typeOnly = explainPrice(D, { ...sat, time: '16:23', price: 30.0, fareName: 'Anytime Day Single' });
  assert.equal(typeOnly.state, 'type-only');
  assert.ok(typeOnly.matches.every((c) => c.name === 'Anytime Day Single'));
  const noDate = explainPrice(D, { from: 'EUS', to: 'MKC', price: 19.2 });
  assert.ok(noDate.warnings.some((w) => /Date missing/.test(w)));
  assert.ok(STATES.includes(noDate.state));
});

test('every state in a decoded result is one the view knows', () => {
  for (const j of fixture.journeys) {
    const r = explainPrice(D, { from: j.fromCrs, to: j.toCrs, date: j.date, time: j.time, railcard: j.railcard === 'None' ? undefined : j.railcard });
    assert.equal(r.state, 'list', j.id);
    assert.deepEqual(r.candidates.map((c) => c.pence), j.feedFares.map((f) => f.pence), `${j.id}: same fares as the feed fixture`);
  }
});

test('restrictionDay and bank holidays', () => {
  assert.equal(restrictionDay(new Date(2027, 0, 12, 12)), 'wd');
  assert.equal(restrictionDay(new Date(2026, 11, 12, 12)), 'sa');
  assert.equal(restrictionDay(new Date(2026, 11, 13, 12)), 'su');
  assert.deepEqual([...bankHolidays(2026)].sort(), ['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28']);
  assert.deepEqual([...bankHolidays(2027)].sort(), ['2027-01-01', '2027-03-26', '2027-03-29', '2027-05-03', '2027-05-31', '2027-08-30', '2027-12-27', '2027-12-28']);
  assert.equal(isBankHoliday(new Date(2026, 11, 28, 12)), true);
});
