import assert from 'node:assert/strict';
import test from 'node:test';
import * as uiUtils from '../public/js/ui-utils.js';
import {
  escapeHtml,
  emptyStateHtml,
  scrollFadeState,
  initScrollFades,
  SCROLLER_SELECTOR,
} from '../public/js/ui-utils.js';
import { buildSafeExternalUrl, clampWalkMinutes } from '../public/js/data.js';
import {
  RECENT_KEY,
  RECENT_MAX,
  addRecent,
  loadRecent,
  saveRecent,
  recentLabel,
  renderRecentChips,
} from '../public/js/recent-searches.js';
import { lineDotHtml, routeStripHtml } from '../public/js/line-colours.js';

const memStore = (initial = null) => {
  const m = new Map(initial ? [[RECENT_KEY, initial]] : []);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('scrollFadeState: no fade when the row fits', () => {
  assert.equal(scrollFadeState(0, 400, 400), null);
  assert.equal(scrollFadeState(0, 401, 400), null);
});

test('scrollFadeState: fades the cut edge as the row scrolls', () => {
  assert.equal(scrollFadeState(0, 900, 400), 'end');
  assert.equal(scrollFadeState(200, 900, 400), 'both');
  assert.equal(scrollFadeState(500, 900, 400), 'start');
  assert.equal(scrollFadeState(499.5, 900, 400), 'start');
});

test('escapeHtml escapes all five HTML special characters', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

test('ui-utils.js does not duplicate data.js URL/walk helpers; canonical buildSafeExternalUrl enforces strict rules', () => {
  assert.equal('safeExternalUrl' in uiUtils, false);
  assert.equal('clampWalkMinutes' in uiUtils, false);
  const hosts = ['www.brfares.com', 'www.nationalrail.co.uk'];
  assert.equal(
    buildSafeExternalUrl('https://www.brfares.com/!fares?orig=HML&dest=EUS', hosts),
    'https://www.brfares.com/!fares?orig=HML&dest=EUS'
  );
  assert.equal(buildSafeExternalUrl('https://WWW.NATIONALRAIL.CO.UK/journey', hosts), 'https://www.nationalrail.co.uk/journey');
  assert.equal(buildSafeExternalUrl('http://www.brfares.com/', hosts), null);
  assert.equal(buildSafeExternalUrl('javascript:alert(1)', hosts), null);
  assert.equal(buildSafeExternalUrl('https://user:pass@www.brfares.com/', hosts), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com:8443/', hosts), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com.evil.example/', hosts), null);
  assert.equal(buildSafeExternalUrl('https://sub.www.brfares.com/', hosts), null);
  assert.equal(buildSafeExternalUrl('https://evil.example\\@www.brfares.com/', hosts), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/\nfoo', hosts), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/', []), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/', null), null);
});

test('clampWalkMinutes clamps integers to 0..30 and rejects bad inputs to fallback', () => {
  assert.equal(clampWalkMinutes(0), 0);
  assert.equal(clampWalkMinutes('0'), 0);
  assert.equal(clampWalkMinutes(15), 15);
  assert.equal(clampWalkMinutes('20'), 20);
  assert.equal(clampWalkMinutes(45), 30);
  assert.equal(clampWalkMinutes('99'), 30);
  assert.equal(clampWalkMinutes(-5, 10), 10);
  assert.equal(clampWalkMinutes('-5', 10), 10);
  assert.equal(clampWalkMinutes(12.5, 10), 10);
  assert.equal(clampWalkMinutes('12.5', 10), 10);
  assert.equal(clampWalkMinutes(NaN, 10), 10);
  assert.equal(clampWalkMinutes(Infinity, 10), 10);
  assert.equal(clampWalkMinutes('', 10), 10);
  assert.equal(clampWalkMinutes(null, 5), 5);
  assert.equal(clampWalkMinutes(undefined, 99), 10);
});

test('emptyStateHtml validates action.attr and tone strictly', () => {
  const ok = emptyStateHtml('Empty', { action: { label: 'Reset', attr: 'data-fares-reset' } });
  assert.ok(ok.includes('data-fares-reset>Reset</button>'));
  assert.throws(() => emptyStateHtml('x', { action: { label: 'Bad', attr: 'onclick=alert(1)' } }), TypeError);
  assert.throws(() => emptyStateHtml('x', { action: { label: 'Bad', attr: 'data-ok onclick=alert(1)' } }), TypeError);
  assert.throws(() => emptyStateHtml('x', { action: { label: 'Bad', attr: 'data-UPPER' } }), TypeError);
  const badTone = emptyStateHtml('x', { tone: 'evil" onclick="x' });
  assert.ok(badTone.includes('class="empty-state is-empty" role="status"'));
});

test('SCROLLER_SELECTOR and initScrollFades include .calc-jump and chip scrollers', () => {
  for (const cls of ['.calc-jump', '.chip-scroller', '.calc-quick-picks', '.pathfinder-presets', '.origin-chips']) {
    assert.ok(SCROLLER_SELECTOR.includes(cls), `missing ${cls} in SCROLLER_SELECTOR`);
  }
  const el = {
    scrollLeft: 0,
    scrollWidth: 600,
    clientWidth: 300,
    dataset: {},
    addEventListener() {},
    querySelector: () => null,
  };
  let queriedSelector = '';
  const root = {
    querySelectorAll(sel) {
      queriedSelector = sel;
      return [el];
    },
    addEventListener() {},
  };
  initScrollFades(root);
  assert.equal(queriedSelector, SCROLLER_SELECTOR);
  assert.equal(el.dataset.fade, 'end');
});

test('recent-searches preserves fromTflName/toTflName and validates stored entries strictly', () => {
  const tflTrip = {
    from: 'TfL Zone 2',
    to: 'TfL Zone 2',
    fromTflName: 'West Hampstead',
    toTflName: 'Canary Wharf',
    fromLabel: 'West Hampstead',
    toLabel: 'Canary Wharf',
    win: 'Weekday Off-Peak',
    rc: '16-25 Railcard',
  };
  const added = addRecent([], tflTrip);
  assert.equal(added.length, 1);
  assert.equal(added[0].fromTflName, 'West Hampstead');
  assert.equal(added[0].toTflName, 'Canary Wharf');

  const store = memStore();
  saveRecent(store, added);
  const loaded = loadRecent(store);
  assert.deepEqual(loaded, [tflTrip]);
  assert.equal(recentLabel(loaded[0]), 'West Hampstead → Canary Wharf');
  assert.equal(recentLabel({ from: 'NR:Euston', to: 'NR:Paddington', fromLabel: 'EUS · London Euston', toLabel: 'PAD · London Paddington' }), 'Euston → Paddington');
  assert.equal(recentLabel({ from: 'TfL Zone 1', to: 'TfL Zone 2', fromTflName: 'Paddington (Circle & H&C)', fromLabel: 'PAD · Paddington', toLabel: 'GHR · Goldhawk Road' }), 'Paddington (Circle & H&C) → Goldhawk Road');
  const enumStore = memStore();
  saveRecent(enumStore, [{ from: 'A', to: 'B', win: 'bogus', rc: 'bad-rc' }]);
  assert.deepEqual(JSON.parse(enumStore.getItem(RECENT_KEY)), [{ from: 'A', to: 'B' }]);

  // Distinct TfL pairs in the same zone stay separate
  const second = { ...tflTrip, fromTflName: 'Stratford', fromLabel: 'Stratford' };
  const both = addRecent(added, second);
  assert.equal(both.length, 2);

  // Same TfL station at both ends is rejected
  assert.equal(addRecent([], { ...tflTrip, toTflName: 'West Hampstead' }).length, 0);

  // renderRecentChips emits escaped data-quick-fn / data-quick-tn
  const chipEl = { hidden: true, innerHTML: '' };
  renderRecentChips(chipEl, [{ ...tflTrip, fromTflName: "King's Cross", toTflName: 'Canary Wharf', fromLabel: "King's Cross" }]);
  assert.equal(chipEl.hidden, false);
  assert.ok(chipEl.innerHTML.includes('data-quick-fn="King&#39;s Cross"'));
  assert.ok(chipEl.innerHTML.includes('data-quick-tn="Canary Wharf"'));

  // Poisoned localStorage entries are dropped or sanitized, and capped at RECENT_MAX (<= 12)
  const poisoned = [
    null,
    'str',
    [],
    { from: 'A'.repeat(81), to: 'B' },
    { from: 'A\nB', to: 'C' },
    { from: 'TfL Zone 2', to: 'TfL Zone 2' },
    { from: 'Ok', to: 'End', fromTflName: 123 },
    { from: 'Ok', to: 'End', fromTflName: 'X'.repeat(81) },
    { from: 'London Euston', to: 'Brighton', win: '"><script>', rc: 'bad-rc', extra: 'dropped' },
    ...Array.from({ length: 15 }, (_, i) => ({ from: `S${i}`, to: `T${i}`, win: 'Weekend', rc: 'None' })),
  ];
  const poisonedStore = memStore(JSON.stringify(poisoned));
  const clean = loadRecent(poisonedStore);
  assert.equal(clean.length, RECENT_MAX);
  assert.deepEqual(clean[0], { from: 'London Euston', to: 'Brighton' });
  assert.deepEqual(clean[1], { from: 'S0', to: 'T0', win: 'Weekend', rc: 'None' });
});

test('routeStripHtml and lineDotHtml escape all interpolated values and stay logo-free', () => {
  const html = routeStripHtml([
    { fromName: "King's Cross", toName: 'Stratford <1>', line: 'Elizabeth "line"', mode: 'EL', mins: 12 },
    { fromName: 'Stratford <1>', toName: 'Canary Wharf', line: 'Jubilee line', mode: 'LU', mins: 8 },
  ]);
  assert.ok(html.includes('ln-elizabeth'));
  assert.ok(html.includes('ln-jubilee'));
  assert.ok(html.includes('King&#39;s Cross'));
  assert.ok(html.includes('Stratford &lt;1&gt;'));
  assert.ok(html.includes('Elizabeth &quot;line&quot;'));
  assert.ok(!html.includes('<1>'));
  assert.equal(routeStripHtml([]), '');
  assert.equal(routeStripHtml(null), '');
  assert.ok(lineDotHtml('Victoria line', 'LU', { label: "Tom's <tip>" }).includes('title="Tom&#39;s &lt;tip&gt;"'));
  const partialStrip = routeStripHtml([{ fromName: 'Euston' }, { line: 'Jubilee line', mode: 'LU' }, {}]);
  assert.ok(!partialStrip.includes(' to :'));
  assert.ok(!partialStrip.includes('to :'));
  assert.ok(partialStrip.includes('title="Euston"'));
  assert.ok(partialStrip.includes('title="Jubilee line"'));
  assert.ok(!partialStrip.includes('title=""'));
});
