import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUS_TARIFF,
  marginalBusCostGbp,
  priceBusDay,
  priceBusWeek,
  tflDayMinute,
  ticketCoversBuses,
} from '../public/js/bus-fares.js';
import { TFL_DAILY_CAPS_BY_ZONE } from '../public/js/data.js';

const taps = (...m) => m.map((minute) => ({ minute }));

test('BUS_TARIFF matches the November 2026 decision and the cap is three singles', () => {
  assert.equal(BUS_TARIFF.singleGbp, 1.85);
  assert.equal(BUS_TARIFF.dailyCapGbp, 5.55);
  assert.equal(BUS_TARIFF.dailyCapGbp, Math.round(BUS_TARIFF.singleGbp * 3 * 100) / 100);
  assert.equal(BUS_TARIFF.weeklyCapGbp, BUS_TARIFF.passes.sevenDay);
  assert.equal(BUS_TARIFF.hopperWindowMin, 60);
});

test('a single bus leg costs one flat fare', () => {
  const r = priceBusDay(taps(480));
  assert.equal(r.totalGbp, 1.85);
  assert.equal(r.cappedBy, null);
});

test('Hopper: taps inside one hour of the first paid tap are free, the next window starts a new fare', () => {
  const r = priceBusDay(taps(480, 520, 539, 540, 590));
  assert.deepEqual(r.legs.map((l) => l.chargedGbp), [1.85, 0, 0, 1.85, 0]);
  assert.equal(r.totalGbp, 3.7);
  assert.equal(r.hopperSavingGbp, 5.55);
});

test('Hopper window is anchored on the first tap, not extended by later free taps', () => {
  const r = priceBusDay(taps(0, 59, 60));
  assert.deepEqual(r.legs.map((l) => l.chargedGbp), [1.85, 0, 1.85]);
});

test('bus-only day is capped at three singles', () => {
  const r = priceBusDay(taps(0, 70, 140, 210, 280));
  assert.equal(r.uncappedBusGbp, 9.25);
  assert.equal(r.totalGbp, 5.55);
  assert.equal(r.cappedBy, 'bus-cap');
});

test('bus taps count toward the zonal cap alongside Tube spend', () => {
  const cap = TFL_DAILY_CAPS_BY_ZONE[2].peak;
  const under = priceBusDay(taps(480), { tflSpendGbp: 3.1, zoneCapGbp: cap });
  assert.equal(under.totalGbp, 4.95);
  assert.equal(under.cappedBy, null);
  const over = priceBusDay(taps(480, 600, 720), { tflSpendGbp: 6.2, zoneCapGbp: cap });
  assert.equal(over.totalGbp, cap);
  assert.equal(over.cappedBy, 'zone-cap');
});

test('a Travelcard makes every bus leg free and ignores caps', () => {
  const r = priceBusDay(taps(0, 70, 140), { travelcard: true, tflSpendGbp: 4, zoneCapGbp: 8.9 });
  assert.equal(r.totalGbp, 0);
  assert.equal(r.cappedBy, 'travelcard');
  assert.equal(r.hopperSavingGbp, 0);
});

test('input order does not matter and bad taps are ignored', () => {
  const r = priceBusDay([{ minute: 540 }, null, { minute: NaN }, { minute: 480 }]);
  assert.deepEqual(r.legs.map((l) => l.minute), [480, 540]);
  assert.equal(r.totalGbp, 3.7);
  assert.equal(priceBusDay(undefined).totalGbp, 0);
});

test('marginalBusCostGbp is 0 in a Hopper window, a fare outside, and shrinks at the cap', () => {
  assert.equal(marginalBusCostGbp(taps(480), { minute: 500 }), 0);
  assert.equal(marginalBusCostGbp(taps(480), { minute: 600 }), 1.85);
  assert.equal(marginalBusCostGbp(taps(0, 70, 140), { minute: 210 }), 0);
  assert.equal(marginalBusCostGbp([], { minute: 480 }, { tflSpendGbp: 8, zoneCapGbp: 8.9 }), 0.9);
});

test('weekly cap equals the 7 Day pass and applies after daily capping', () => {
  assert.equal(priceBusWeek([5.55, 5.55, 5.55, 5.55, 5.55]), 26.1);
  assert.equal(priceBusWeek([1.85, 3.7]), 5.55);
  assert.equal(priceBusWeek([]), 0);
});

test('only a Travelcard or a Bus & Tram Pass covers buses', () => {
  assert.equal(ticketCoversBuses({ travelcard: true }), true);
  assert.equal(ticketCoversBuses({ busAndTramPass: true }), true);
  assert.equal(ticketCoversBuses({ season: true }), false);
  assert.equal(ticketCoversBuses(null), false);
});

import { createBusEdgeProvider } from '../public/js/bus-fares.js';

test('bus edge provider is off by default and returns solver edge shape when enabled', () => {
  assert.equal(createBusEdgeProvider()('A', 'B', { tapMinute: 480 }), null);
  const edge = createBusEdgeProvider({ enabled: true });
  assert.deepEqual(edge('A', 'B', { tapMinute: 480 }), {
    from: 'A', to: 'B', pence: 185, minutes: null, validity: 'single', confidence: 'exact', label: 'Bus: £1.85 flat fare',
  });
  const hop = edge('B', 'C', { tapMinute: 500, dayTaps: taps(480) });
  assert.equal(hop.pence, 0);
  assert.equal(hop.validity, 'hopper');
  assert.equal(edge('A', 'B', { tapMinute: 480, travelcard: true }).validity, 'travelcard');
  assert.equal(edge('A', 'B', { tapMinute: 900, dayTaps: taps(0, 70, 140) }).validity, 'capped');
  assert.equal(edge('A', 'B', { tapMinute: NaN }), null);
});

test('bus edge label carries a step-free note when step-free mode is on', () => {
  const edge = createBusEdgeProvider({ enabled: true });
  const on = edge('A', 'B', { tapMinute: 480, stepFree: true });
  assert.equal(on.pence, 185);
  assert.match(on.label, /Step-free: low-floor bus with a ramp\.$/);
  assert.doesNotMatch(edge('A', 'B', { tapMinute: 480 }).label, /Step-free/);
});

test('Hopper spans midnight because the fares day starts at 04:30', () => {
  const r = priceBusDay(taps(23 * 60 + 50, 20));
  assert.deepEqual(r.legs.map((l) => l.chargedGbp), [1.85, 0]);
  assert.equal(r.totalGbp, 1.85);
  assert.equal(tflDayMinute(270), 0);
  assert.equal(tflDayMinute(269), 1439);
});

test('bus edge label follows BUS_TARIFF and confidence drops to estimate when a zonal cap is involved', () => {
  const edge = createBusEdgeProvider({ enabled: true });
  assert.ok(edge('A', 'B', { tapMinute: 480 }).label.includes(BUS_TARIFF.singleGbp.toFixed(2)));
  assert.equal(edge('A', 'B', { tapMinute: 480 }).confidence, 'exact');
  assert.equal(edge('A', 'B', { tapMinute: 480, tflSpendGbp: 3.1, zoneCapGbp: 8.9 }).confidence, 'estimate');
  assert.equal(edge('A', 'B', { tapMinute: 480, travelcard: true, tflSpendGbp: 3.1 }).confidence, 'exact');
});

import { createBusProvider } from '../public/js/bus-fares.js';

test('bus provider follows the solver contract and only offers listed links', () => {
  const links = [{ from: 'AAA', to: 'BBB', minutes: 12 }];
  const node = (crs) => ({ crs });
  assert.deepEqual(createBusProvider({ links }).edgesFor(node('AAA'), node('BBB'), { tapMinute: 480 }), []);
  const p = createBusProvider({ enabled: true, links });
  assert.equal(p.id, 'bus');
  assert.deepEqual(p.edgesFor(node('AAA'), node('CCC'), { tapMinute: 480 }), []);
  const [e] = p.edgesFor(node('BBB'), node('AAA'), { tapMinute: 480, dayTaps: [], stepFree: true });
  assert.equal(e.type, 'bus');
  assert.equal(e.pence, 185);
  assert.equal(e.minutes, 12);
  assert.equal(e.tickets, 0);
  assert.deepEqual(e.validity, { ok: true });
  assert.match(e.label, /Step-free/);
  const [free] = p.edgesFor(node('AAA'), node('BBB'), { tapMinute: 500, dayTaps: [{ minute: 480 }] });
  assert.equal(free.pence, 0);
  const [unknown] = p.edgesFor(node('AAA'), node('BBB'), { tapMinute: null });
  assert.equal(unknown.confidence, 'estimate');
  assert.equal(createBusProvider({ enabled: true }).edgesFor(node('AAA'), node('BBB'), {}).length, 0);
});

test('a registered bus provider stays off unless the solver options set buses', () => {
  const p = createBusProvider({ enabled: true, links: [{ from: 'AAA', to: 'BBB' }] });
  const node = (crs) => ({ crs });
  assert.deepEqual(p.edgesFor(node('AAA'), node('BBB'), { tapMinute: 480, options: {} }), []);
  assert.deepEqual(p.edgesFor(node('AAA'), node('BBB'), { tapMinute: 480, options: { buses: false } }), []);
  assert.equal(p.edgesFor(node('AAA'), node('BBB'), { tapMinute: 480, options: { buses: true } }).length, 1);
});
