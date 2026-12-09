import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatClock,
  secondsUntil,
  countdownLabel,
  statusLabel,
  statusTone,
  nextToGo,
  pageRows,
  freshnessState,
  callingAtText,
  paginateCallingAt,
  formatChalkCallingAt,
  finalDestinationOf,
  normalizeBoardTheme,
  BOARD_ERAS,
  renderSevenSegClock,
  renderDialClock,
  renderFlipClock,
  filterRows,
  flapCell,
  restoreStaticCell,
  STALE_AFTER_MS,
} from '../public/js/nf-dashboard.js';

test('formatClock shows London time, not the machine zone', () => {
  // 12:34:56 UTC in winter is 12:34:56 in London; in summer (BST) it is 13:34:56.
  const winter = formatClock(new Date('2026-12-08T12:34:56Z'));
  assert.deepEqual([winter.hh, winter.mm, winter.ss, winter.dateLabel], ['12', '34', '56', 'Tue 8 Dec']);
  const summer = formatClock(new Date('2026-07-08T12:34:56Z'));
  assert.equal(summer.hh, '13');
});

test('secondsUntil handles the midnight rollover in both directions', () => {
  assert.equal(secondsUntil(18 * 60 + 19, 18 * 3600 + 15 * 60), 4 * 60);
  // 00:05 (stored as 1445) seen at 23:58
  assert.equal(secondsUntil(1445, 23 * 3600 + 58 * 60), 7 * 60);
  // a 23:58 departure seen at 00:03 is five minutes in the past
  assert.equal(secondsUntil(23 * 60 + 58, 3 * 60), -5 * 60);
});

test('countdownLabel reads like a station board', () => {
  assert.equal(countdownLabel(30), 'Due');
  assert.equal(countdownLabel(-20), 'Due');
  assert.equal(countdownLabel(61), '2 min');
  assert.equal(countdownLabel(6 * 60), '6 min');
  assert.equal(countdownLabel(65 * 60), '1h 05');
  assert.equal(countdownLabel(-90), '', 'gone once a minute past departure');
});

test('statusLabel and statusTone', () => {
  assert.equal(statusLabel({ etd: 'On time' }), 'On time');
  assert.equal(statusLabel({}), 'On time');
  assert.equal(statusLabel({ etd: '18:24' }), 'Exp 18:24');
  assert.equal(statusLabel({ etd: 'Delayed' }), 'Delayed');
  assert.equal(statusTone({ etd: 'On time' }), 'on-time');
  assert.equal(statusTone({ etd: '18:24' }), 'late');
  assert.equal(statusTone({ etd: 'Cancelled' }), 'cancelled');
});

test('filterRows matches the Next fastest filter: name contains or exact CRS', () => {
  const rows = [
    { destName: 'Hemel Hempstead', destCrs: 'HML' },
    { destName: 'Brighton', destCrs: 'BTN' },
  ];
  assert.equal(filterRows(rows, '').length, 2);
  assert.equal(filterRows(rows, '  hemel ').length, 1);
  assert.equal(filterRows(rows, 'btn')[0].destName, 'Brighton');
  assert.equal(filterRows(rows, 'zzz').length, 0);
  assert.deepEqual(filterRows(null, 'x'), []);
});

test('nextToGo picks the soonest train still to go, A-Z order untouched', () => {
  const rows = [
    { destName: 'Alexandra Palace', depMin: 18 * 60 + 19 },
    { destName: 'Arlesey', depMin: 18 * 60 + 22 },
    { destName: 'Baldock', depMin: 18 * 60 + 14 }, // already gone at 18:16:00
    { destName: 'Bedford', depMin: 18 * 60 + 17 },
  ];
  const now = 18 * 3600 + 16 * 60;
  assert.equal(nextToGo(rows, now).destName, 'Bedford');
  assert.equal(nextToGo([], now), null);
  assert.equal(nextToGo([{ destName: 'X', depMin: 17 * 60 }], now), null);
});

test('pageRows splits into pages and never returns zero pages', () => {
  assert.deepEqual(pageRows([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(pageRows([], 5), [[]]);
  assert.equal(pageRows([1, 2, 3], 0).length, 3, 'perPage floors at 1');
});

test('freshnessState: live, stale, offline and timetable', () => {
  const nowMs = 1_000_000_000;
  assert.equal(freshnessState({ mode: 'live', isLive: true, lastOkMs: nowMs - 10_000, nowMs }), 'live');
  assert.equal(freshnessState({ mode: 'live', isLive: true, lastOkMs: nowMs - STALE_AFTER_MS - 1, nowMs }), 'stale');
  assert.equal(freshnessState({ mode: 'live', isLive: false, lastOkMs: 0, nowMs }), 'offline');
  assert.equal(freshnessState({ mode: 'scheduled', isLive: false, lastOkMs: 0, nowMs }), 'timetable');
});

test('callingAtText stops at the arrival stop and skips cancelled calls', () => {
  const row = {
    destCrs: 'WGC',
    destName: 'Welwyn Garden City',
    service: {
      callingPoints: [
        { crs: 'FPK', name: 'Finsbury Park' },
        { crs: 'AAP', name: 'Alexandra Palace', isCancelled: true },
        { crs: 'WGC', name: 'Welwyn Garden City' },
        { crs: 'HAT', name: 'Hatfield' },
      ],
    },
  };
  assert.equal(callingAtText(row), 'Finsbury Park · Welwyn Garden City');
  assert.equal(callingAtText({ destName: 'Bedford', service: {} }), 'Bedford');
  assert.equal(callingAtText(row, { toFinal: true }), 'Finsbury Park · Welwyn Garden City · Hatfield');
});

test('formatChalkCallingAt leaves short lists intact and caps long lists with ellipsis and cont.', () => {
  const short = 'Calling at: Finsbury Park · Hatfield';
  assert.equal(formatChalkCallingAt(short, 165), short);
  const long = 'Calling at: ' + Array.from({ length: 20 }, (_, i) => `Station Number ${i + 1}`).join(' · ');
  const capped = formatChalkCallingAt(long, 110);
  assert.ok(capped.length <= 110, `expected <= 110 chars, got ${capped.length}`);
  assert.match(capped, /… \(cont\.\)$/);
});

test('paginateCallingAt splits long calling lists into clean multi-page chunks without dropping stops', () => {
  const short = 'Calling at: Finsbury Park · Hatfield';
  assert.deepEqual(paginateCallingAt(short, 115), [short]);
  const stops = Array.from({ length: 12 }, (_, i) => `Station ${i + 1}`);
  const full = `Calling at: ${stops.join(' · ')}`;
  const pages = paginateCallingAt(full, 65);
  assert.ok(pages.length >= 2, 'should split into multiple pages');
  assert.match(pages[0], /^Calling at: .* …$/);
  assert.match(pages[1], /^\(cont\.\) /);
  assert.ok(pages.at(-1).includes('Station 12'), 'last page includes the final stop');
});

test('finalDestinationOf is the end of the train route, not the row stop picked A-Z', () => {
  const row = {
    destName: 'Alexandra Palace',
    service: { callingPoints: [{ crs: 'AAP', name: 'Alexandra Palace' }, { crs: 'WGC', name: 'Welwyn Garden City' }, { crs: 'HAT', name: 'Hatfield', isCancelled: true }] },
  };
  assert.equal(finalDestinationOf(row), 'Welwyn Garden City');
  assert.equal(finalDestinationOf({ destName: 'X', service: { finalDestinationName: 'Cambridge', callingPoints: [{ name: 'Y' }] } }), 'Cambridge');
  assert.equal(finalDestinationOf({ destName: 'Bedford', service: {} }), 'Bedford');
});

test('normalizeBoardTheme accepts all six historical eras, migrates classic, and defaults to modern', () => {
  assert.deepEqual(BOARD_ERAS.map((e) => e.id), ['slats', 'lightboxes', 'solari', 'crt', 'dotmatrix', 'modern']);
  for (const id of ['slats', 'lightboxes', 'solari', 'crt', 'dotmatrix', 'modern']) {
    assert.equal(normalizeBoardTheme(id), id);
  }
  assert.equal(normalizeBoardTheme('classic'), 'solari', 'legacy classic value migrates to solari');
  assert.equal(normalizeBoardTheme(''), 'modern');
  assert.equal(normalizeBoardTheme(null), 'modern');
  assert.equal(normalizeBoardTheme('unknown'), 'modern');
});

test('renderSevenSegClock builds an SVG with lit yellow HH:MM and red SS 7-segment digits', () => {
  const svg = renderSevenSegClock('12', '01', '25', false);
  assert.match(svg, /class="nfd-seg-svg"/);
  assert.equal((svg.match(/class="is-hm"/g) || []).length, 4);
  assert.equal((svg.match(/class="is-sec"/g) || []).length, 2);
  assert.match(svg, /class="nfd-seg is-on"/);
  const dimmed = renderSevenSegClock('12', '01', '25', true);
  assert.match(dimmed, /nfd-seg-dot is-dim/);
});

test('renderDialClock builds modernist (red second hand) and roman (Roman numerals) dial SVGs', () => {
  const mod = renderDialClock('09', '23', '56', 'modernist');
  assert.match(mod, /nfd-dial-svg is-modernist/);
  assert.match(mod, /#d62828/);
  const rom = renderDialClock('03', '45', '00', 'roman');
  assert.match(rom, /nfd-dial-svg is-roman/);
  assert.match(rom, />XII</);
  assert.match(rom, />IIII</);
});

test('renderFlipClock only marks changed digit cards as flipping', () => {
  const first = renderFlipClock('12', '34', '56', null);
  assert.match(first, /nfd-flip-clock/);
  assert.equal((first.match(/is-flipping/g) || []).length, 0);
  const next = renderFlipClock('12', '34', '57', { hh: '12', mm: '34', ss: '56' });
  assert.equal((next.match(/is-flipping/g) || []).length, 1, 'only the changed seconds digit flips');
});

test('flapCell respects reducedMotion, diffs unchanged cells, and restoreStaticCell resets text', () => {
  const attrs = new Map();
  const fakeEl = {
    textContent: 'On time',
    dataset: {},
    setAttribute(k, v) { attrs.set(k, v); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
  };
  const timers = [];

  // Reduced motion renders static text without scheduling timers
  assert.equal(flapCell(fakeEl, 'Exp 18:24', { reducedMotion: true, timers }), false);
  assert.equal(fakeEl.textContent, 'Exp 18:24');
  assert.equal(fakeEl.dataset.flapText, 'Exp 18:24');
  assert.equal(fakeEl.dataset.flapRendered, '1');
  assert.equal(timers.length, 0);

  // Diffing: calling again with the same text is a no-op
  assert.equal(flapCell(fakeEl, 'Exp 18:24', { reducedMotion: false, timers }), false);
  assert.equal(timers.length, 0);

  // Restoring static cell clears flapRendered and keeps text
  restoreStaticCell(fakeEl);
  assert.equal(fakeEl.textContent, 'Exp 18:24');
  assert.equal(fakeEl.dataset.flapRendered, undefined);
});
