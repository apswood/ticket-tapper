// TICK-P11-03: departure board sound helpers
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFlips, groupGain, readSoundPref, writeSoundPref, SOUND_PREF_KEY, createBoardSound } from '../public/js/nf-sound.js';
import { flapCell } from '../public/js/nf-dashboard.js';

const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('groupFlips joins flips within the window and counts settles', () => {
  const g = groupFlips([{ at: 60 }, { at: 65 }, { at: 90, settle: true }, { at: 95 }, { at: 200 }, { at: -5 }, { at: NaN }]);
  assert.deepEqual(g, [
    { at: 60, count: 2, settles: 0, words: 0 },
    { at: 90, count: 2, settles: 1, words: 0 },
    { at: 200, count: 1, settles: 0, words: 0 },
  ]);
  assert.deepEqual(groupFlips([]), []);
  assert.deepEqual(groupFlips(null), []);
});

test('groupGain grows gently and is capped', () => {
  assert.ok(groupGain(1) < groupGain(4));
  assert.ok(groupGain(4, 1) > groupGain(4, 0));
  assert.ok(groupGain(500, 10) <= 0.22);
});

test('Sound setting is remembered and defaults to off', () => {
  const store = memStore();
  assert.equal(readSoundPref(store), false);
  writeSoundPref(store, true);
  assert.equal(store.getItem(SOUND_PREF_KEY), '1');
  assert.equal(readSoundPref(store), true);
  const s = createBoardSound({ storage: store });
  assert.equal(s.isOn(), true);
  s.setOn(false);
  assert.equal(readSoundPref(store), false);
  // Throwing storage (private mode) falls back to off
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.equal(readSoundPref(bad), false);
  assert.doesNotThrow(() => writeSoundPref(bad, true));
});

test('flapCell reports one flip per animation step, settling on the last', () => {
  const kids = [];
  const fakeDoc = {
    createElement: () => {
      const n = { className: '', textContent: '', classList: { add() {}, remove() {} }, appendChild: (c) => kids.push(c), setAttribute() {} };
      return n;
    },
  };
  const el = { ownerDocument: fakeDoc, dataset: {}, textContent: '', setAttribute() {}, removeAttribute() {}, appendChild() {} };
  const schedule = [];
  const timers = [];
  flapCell(el, 'AB', { reducedMotion: false, timers, prevText: '', schedule });
  timers.forEach(clearTimeout);
  // A: 3 steps from 0 ms, B: 4 steps from 30 ms
  assert.equal(schedule.length, 7);
  assert.equal(schedule.filter((f) => f.settle).length, 2);
  assert.deepEqual(schedule.map((f) => f.at), [60, 120, 180, 90, 150, 210, 270]);
});

test('groupFlips counts word-module flaps separately', () => {
  const g = groupFlips([{ at: 80, word: true }, { at: 84 }, { at: 160, word: true, settle: true }]);
  assert.deepEqual(g, [
    { at: 80, count: 2, settles: 0, words: 1 },
    { at: 160, count: 1, settles: 1, words: 1 },
  ]);
});
