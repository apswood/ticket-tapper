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
const train = (id, std = '09:10') => ({ serviceId: id, std, callingPoints: [{ crs: 'HML', dep: std }, { crs: 'BKM' }, { crs: 'EUS' }] });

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
  const solver = {
    CAPABILITIES: { buses: true, maxTickets: 3 },
    defaultEdgeProviders: ({ buses }) => ({ buses }),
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
  const out = await priceTrains(j, [train('a', '09:10'), { serviceId: 'bad', callingPoints: [] }], { importer: async () => solver });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].departIso, '2027-01-12T09:10');
  assert.equal(calls[0].railcard, 'Senior Railcard');
  assert.equal(calls[0].options.maxTickets, 2);
  assert.equal(calls[0].options.optimise, 'fastest');
  assert.deepEqual(calls[0].edgeProviders, { buses: true });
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
