import test from 'node:test';
import assert from 'node:assert/strict';
import { hasDeparted, dropDeparted } from '../public/js/view-planner.js';

test('live boards drop trains that have already left their origin', () => {
  // 17:44 Putney, expected 17:45 (Hounslow loop L84889, seen still listed at 17:50)
  const put = { std: '17:44', etd: '17:45' };
  assert.equal(hasDeparted(put, '17:44'), false);
  assert.equal(hasDeparted(put, '17:45'), false, 'still listed in its departure minute');
  assert.equal(hasDeparted(put, '17:50'), true);
  assert.equal(hasDeparted({ std: '17:44', etd: 'On time', atd: '17:45' }, '17:44'), true, 'actual departure wins');
  assert.equal(hasDeparted({ std: '17:44', etd: 'Departed' }, '17:40'), true);
  const kept = dropDeparted([{ originCrs: 'PUT', services: [put, { std: '17:52', etd: 'On time' }] }], '17:50');
  assert.deepEqual(kept[0].services.map((s) => s.std), ['17:52']);
});

test('delayed trains with no estimate and midnight rollover are kept', () => {
  assert.equal(hasDeparted({ std: '17:30', etd: 'Delayed' }, '17:35'), false);
  assert.equal(hasDeparted({ std: '00:05', etd: 'On time' }, '23:58'), false);
  assert.equal(hasDeparted({ std: '23:58', etd: 'On time' }, '00:03'), true);
});
