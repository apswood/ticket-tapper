import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { ROUTE_META } from '../public/js/data.js';
import { scoreBenchmark } from '../scripts/benchmark-splits.mjs';

const FIXTURE_PATH = path.resolve(import.meta.dirname, 'fixtures', 'split-benchmark.json');
const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));

test('split-benchmark fixture covers >= 40 journeys and >= 3 per corridor', () => {
  assert.ok(Array.isArray(fixture.rows));
  assert.ok(fixture.rows.length >= 40, `Expected >= 40 rows, got ${fixture.rows.length}`);

  const perCorridor = new Map();
  const ids = new Set();
  for (const row of fixture.rows) {
    assert.ok(row.id && !ids.has(row.id), `Duplicate or missing id: ${row.id}`);
    ids.add(row.id);
    assert.ok(ROUTE_META[row.corridor], `Unknown corridor: ${row.corridor}`);
    assert.match(row.fromCrs, /^[A-Z]{3}$/);
    assert.match(row.toCrs, /^[A-Z]{3}$/);
    assert.equal(typeof row.reference?.usesAdvance, 'boolean');
    assert.equal(typeof row.reference?.price, 'number');
    assert.ok(Array.isArray(row.reference?.splitStations));
    perCorridor.set(row.corridor, (perCorridor.get(row.corridor) || 0) + 1);
  }

  for (const corridor of Object.keys(ROUTE_META)) {
    const count = perCorridor.get(corridor) || 0;
    assert.ok(count >= 3, `Corridor ${corridor} has ${count} rows, expected >= 3`);
  }
});

test('scoreBenchmark classifies live fixture rows, excludes Advance rows, and reasons every miss', () => {
  const { results, summary } = scoreBenchmark(fixture.rows);

  assert.equal(summary.total, fixture.rows.length);
  assert.equal(summary.scorable + summary.excluded, summary.total);
  assert.ok(summary.excluded > 0, 'Expected Advance rows to be marked cannot match');
  assert.ok(summary.found + summary.beaten > 0, 'Expected baseline matches in scoreBenchmark');

  const wfjMkc = results.find((r) => r.id === 'wcml-wfj-mkc-op-s');
  assert.ok(wfjMkc);
  assert.equal(wfjMkc.status, 'found');
  assert.equal(wfjMkc.ourPrice, 15.9);
  assert.deepEqual(wfjMkc.splitAt, ['Bletchley']);

  for (const r of results) {
    if (r.status === 'missed') {
      assert.ok(typeof r.reason === 'string' && r.reason.length > 0, `Missing reason on ${r.id}`);
    }
    if (r.status === 'cannot match') {
      assert.equal(r.reason, 'advance-ticket-excluded');
    }
  }
});

test('scoreBenchmark detects beaten and dearer-than-reference cases', () => {
  const beatenRow = {
    ...fixture.rows[0],
    id: 'synthetic-beaten',
    reference: { ...fixture.rows[0].reference, price: 20.0 },
  };
  const dearerRow = {
    ...fixture.rows[0],
    id: 'synthetic-dearer',
    reference: { ...fixture.rows[0].reference, price: 12.0 },
  };

  const { results, summary } = scoreBenchmark([beatenRow, dearerRow]);
  assert.equal(summary.beaten, 1);
  assert.equal(summary.missed, 1);
  assert.equal(results[0].status, 'beaten');
  assert.equal(results[1].status, 'missed');
  assert.equal(results[1].reason, 'dearer-than-reference');
});
