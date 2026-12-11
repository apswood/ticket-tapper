import assert from 'node:assert/strict';
import test from 'node:test';
import { scrollFadeState } from '../public/js/ui-utils.js';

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
