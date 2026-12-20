import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { MAX_TICKETS, CAPABILITIES, registerEdgeProvider, createRailProvider, createPaygProvider, dayTypeOf, defaultEdgeProviders, preload, registerTiers, solve, zonesOfCrs } from '../public/js/split-solver.js';
import { STACK_TIERS } from '../public/js/stack-tiers-wcml.js';

const calls = (...crs) => crs.map((c, i) => ({ crs: c, arr: i ? `10:${String(i * 10).padStart(2, '0')}` : null, dep: i < crs.length - 1 ? `10:${String(i * 10).padStart(2, '0')}` : null }));
const tier = (price, extra = {}) => ({ ticket: 'SDS', name: 'Single', price, code: '', ...extra });
const rail = (table) => createRailProvider({ tiersFor: (a, b) => table[`${a}-${b}`] });
const stepFree = () => 'full';
const base = { departIso: '2027-01-12T10:00', options: { stepFreeOf: stepFree } };

test('dayTypeOf', () => {
  assert.equal(dayTypeOf('2027-01-12T10:00'), 'weekday');
  assert.equal(dayTypeOf('2027-01-16T10:00'), 'weekend');
});

test('picks a split that beats the through ticket and reports the saving', () => {
  const table = { 'AAA-CCC': [tier(10)], 'AAA-BBB': [tier(3)], 'BBB-CCC': [tier(4)] };
  const { best } = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), edgeProviders: [rail(table)] });
  assert.equal(best.totalPence, 700);
  assert.equal(best.throughPence, 1000);
  assert.equal(best.savingVsThroughPence, 300);
  assert.deepEqual(best.splitAt, ['BBB']);
  assert.equal(best.extraTickets, 1);
  assert.equal(best.confidence, 'exact');
});

test('maxTickets 1 never splits', () => {
  const table = { 'AAA-CCC': [tier(10)], 'AAA-BBB': [tier(3)], 'BBB-CCC': [tier(4)] };
  const { best } = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), options: { ...base.options, maxTickets: 1 }, edgeProviders: [rail(table)] });
  assert.equal(best.totalPence, 1000);
  assert.equal(best.tickets.length, 1);
});

test('a stop where nobody can board or alight is not a split point', () => {
  const table = { 'AAA-CCC': [tier(10)], 'AAA-BBB': [tier(3)], 'BBB-CCC': [tier(4)] };
  const c = calls('AAA', 'BBB', 'CCC');
  c[1].setDown = false;
  assert.equal(solve({ ...base, calls: c, edgeProviders: [rail(table)] }).best.totalPence, 1000);
});

test('limits tickets to the cap and offers fewer-ticket alternatives', () => {
  const table = { 'AAA-DDD': [tier(20)], 'AAA-BBB': [tier(2)], 'BBB-CCC': [tier(2)], 'CCC-DDD': [tier(2)], 'AAA-CCC': [tier(7)] };
  const r = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC', 'DDD'), options: { ...base.options, maxTickets: 3 }, edgeProviders: [rail(table)] });
  assert.equal(r.best.totalPence, 600);
  assert.equal(r.best.tickets.length, 3);
  assert.deepEqual(r.alternatives.map((a) => a.tickets.length).sort(), [1, 2]);
  const two = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC', 'DDD'), options: { ...base.options, maxTickets: 2 }, edgeProviders: [rail(table)] });
  assert.equal(two.best.tickets.length, 2);
  assert.equal(two.best.totalPence, 900);
});

test('simplest takes the fewest tickets within 50p of the cheapest', () => {
  const table = { 'AAA-CCC': [tier(10.3)], 'AAA-BBB': [tier(5)], 'BBB-CCC': [tier(5)] };
  const cheap = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), edgeProviders: [rail(table)] });
  assert.equal(cheap.best.tickets.length, 2);
  const simple = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), options: { ...base.options, optimise: 'simplest' }, edgeProviders: [rail(table)] });
  assert.equal(simple.best.tickets.length, 1);
  assert.equal(simple.best.totalPence, 1030);
});

test('a ticket barred at the departure time is never used, and operator-only tickets need the operator', () => {
  const barred = tier(2, { weekday: { LM: [[600, 620]] } });
  const table = { 'AAA-BBB': [barred, tier(9)], 'BBB-CCC': [tier(1)], 'AAA-CCC': [tier(30)] };
  const r = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), departIso: '2027-01-12T10:00', operatorCode: 'LM', edgeProviders: [rail(table)] });
  assert.equal(r.best.totalPence, 1000, 'the £2 ticket is barred from 10:00 to 10:20');
  const only = { 'AAA-BBB': [tier(2, { tocs: ['VT'] })], 'BBB-CCC': [tier(1)] };
  assert.equal(solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), edgeProviders: [rail(only)] }).best, null, 'unknown operator');
  assert.equal(solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), operatorCode: 'LM', edgeProviders: [rail(only)] }).best, null, 'wrong operator');
  assert.equal(solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), operatorCode: 'VT', edgeProviders: [rail(only)] }).best.totalPence, 300);
});

test('no through ticket: no saving is claimed', () => {
  const table = { 'AAA-BBB': [tier(3)], 'BBB-CCC': [tier(4)] };
  const { best } = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), edgeProviders: [rail(table)] });
  assert.equal(best.savingVsThroughPence, 0);
  assert.equal(best.throughPence, null);
});

test('effort: value of time prices a walk, and unknown minutes are reported as unknown', () => {
  const table = { 'AAA-CCC': [tier(10)] };
  const walk = (minutes) => ({
    id: 'walk',
    edgesFor: (a, b) => (a.crs === 'CCC' && b.crs === 'DDD' ? [{ from: 'CCC', to: 'DDD', pence: 0, minutes, validity: { ok: true }, confidence: 'estimate', label: 'Walk', type: 'walk' }] : []),
  });
  const direct = { id: 'direct', edgesFor: (a, b) => (a.crs === 'AAA' && b.crs === 'DDD' ? [{ from: 'AAA', to: 'DDD', pence: 1400, minutes: 0, validity: { ok: true }, confidence: 'exact', label: 'Direct', type: 'single' }] : []) };
  const run = (vot, w) => solve({ ...base, calls: calls('AAA', 'CCC'), destination: 'DDD', options: { ...base.options, valueOfTimePerHour: vot }, edgeProviders: [rail(table), walk(w), direct] }).best;
  assert.equal(run(0, 10).totalPence, 1000, 'walking is free when time is worth nothing');
  assert.equal(run(0, 10).effortMinutes, 10);
  assert.equal(run(60, 10).totalPence, 1400, 'ten minutes at £60 an hour costs more than the £4 saved');
  assert.equal(run(0, null).effortKnown, false);
  assert.equal(run(0, 10).effortKnown, true);
  assert.equal(run(0, 10).confidence, 'estimate');
});

test('contactless is priced from the zones and loses to a cheaper rail ticket', () => {
  const zones = { AAA: [1], BBB: [3] };
  const payg = createPaygProvider({ zonesOf: (c) => zones[c] || null });
  const r = solve({ ...base, calls: calls('AAA', 'BBB'), edgeProviders: [rail({ 'AAA-BBB': [tier(9)] }), payg] });
  assert.equal(r.best.tickets[0].type, 'payg');
  assert.equal(r.best.confidence, 'estimate');
  assert.ok(r.best.totalPence < 900);
});

// --- The miner is the reference ---------------------------------------------------------------------------------------

registerTiers('wcml', STACK_TIERS);
const FIXTURE = path.resolve(import.meta.dirname, 'fixtures', 'stack-solver-oracle.json');
const oracle = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));

test('oracle fixture covers both days and a spread of journeys', () => {
  assert.ok(oracle.cases.length >= 500);
  assert.deepEqual([...new Set(oracle.cases.map((c) => c.day))].sort(), ['weekday', 'weekend']);
  assert.ok(new Set(oracle.cases.map((c) => `${c.from}-${c.to}`)).size >= 12);
});

test('matches the miner to the penny on every sample train, for 1 to 3 tickets', () => {
  const wrong = [];
  for (const c of oracle.cases) {
    for (let k = 1; k <= 3; k++) {
      const miner = Math.min(...Object.entries(c.miner).filter(([n]) => +n <= k).map(([, v]) => v));
      const { best } = solve({ calls: c.calls, departIso: `${c.date}T${c.dep}`, options: { maxTickets: k, stepFreeOf: stepFree }, operatorCode: c.toc, edgeProviders: [createRailProvider()] });
      const mine = best ? best.totalPence : Infinity;
      if (mine !== miner) wrong.push(`${c.from}-${c.to} ${c.day} ${c.dep} ${c.toc} k=${k}: solver ${mine}, miner ${miner}`);
    }
  }
  assert.deepEqual(wrong.slice(0, 10), []);
});

const trainAt = (from, to, day, dep, toc) => oracle.cases.find((c) => c.from === from && c.to === to && c.day === day && c.dep >= dep && (!toc || c.toc === toc));

test('Watford Junction to Milton Keynes off-peak: split at Bletchley saves £7.60', () => {
  const c = trainAt('WFJ', 'MKC', 'weekday', '12:00', 'LM');
  const { best } = solve({ calls: c.calls, departIso: `${c.date}T${c.dep}`, operatorCode: c.toc, options: { stepFreeOf: stepFree }, edgeProviders: [createRailProvider()] });
  assert.equal(best.totalPence, 1590);
  assert.equal(best.throughPence, 2350);
  assert.equal(best.savingVsThroughPence, 760);
  assert.deepEqual(best.splitAt, ['BLY']);
  assert.equal(best.tickets.length, 2);
});

test('the same journey in the peak has a smaller saving', () => {
  const c = trainAt('WFJ', 'MKC', 'weekday', '08:00', 'LM');
  const { best } = solve({ calls: c.calls, departIso: `${c.date}T${c.dep}`, operatorCode: c.toc, options: { stepFreeOf: stepFree }, edgeProviders: [createRailProvider()] });
  assert.ok(best.savingVsThroughPence < 760);
});

test('Euston to Birmingham on a Super Off-Peak train needs no split; in the morning a split saves over £10', () => {
  const quiet = trainAt('EUS', 'BHM', 'weekday', '12:00', 'LM');
  assert.equal(solve({ calls: quiet.calls, departIso: `${quiet.date}T${quiet.dep}`, operatorCode: 'LM', options: { stepFreeOf: stepFree }, edgeProviders: [createRailProvider()] }).best.savingVsThroughPence, 0);
  const am = trainAt('EUS', 'BHM', 'weekday', '09:00', 'LM');
  assert.ok(solve({ calls: am.calls, departIso: `${am.date}T${am.dep}`, operatorCode: 'LM', options: { stepFreeOf: stepFree }, edgeProviders: [createRailProvider()] }).best.savingVsThroughPence >= 1000);
});

test('defaultEdgeProviders includes rail and contactless', () => {
  assert.deepEqual(defaultEdgeProviders().map((p) => p.id), ['rail', 'payg']);
  assert.deepEqual(defaultEdgeProviders({ zonesOf: null }).map((p) => p.id), ['rail']);
});

test('Watford Junction to Euston: paper ticket to Harrow, contactless inside the zones, saves £2.60', async () => {
  await preload(['EUS', 'HRW', 'WFJ']);
  assert.deepEqual(zonesOfCrs('HRW'), [5]);
  assert.deepEqual(zonesOfCrs('EUS'), [1]);
  assert.equal(zonesOfCrs('WFJ'), null);
  const c = [
    { crs: 'WFJ', arr: null, dep: '10:00' },
    { crs: 'BSH', arr: '10:09', dep: '10:10' },
    { crs: 'HRW', arr: '10:15', dep: '10:16' },
    { crs: 'EUS', arr: '10:35', dep: null },
  ];
  const { best } = solve({ calls: c, departIso: '2027-01-12T10:00', operatorCode: 'LM', options: { stepFreeOf: stepFree } });
  assert.equal(best.throughPence, 1340);
  assert.equal(best.totalPence, 1080);
  assert.equal(best.savingVsThroughPence, 260);
  assert.deepEqual(best.tickets.map((t) => t.type), ['single', 'payg']);
  assert.equal(best.confidence, 'estimate');
  assert.ok(best.notes.some((n) => /Contactless/.test(n)));
});

test('step-free mode checks only where the passenger boards and alights, not a split stop', () => {
  const table = { 'AAA-CCC': [tier(10)], 'AAA-BBB': [tier(3)], 'BBB-CCC': [tier(4)] };
  const opts = { ...base.options, stepFree: true, stepFreeOf: (crs) => (crs === 'BBB' ? 'unknown' : 'full') };
  const { best } = solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), options: opts, edgeProviders: [rail(table)] });
  assert.equal(best.totalPence, 700, 'the split at BBB is allowed: they stay on the train');
  assert.deepEqual(best.tickets.map((t) => t.stepFree), ['full', 'full']);
  const end = { ...opts, stepFreeOf: (crs) => (crs === 'CCC' ? 'unknown' : 'full') };
  assert.equal(solve({ ...base, calls: calls('AAA', 'BBB', 'CCC'), options: end, edgeProviders: [rail(table)] }).best, null, 'an alighting station that is not step-free rules every ticket out');
});

test('preload with buses on registers the bus provider the loader returns, and leaves buses off when it fails', async () => {
  await preload(['EUS', 'WFJ'], { buses: true });
  assert.equal(CAPABILITIES.buses, false, 'no loader yet');
  await preload(['EUS', 'WFJ'], { buses: true, loadBus: () => Promise.reject(new Error('offline')) });
  assert.equal(CAPABILITIES.buses, false);
  await preload(['EUS', 'WFJ'], { buses: true, loadBus: async () => ({ createBusProvider: ({ enabled, links }) => ({ id: 'bus', enabled, links, edgesFor: () => [] }) }) });
  assert.equal(CAPABILITIES.buses, true);
  assert.equal(defaultEdgeProviders({ buses: true }).at(-1).enabled, true);
  registerEdgeProvider('bus', null);
});

test('the ticket ceiling is three, and the bus provider is included only when buses is on', () => {
  assert.equal(MAX_TICKETS, 3);
  assert.equal(CAPABILITIES.maxTickets, 3);
  registerEdgeProvider('bus', { id: 'bus', edgesFor: () => [] });
  assert.equal(CAPABILITIES.buses, true);
  assert.deepEqual(defaultEdgeProviders({ buses: true }).map((p) => p.id), ['rail', 'payg', 'bus']);
  assert.deepEqual(defaultEdgeProviders({ buses: false }).map((p) => p.id), ['rail', 'payg']);
  registerEdgeProvider('bus', null);
  assert.deepEqual(defaultEdgeProviders({ buses: true }).map((p) => p.id), ['rail', 'payg']);
});

test('fastest never prefers a leg whose time is unknown to one whose time is known', () => {
  const mk = (id, minutes) => ({ id, edgesFor: (a, b) => (a.crs === 'AAA' && b.crs === 'CCC' ? [{ from: 'AAA', to: 'CCC', pence: id === 'cheap' ? 100 : 900, minutes, validity: { ok: true }, confidence: 'exact', label: id, type: 'walk' }] : []) });
  const { best } = solve({ ...base, calls: calls('AAA', 'CCC'), options: { ...base.options, optimise: 'fastest' }, edgeProviders: [mk('cheap', null), mk('known', 5)] });
  assert.equal(best.tickets[0].label, 'known');
});

test('journey type is explicit: results say one-way, and a return gives no answer instead of mixing fare types', () => {
  const table = { 'AAA-CCC': [tier(10)], 'AAA-BBB': [tier(3)], 'BBB-CCC': [tier(4)] };
  const args = { ...base, calls: calls('AAA', 'BBB', 'CCC'), edgeProviders: [rail(table)] };
  assert.equal(solve(args).best.journeyType, 'single');
  const r = solve({ ...args, options: { ...base.options, journeyType: 'return' } });
  assert.equal(r.best, null);
  assert.equal(r.journeyType, 'return');
  assert.match(r.unsupported, /not priced yet/);
});
