import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAVEL_WINDOWS, pricingWindow } from '../public/js/data.js';
import { evaluateJourney } from '../public/js/engine.js';
import { RAIL_SPLITS } from '../public/js/rail-splits-data.js';
import { findRailSplit, compareRailSplit } from '../public/js/rail-splits.js';

const base = { londonZones: 'None (Terminus only)', daysLabel: '1 day', railcard: 'None', journeyType: 'Return (Same Day)' };

test('mixed-time days are travel windows that price as Weekday Peak', () => {
  for (const id of ['Peak Out, Evening Back', 'Off-Peak Out, Peak Back']) {
    assert.ok(TRAVEL_WINDOWS.some((w) => w.id === id && w.mixed));
    assert.equal(pricingWindow(id), 'Weekday Peak');
  }
  assert.equal(pricingWindow('Weekend'), 'Weekend');
});

test('a mixed-time day costs the same as the peak in the calculator and keeps its own window', () => {
  const input = { ...base, from: 'Milton Keynes Central', to: 'Watford Junction' };
  const peak = evaluateJourney({ ...input, travelWindow: 'Weekday Peak' }, { month: 6 });
  const mixed = evaluateJourney({ ...input, travelWindow: 'Peak Out, Evening Back' }, { month: 6 });
  assert.equal(mixed.input.travelWindow, 'Peak Out, Evening Back');
  assert.equal(mixed.pricedAs, 'Weekday Peak');
  assert.deepEqual(mixed.options.map((o) => o.daily), peak.options.map((o) => o.daily));
});

test('the calculator finds the mined Peak Out, Evening Back split from Milton Keynes to Watford (£37.80)', () => {
  const res = evaluateJourney({ ...base, from: 'Milton Keynes Central', to: 'Watford Junction', travelWindow: 'Peak Out, Evening Back' }, { month: 6 });
  const split = findRailSplit(RAIL_SPLITS, { fromCrs: 'MKC', toCrs: 'WFJ', travelWindow: 'Peak Out, Evening Back', journeyType: base.journeyType });
  const found = compareRailSplit(res, split);
  assert.ok(found);
  assert.equal(found.split.price, 37.8);
});
