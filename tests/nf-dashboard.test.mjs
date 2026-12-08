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
  normalizeBoardTheme,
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
});

test('normalizeBoardTheme defaults to modern and accepts classic', () => {
  assert.equal(normalizeBoardTheme('classic'), 'classic');
  assert.equal(normalizeBoardTheme('modern'), 'modern');
  assert.equal(normalizeBoardTheme(''), 'modern');
  assert.equal(normalizeBoardTheme(null), 'modern');
  assert.equal(normalizeBoardTheme('other'), 'modern');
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
