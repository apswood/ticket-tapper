import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPLAIN_DATA as D } from '../public/js/explain-data.js';
import { RAIL_SPLITS as S } from '../public/js/rail-splits-data.js';
import { explainPrice } from '../public/js/explain.js';
import { buildLadder, splitWindow, MIN_SAVING_PENCE } from '../public/js/explain-ladder.js';

const ladder = (i) => buildLadder(D, explainPrice(D, i), i, { splits: S });
const sat = { from: 'EUS', to: 'MKC', date: '2026-12-12', time: '16:23' };

test('rows are sorted cheapest first and every saving is worth it', () => {
  const l = ladder({ ...sat, price: 25.9 });
  assert.ok(l.rows.length > 0);
  for (let i = 1; i < l.rows.length; i++) assert.ok(l.rows[i - 1].newPence <= l.rows[i].newPence);
  for (const r of l.rows) assert.ok(r.savingPence >= MIN_SAVING_PENCE && r.newPence < 2590);
});

test('a cheaper Avanti-only ticket gives up the operator', () => {
  const l = ladder({ ...sat, price: 19.2 });
  const row = l.rows.find((r) => r.kind === 'cheaper-ticket' && r.giveUp.some((g) => /only valid on/i.test(g)));
  assert.ok(row, 'has an operator-only row');
});

test('limited-quota price has no ladder rows', () => {
  const l = ladder({ ...sat, time: '16:19', price: 6.9, fareName: 'LUMOFIXED' });
  assert.equal(l.rows.length, 0);
});

test('barred ticket offers earlier and later departures', () => {
  const l = ladder({ from: 'EUS', to: 'HML', date: '2027-01-12', time: '17:30', price: 14 });
  assert.ok(l.rows.some((r) => r.kind === 'later-train' && /^Leave from \d\d:\d\d/.test(r.giveUp[0])));
  assert.ok(l.rows.some((r) => r.kind === 'earlier-train' && /^Leave before \d\d:\d\d/.test(r.giveUp[0])));
});

test('mined split is labelled mined and is cheaper', () => {
  const l = ladder({ ...sat, price: 19.2, operator: 'LM' });
  const sp = l.rows.find((r) => r.confidence === 'mined');
  assert.ok(sp && sp.savingPence > 0);
});

test('out-of-scope or no price gives nothing', () => {
  assert.equal(ladder({ ...sat }).rows.length, 0);
  assert.equal(splitWindow('sa', 600), 'Weekend');
  assert.equal(splitWindow('wd', 480), 'Weekday Peak');
  assert.equal(splitWindow('wd', 720), 'Weekday Off-Peak');
});
