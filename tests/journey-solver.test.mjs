import test from 'node:test';
import assert from 'node:assert/strict';
import { createJourney } from '../public/js/journey-state.js';
import {
  priceTrains,
  solverCapabilities,
  resetSolverCache,
  shapePrice,
  weakestConfidence,
  departIsoFor,
} from '../public/js/journey-solver.js';

const missing = () => Promise.reject(new Error('not found'));
const train = (id, std = '09:10') => ({ serviceId: id, std, operatorCode: 'LM', callingPoints: [{ crs: 'HML', dep: std }, { crs: 'BKM' }, { crs: 'EUS' }] });

test('without a solver there are no prices and no per-train capability', async () => {
  resetSolverCache();
  const out = await priceTrains(createJourney(), [train('a')], { importer: missing });
  assert.deepEqual(out.prices, {});
  assert.equal(out.capabilities.perTrain, false);
  assert.equal(out.capabilities.buses, false);
});

test('a module without solve() counts as missing', async () => {
  resetSolverCache();
  const out = await priceTrains(createJourney(), [train('a')], { importer: async () => ({ other: 1 }) });
  assert.equal(out.capabilities.perTrain, false);
});

test('prices each train and passes journey options through', async () => {
  resetSolverCache();
  const calls = [];
  const preloaded = [];
  const solver = {
    CAPABILITIES: { buses: true, maxTickets: 3 },
    preload: async (crs) => {
      preloaded.push(crs);
    },
    defaultEdgeProviders: ({ extra }) => ({ extra }),
    solve: (req) => {
      calls.push(req);
      return {
        best: {
          totalPence: 1590,
          savingVsThroughPence: 760,
          effortMinutes: 0,
          tickets: [
            { from: 'HML', to: 'BKM', type: 'rail', pence: 800, restriction: 'OP', confidence: 'exact' },
            { from: 'BKM', to: 'EUS', type: 'rail', pence: 790, restriction: 'OP', confidence: 'estimate' },
          ],
          notes: [],
        },
      };
    },
  };
  const j = createJourney({ railcard: 'Senior Railcard', buses: true, optimise: 'fastest', splits: { allow: true, maxTickets: 2 }, when: { mode: 'depart', iso: '2027-01-12T09:30' } });
  const out = await priceTrains(j, [train('a', '09:10'), { serviceId: 'bad', callingPoints: [] }], { importer: async () => solver, extraProviders: [{ id: 'bus' }] });
  assert.equal(calls.length, 1);
  assert.equal(preloaded.length, 1);
  assert.ok(preloaded[0].includes('HML'));
  assert.equal(calls[0].operatorCode, 'LM');
  assert.equal(calls[0].departIso, '2027-01-12T09:10');
  assert.equal(calls[0].railcard, 'Senior Railcard');
  assert.equal(calls[0].options.maxTickets, 2);
  assert.equal(calls[0].options.optimise, 'fastest');
  assert.deepEqual(calls[0].edgeProviders, { extra: [{ id: 'bus' }] });
  assert.deepEqual(Object.keys(out.prices), ['a']);
  assert.equal(out.prices.a.totalPence, 1590);
  assert.deepEqual(out.prices.a.splitAt, ['BKM']);
  assert.equal(out.prices.a.confidence, 'estimate');
  assert.equal(out.prices.a.savingPence, 760);
  assert.equal(out.capabilities.buses, true);
});

test('a train the solver throws on is skipped, not fatal', async () => {
  resetSolverCache();
  let n = 0;
  const solver = {
    solve: () => {
      if (n++ === 0) throw new Error('boom');
      return { best: { totalPence: 500, tickets: [{ from: 'A', to: 'B', type: 'rail', pence: 500, confidence: 'exact' }] } };
    },
  };
  const out = await priceTrains(createJourney(), [train('a'), train('b')], { importer: async () => solver });
  assert.deepEqual(Object.keys(out.prices), ['b']);
});

test('shapePrice rejects empty answers and clamps savings', () => {
  assert.equal(shapePrice(null), null);
  assert.equal(shapePrice({ totalPence: 100, tickets: [] }), null);
  const p = shapePrice({ totalPence: 100, savingVsThroughPence: -5, tickets: [{ from: 'A', to: 'B', confidence: 'exact' }] });
  assert.equal(p.savingPence, 0);
  assert.deepEqual(p.splitAt, []);
});

test('the weakest ticket sets the confidence label', () => {
  assert.equal(weakestConfidence([{ confidence: 'exact' }, { confidence: 'check' }]), 'check');
  assert.equal(weakestConfidence([{ confidence: 'exact' }]), 'exact');
  assert.equal(weakestConfidence([]), 'check');
});

test('depart time uses the journey date, or today for Now', () => {
  const now = new Date(2027, 0, 5, 8, 0);
  assert.equal(departIsoFor(createJourney(), '7:05', now), '2027-01-05T07:05');
  assert.equal(departIsoFor(createJourney({ when: { mode: 'depart', iso: '2027-02-01T10:00' } }), '09:10', now), '2027-02-01T09:10');
});

test('capabilities report no solver when missing', async () => {
  resetSolverCache();
  assert.equal((await solverCapabilities({ importer: missing })).perTrain, false);
});

test('with the real solver, a West Coast train gets a priced answer', async () => {
  resetSolverCache();
  const calls = [
    { crs: 'MKC', arr: null, dep: '09:10' },
    { crs: 'EUS', arr: '10:00', dep: null },
  ];
  const out = await priceTrains(createJourney({ when: { mode: 'depart', iso: '2027-01-12T09:00' } }), [
    { serviceId: 'x', std: '09:10', operatorCode: 'LM', callingPoints: calls },
  ]);
  assert.equal(out.capabilities.perTrain, true);
  assert.equal(out.capabilities.maxTickets, 3);
  const p = out.prices.x;
  assert.ok(p, 'expected a price');
  assert.ok(p.totalPence > 0 && p.tickets.length >= 1);
});

test('Include buses registers the bus provider once and asks for buses', async () => {
  resetSolverCache();
  const registered = [];
  const asked = [];
  const solver = {
    registerEdgeProvider: (id, p) => registered.push([id, p]),
    defaultEdgeProviders: (o) => (asked.push(o.buses), []),
    solve: () => ({ best: null }),
  };
  const bus = { createBusProvider: (cfg) => ({ id: 'bus', cfg }) };
  const opts = { importer: async () => solver, busImporter: async () => bus, busLinks: [{ from: 'A', to: 'B' }] };
  await priceTrains(createJourney({ buses: true }), [train('a')], opts);
  await priceTrains(createJourney({ buses: true }), [train('a')], opts);
  await priceTrains(createJourney(), [train('a')], opts);
  assert.equal(registered.length, 1);
  assert.equal(registered[0][0], 'bus');
  assert.equal(registered[0][1].cfg.enabled, true);
  assert.deepEqual(asked, [true, true, false]);
});

test('shapePrice keeps effort and step-free notes', () => {
  const p = shapePrice({ totalPence: 100, effortKnown: false, tickets: [{ from: 'A', to: 'B', confidence: 'exact', stepFreeNotes: ['A: Step-free.'] }] });
  assert.equal(p.effortKnown, false);
  assert.deepEqual(p.tickets[0].stepFreeNotes, ['A: Step-free.']);
});
