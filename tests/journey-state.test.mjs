import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS,
  createJourney,
  normalise,
  toUrl,
  fromUrl,
  activeOptions,
  resetOptions,
  toSolverOptions,
  toCalculatorInput,
  fromCalculatorInput,
  loadOptions,
  saveOptions,
  effectiveMaxTickets,
  ownedKeys,
  OPTIONS_STORAGE_KEY,
} from '../public/js/journey-state.js';

const memoryStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _m: m,
  };
};

test('defaults give a complete journey that serialises to nothing', () => {
  const j = createJourney();
  assert.deepEqual(j, normalise(DEFAULTS));
  assert.equal(toUrl(j).toString(), '');
  assert.equal(activeOptions(j).length, 0);
});

test('only non-default values are written to the URL', () => {
  const j = createJourney({
    from: 'HML',
    to: 'EUS',
    railcard: '16-25 Railcard',
    optimise: 'fastest',
    splits: { allow: true, maxTickets: 2 },
    buses: true,
    when: { mode: 'depart', iso: '2027-01-12T09:30' },
  });
  const p = toUrl(j);
  assert.equal(p.get('from'), 'HML');
  assert.equal(p.get('to'), 'EUS');
  assert.equal(p.get('dt'), '2027-01-12T09:30');
  assert.equal(p.get('rc'), '16-25 Railcard');
  assert.equal(p.get('opt'), 'fastest');
  assert.equal(p.get('tk'), '2');
  assert.equal(p.get('bus'), '1');
  assert.equal(p.has('sp'), false);
  assert.equal(p.has('w'), false);
  assert.equal(p.has('vot'), false);
});

test('toUrl then fromUrl round-trips every option', () => {
  const j = createJourney({
    from: 'WFJ',
    to: 'MKC',
    when: { mode: 'arrive', iso: '2027-01-16T18:00' },
    railcard: 'Senior Railcard',
    optimise: 'simplest',
    splits: { allow: false, maxTickets: 2 },
    buses: true,
    valueOfTimePerHour: 15,
    stepFree: true,
    maxWalkMin: 5,
    maxChanges: 1,
    travelPattern: '3 days',
    avoidShortStart: true,
  });
  assert.deepEqual(fromUrl(toUrl(j)), j);
  assert.deepEqual(fromUrl(`/calculator?${toUrl(j)}`), j);
});

test('station encoder shortens ids in the URL only', () => {
  const j = createJourney({ from: 'Hemel Hempstead', to: 'London Euston' });
  const p = toUrl(j, { stationEncoder: (s) => ({ 'Hemel Hempstead': 'HML', 'London Euston': 'EUS' })[s] || s });
  assert.equal(p.get('from'), 'HML');
  assert.equal(p.get('to'), 'EUS');
});

test('fromUrl layers URL over remembered options over defaults', () => {
  const base = createJourney({ railcard: 'Senior Railcard', optimise: 'fastest', maxWalkMin: 5 });
  const j = fromUrl('?from=HML&to=EUS&opt=simplest', { base });
  assert.equal(j.optimise, 'simplest'); // URL wins
  assert.equal(j.railcard, 'Senior Railcard'); // remembered survives
  assert.equal(j.maxWalkMin, 5);
  assert.equal(j.from, 'HML');
});

test('invalid values fall back to defaults and never throw', () => {
  const j = fromUrl('?opt=bogus&tk=99&w=-4&mc=7&vot=abc&dt=2027-02-31T10:00&sp=1&bus=2');
  assert.equal(j.optimise, 'cheapest');
  assert.equal(j.splits.maxTickets, 4); // clamped
  assert.equal(j.maxWalkMin, 0); // clamped
  assert.equal(j.maxChanges, 2); // clamped
  assert.equal(j.valueOfTimePerHour, 0);
  assert.deepEqual(j.when, { mode: 'now', iso: null }); // rollover date rejected
  assert.equal(j.buses, false);
  assert.doesNotThrow(() => fromUrl(null));
  assert.doesNotThrow(() => normalise('nonsense'));
});

test('a depart time without a valid time is "now"', () => {
  assert.deepEqual(normalise({ when: { mode: 'depart', iso: null } }).when, { mode: 'now', iso: null });
});

test('control characters and long strings are dropped from station fields', () => {
  assert.equal(normalise({ from: 'a\u0000b' }).from, '');
  assert.equal(normalise({ to: 'x'.repeat(200) }).to, '');
});

test('old calculator links still parse', () => {
  const j = fromUrl('?from=HML&to=EUS&rc=None&z=None%20(Terminus%20only)&d=1%20day&t=Return&sf=1&w=15&noss=1&dt=2027-01-12T09:30');
  assert.equal(j.stepFree, true);
  assert.equal(j.maxWalkMin, 15);
  assert.equal(j.avoidShortStart, true);
  assert.equal(j.travelPattern, '1 day');
  assert.deepEqual(j.when, { mode: 'depart', iso: '2027-01-12T09:30' });
});

test('activeOptions lists each non-default with a clearing patch', () => {
  let j = createJourney({ railcard: 'Senior Railcard', buses: true, maxWalkMin: 0, splits: { allow: true, maxTickets: 2 } });
  const act = activeOptions(j);
  assert.deepEqual(act.map((a) => a.id), ['railcard', 'maxTickets', 'buses', 'walk']);
  assert.equal(act[0].label, 'Senior');
  for (const a of act) j = a.clear(j);
  assert.equal(activeOptions(j).length, 0);
  assert.deepEqual(j, createJourney());
});

test('switching splits off reads as one chip, not two', () => {
  const act = activeOptions(createJourney({ splits: { allow: false, maxTickets: 2 } }));
  assert.deepEqual(act.map((a) => a.id), ['splits']);
});

test('resetOptions keeps the route and time', () => {
  const j = createJourney({ from: 'A', to: 'B', when: { mode: 'depart', iso: '2027-01-12T09:30' }, optimise: 'fastest', buses: true });
  const r = resetOptions(j);
  assert.equal(r.from, 'A');
  assert.equal(r.to, 'B');
  assert.equal(r.when.iso, '2027-01-12T09:30');
  assert.equal(r.optimise, 'cheapest');
  assert.equal(r.buses, false);
});

test('solver options: splitting off means one ticket', () => {
  assert.equal(effectiveMaxTickets(createJourney({ splits: { allow: false, maxTickets: 3 } })), 1);
  const o = toSolverOptions(createJourney({ buses: true, valueOfTimePerHour: 10 }));
  assert.equal(o.maxTickets, 3);
  assert.equal(o.buses, true);
  assert.equal(o.valueOfTimePerHour, 10);
});

test('calculator input conversion round-trips the shared fields', () => {
  const j = createJourney({ from: 'Hemel Hempstead', to: 'London Euston', railcard: 'Senior Railcard', travelMode: 'stepfree', maxWalkMin: 15, travelPattern: '3 days', optimise: 'fastest', buses: true, valueOfTimePerHour: 10, maxChanges: 1, splits: { allow: false, maxTickets: 2 }, when: { mode: 'depart', iso: '2027-01-12T09:30' } });
  const input = toCalculatorInput(j, { journeyType: 'Single', travelWindow: 'Now' });
  assert.equal(input.journeyType, 'Single'); // unrelated fields preserved
  assert.equal(input.travelDate, '2027-01-12T09:30');
  assert.deepEqual(fromCalculatorInput(input), j);
  assert.equal(toCalculatorInput(createJourney(), {}).travelDate, null);
  assert.deepEqual(fromCalculatorInput({ from: 'A', to: 'B' }), createJourney({ from: 'A', to: 'B' }));
});

test('options are remembered, and cleared when back to defaults', () => {
  const store = memoryStorage();
  saveOptions(store, createJourney({ optimise: 'fastest', buses: true }));
  const loaded = loadOptions(store);
  assert.equal(loaded.optimise, 'fastest');
  assert.equal(loaded.buses, true);
  saveOptions(store, createJourney());
  assert.equal(store._m.has(OPTIONS_STORAGE_KEY), false);
  assert.equal(loadOptions(store), null);
});

test('corrupt storage is ignored', () => {
  const store = memoryStorage();
  store.setItem(OPTIONS_STORAGE_KEY, '{not json');
  assert.equal(loadOptions(store), null);
  store.setItem(OPTIONS_STORAGE_KEY, '[1,2]');
  assert.equal(loadOptions(store), null);
});

test('owned keys cover every key toUrl can write', () => {
  const j = createJourney({ from: 'A', to: 'B', when: { mode: 'depart', iso: '2027-01-12T09:30' }, railcard: 'X', optimise: 'fastest', splits: { allow: false, maxTickets: 2 }, buses: true, valueOfTimePerHour: 5, travelMode: 'commute', maxWalkMin: 0, maxChanges: 0, travelPattern: '2 days', avoidShortStart: true });
  const owned = new Set(ownedKeys());
  for (const k of toUrl(j).keys()) assert.ok(owned.has(k), `${k} missing from ownedKeys`);
});

test('travel mode drives stepFree, serialises as tm, and old sf links still work', () => {
  assert.equal(createJourney({ travelMode: 'stepfree' }).stepFree, true);
  assert.equal(createJourney({ travelMode: 'commute' }).stepFree, false);
  assert.equal(createJourney({ stepFree: true }).travelMode, 'stepfree');
  assert.equal(toUrl(createJourney()).has('tm'), false);
  assert.equal(toUrl(createJourney({ travelMode: 'stepfree' })).get('tm'), 'stepfree');
  assert.equal(fromUrl('?tm=commute').travelMode, 'commute');
  assert.equal(fromUrl('?sf=1').travelMode, 'stepfree');
  assert.equal(fromUrl('?tm=bogus').travelMode, 'p2p');
  assert.equal(resetOptions(createJourney({ travelMode: 'stepfree', buses: true })).travelMode, 'stepfree');
});
