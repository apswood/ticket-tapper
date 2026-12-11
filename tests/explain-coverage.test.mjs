// TICK-P10-05: every in-scope station pair gives either a list of fares or a clear message, and never throws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPLAIN_DATA as D } from '../public/js/explain-data.js';
import { explainPrice } from '../public/js/explain.js';
import { buildLadder } from '../public/js/explain-ladder.js';

const keys = Object.keys(D.fares);

test('every stored pair lists its fares in both directions of the data', () => {
  assert.ok(keys.length >= 1300);
  for (const k of keys) {
    const from = k.slice(0, 3), to = k.slice(3);
    const r = explainPrice(D, { from, to, date: '2026-12-12', time: '12:00' });
    assert.equal(r.state, 'list', k);
    assert.ok(r.candidates.length > 0, k);
  }
});

test('every pair handles a seen price, an unknown price and the ladder without throwing', () => {
  for (const k of keys) {
    const from = k.slice(0, 3), to = k.slice(3);
    const first = D.fares[k][0][1] / 100;
    for (const price of [first, 0.07, 999]) {
      const i = { from, to, date: '2026-12-12', time: '12:00', price };
      const r = explainPrice(D, i);
      assert.ok(['exact', 'ambiguous', 'quota', 'unknown', 'type-only'].includes(r.state), `${k} ${price} ${r.state}`);
      assert.ok(typeof r.explanation === 'string' && r.explanation.length > 0);
      assert.ok(Array.isArray(buildLadder(D, r, i, {}).rows));
    }
  }
});

test('pairs outside the data say so clearly', () => {
  const r = explainPrice(D, { from: 'EUS', to: 'ABD', date: '2026-12-12', price: 50 });
  assert.equal(r.state, 'out-of-scope');
  assert.ok(r.scope.message.length > 10);
});
