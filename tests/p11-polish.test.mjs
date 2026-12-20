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

// Board round 3: word and number modules, compact journey times
import { journeyLabel, arrivalHtml, wordFlapSequence, WORD_DRUMS } from '../public/js/nf-dashboard.js';

test('journeyLabel keeps long journeys short enough not to wrap', () => {
  assert.equal(journeyLabel(48), '48 min');
  assert.equal(journeyLabel(60), '1h 00');
  assert.equal(journeyLabel(429), '7h 09');
  assert.equal(journeyLabel('x'), '');
});

test('arrivalHtml splits the time into hour and minute modules', () => {
  assert.match(arrivalHtml('19:33'), /nfd-arr-hh">19<\/span>:<span class="nfd-arr-mm">33</);
  assert.match(arrivalHtml('<b>'), /&lt;b&gt;/);
});

test('wordFlapSequence steps number drums forward and ends on the target', () => {
  assert.deepEqual(wordFlapSequence('31', '33', { size: 60 }), ['32', '33']);
  assert.deepEqual(wordFlapSequence('58', '02', { size: 60 }), ['00', '01', '02']);
  assert.deepEqual(wordFlapSequence('07', '07', { size: 24 }), ['07']);
  const w = wordFlapSequence('On time', 'Delayed', { drum: WORD_DRUMS.status });
  assert.equal(w.at(-1), 'Delayed');
  assert.ok(w.length <= 3 && !w.slice(0, -1).includes('On time'));
  assert.deepEqual(wordFlapSequence('6 min', '5 min'), ['5 min']);
});

// TICK-P11-07 (D6): empty and error states
import { emptyStateHtml, errorStateHtml } from '../public/js/ui-utils.js';

test('emptyStateHtml escapes text and adds an optional action', () => {
  const html = emptyStateHtml('No <b>fares</b>.', { action: { label: 'Reset filters', attr: 'data-fares-reset' } });
  assert.match(html, /class="empty-state is-empty" role="status"/);
  assert.ok(html.includes('No &lt;b&gt;fares&lt;/b&gt;.'));
  assert.ok(html.includes('data-fares-reset>Reset filters</button>'));
  assert.ok(!emptyStateHtml('x').includes('<button'));
});

test('errorStateHtml is an alert with a Retry button', () => {
  const html = errorStateHtml('Couldn’t load.');
  assert.match(html, /is-error" role="alert"/);
  assert.ok(html.includes('data-reload-app>Retry</button>'));
});

// TICK-P11-07 (P6): page shells open from cache and refresh in the background
import fs from 'node:fs';

test('sw.js serves page shells cache-first and only keeps shells whose files are cached', async () => {
  const src = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const pick = (name) => {
    const start = src.indexOf(`function ${name}(`);
    const endMatch = /\n\}\n/.exec(src.slice(start));
    assert.ok(start >= 0 && endMatch, `could not find function ${name}`);
    return src.slice(start, start + endMatch.index + endMatch[0].length);
  };
  const setMatch = /const SPA_SHELL_PATHS = new Set\(\[[\s\S]*?\]\);/.exec(src);
  assert.ok(setMatch, 'could not find SPA_SHELL_PATHS');
  const shellKey = new Function(`${setMatch[0]}\n${pick('shellKey')}; return shellKey;`)();
  assert.equal(shellKey('/'), '/');
  assert.equal(shellKey('/index.html'), '/');
  assert.equal(shellKey('/calculator'), '/');
  assert.equal(shellKey('/planner'), '/');
  assert.equal(shellKey('/cross-london'), '/');
  assert.equal(shellKey('/fares'), '/');
  assert.equal(shellKey('/why-this-price'), '/why-this-price.html');
  assert.equal(shellKey('/404.html'), null);
  const shellAssetsCached = new Function(`return async ${pick('shellAssetsCached')};`)();
  const cache = (have) => ({ match: async (k) => (have.includes(k) ? {} : undefined) });
  const html = '<script src="./js/app.1a.js"></script><link href="./styles/app.2b.css">';
  assert.equal(await shellAssetsCached(html, cache(['/js/app.1a.js', '/styles/app.2b.css'])), true);
  assert.equal(await shellAssetsCached(html, cache(['/js/app.1a.js'])), false);
  assert.match(src, /event\.waitUntil\(refresh/);
});

// TICK-P11-07 (D1): one type-ahead station search
import { rankStationOptions } from '../public/js/station-picker.js';

test('rankStationOptions ranks code, then prefix, then word, then anywhere; skips placeholders', () => {
  const opts = [
    { value: '', label: '+ Add a station' },
    { value: 'WFJ', label: 'Watford Junction (WFJ)' },
    { value: 'HML', label: 'Hemel Hempstead (HML)' },
    { value: 'KGL', label: 'Kings Langley (KGL)' },
    { value: 'EUS', label: 'London Euston (EUS)' },
    { value: 'X', label: 'Disabled', disabled: true },
  ];
  assert.deepEqual(rankStationOptions(opts, 'hml').map((o) => o.value), ['HML']);
  assert.deepEqual(rankStationOptions(opts, 'eus').map((o) => o.value), ['EUS']);
  assert.deepEqual(rankStationOptions(opts, 'lang').map((o) => o.value), ['KGL']);
  assert.deepEqual(rankStationOptions(opts, 'on').map((o) => o.value), ['WFJ', 'EUS']);
  assert.deepEqual(rankStationOptions(opts, 'eust').map((o) => o.value), ['EUS']);
  assert.deepEqual(rankStationOptions(opts, 'l').map((o) => o.value), ['EUS', 'KGL', 'HML']);
  assert.deepEqual(rankStationOptions(opts, ''), []);
  assert.deepEqual(rankStationOptions(opts, 'add'), []);
});

// TICK-P11-07 (U7): line colours for route strips
import { lineKeysFor, stripWidth } from '../public/js/line-colours.js';

test('lineKeysFor maps line names to TfL colour keys in order', () => {
  assert.deepEqual(lineKeysFor('Victoria / Piccadilly line', 'LU'), ['victoria', 'piccadilly']);
  assert.deepEqual(lineKeysFor('Circle / Hammersmith & City line', 'LU'), ['circle', 'hc']);
  assert.deepEqual(lineKeysFor('Mildmay line (Overground)', 'LO'), ['mildmay']);
  assert.deepEqual(lineKeysFor('South Western Railway', 'NR'), ['nr']);
  assert.deepEqual(lineKeysFor('Walk (5 min to East Putney)', 'WALK'), ['walk']);
  assert.deepEqual(lineKeysFor('', 'LO'), ['overground']);
  assert.deepEqual(lineKeysFor('Southern', 'NR'), ['nr'], 'Southern is not the Central line');
});

test('stripWidth keeps short legs visible and caps long ones', () => {
  assert.equal(stripWidth(2), 1);
  assert.equal(stripWidth(28), 7);
  assert.equal(stripWidth(120), 12);
  assert.equal(stripWidth('x'), 1);
});
