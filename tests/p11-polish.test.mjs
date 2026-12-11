// TICK-P11-05 / P11-06: small page polish helpers
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRecent, loadRecent, saveRecent, recentLabel, RECENT_MAX } from '../public/js/recent-searches.js';
import { savingBarHtml, skeletonHtml } from '../public/js/ui-utils.js';

const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('addRecent keeps the newest first, one chip per route, at most 5', () => {
  let list = [];
  for (const to of ['A', 'B', 'C', 'D', 'E', 'F']) list = addRecent(list, { from: 'X', to, win: 'Off-Peak', rc: 'None' });
  assert.equal(list.length, RECENT_MAX);
  assert.deepEqual(list.map((e) => e.to), ['F', 'E', 'D', 'C', 'B']);
  list = addRecent(list, { from: 'X', to: 'C', win: 'Anytime', rc: '16-25' });
  assert.deepEqual(list.map((e) => e.to), ['C', 'F', 'E', 'D', 'B']);
  assert.equal(list[0].win, 'Anytime');
  // Same station both ends, or a blank end, is not a search
  assert.equal(addRecent(list, { from: 'X', to: 'X' }).length, 5);
  assert.equal(addRecent([], { from: 'X', to: '' }).length, 0);
});

test('recent searches survive a reload and bad storage', () => {
  const store = memStore();
  saveRecent(store, [{ from: 'Hemel Hempstead', to: 'London Euston' }]);
  assert.deepEqual(loadRecent(store), [{ from: 'Hemel Hempstead', to: 'London Euston' }]);
  store.setItem('tt-recent-searches', '{not json');
  assert.deepEqual(loadRecent(store), []);
  assert.equal(recentLabel({ from: 'Hemel Hempstead', to: 'London Euston' }), 'Hemel Hempstead → Euston');
  assert.equal(recentLabel({ from: 'NR:XYZ', to: 'B', fromLabel: 'London Bridge', toLabel: 'Brighton' }), 'Bridge → Brighton');
});

test('savingBarHtml steps the bar by tens and skips bad input', () => {
  assert.match(savingBarHtml(43), /sb-4/);
  assert.match(savingBarHtml(2), /sb-1/);
  assert.match(savingBarHtml(250), /sb-10/);
  assert.equal(savingBarHtml(NaN), '');
  assert.doesNotMatch(savingBarHtml(50), /style=/);
});

test('skeletonHtml has a status label for screen readers and no inline styles', () => {
  const html = skeletonHtml(4, 'Loading departures');
  assert.equal((html.match(/class="skel-line"/g) || []).length, 4);
  assert.match(html, /role="status"/);
  assert.match(html, /Loading departures…/);
  assert.doesNotMatch(html, /style=/);
});
