import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { ROUTE_META } from '../public/js/data.js';

const fixture = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'fixtures', 'explain-journeys.json'), 'utf8'));

test('explain fixtures hold 10 journeys with feed fares', () => {
  assert.equal(fixture.journeys.length, 10);
  const ids = new Set();
  for (const j of fixture.journeys) {
    assert.ok(!ids.has(j.id), `duplicate id ${j.id}`);
    ids.add(j.id);
    assert.ok(ROUTE_META[j.corridor], `unknown corridor ${j.corridor}`);
    assert.match(j.fromCrs, /^[A-Z]{3}$/);
    assert.match(j.toCrs, /^[A-Z]{3}$/);
    assert.ok(j.feedFares.length > 0, `${j.id} has no fares`);
    for (const f of j.feedFares) assert.ok(Number.isInteger(f.pence) && f.pence > 0 && f.ticket && f.route);
  }
});

test('Euston to Milton Keynes feed fares include the Lumo-only and Avanti-only fares', () => {
  const j = fixture.journeys.find((x) => x.id === 'wcml-eus-mkc-sat-quota');
  const has = (ticket, route, pence) => j.feedFares.some((f) => f.ticket === ticket && f.route === route && f.pence === pence);
  assert.ok(has('LSO', '01476', 1750));
  assert.ok(has('SOK', '00043', 1790));
  assert.ok(has('SOK', '00000', 1920));
  assert.ok(!j.feedFares.some((f) => f.pence === 690), 'the £6.90 quota fare is not in the feed');
});

test('Network Railcard screenshot prices match the engine', async () => {
  const { calcEffectiveFare } = await import('../public/js/engine.js');
  for (const c of fixture.screenshots.returnsWithNetwork.checks) {
    const single = c.ticket === 'SOK';
    const e = calcEffectiveFare(
      { networkRcEligible: true, baseAdultFare: c.adultPence / 100, singleFare: single ? c.adultPence / 100 : null },
      { railcard: 'Network Railcard', travelWindow: 'Weekend', journeyType: single ? 'Single (One-Way)' : 'Return (Same Day)', travelDate: '2026-12-12' },
    );
    assert.equal(e.price, c.screenshotNetworkPounds, `${c.ticket} ${c.adultPence}`);
  }
});

test('the unknown return leg stays unknown', () => {
  assert.equal(fixture.unknown[0].match, 'unknown');
});
