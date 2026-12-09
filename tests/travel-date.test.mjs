import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayType,
  minutesOfDay,
  assumeTravelDate, resolveTravelDate, resolveTravelMonth, parseInputValue, windowMismatchNote, formatTravelDate,
} from '../public/js/travel-date.js';
import { calcEffectiveFare } from '../public/js/engine.js';

const at = (w, now) => formatTravelDate(assumeTravelDate(w, new Date(now)));

test('weekday peak assumes 08:00 on the next working day', () => {
  assert.equal(at('Weekday Peak', '2026-12-09T16:28:00'), 'Thu 10 Dec 2026, 08:00');
  assert.equal(at('Weekday Peak', '2026-12-09T06:00:00'), 'Wed 9 Dec 2026, 08:00');
  assert.equal(at('Weekday Peak', '2026-12-11T09:00:00'), 'Mon 14 Dec 2026, 08:00');
});

test('weekend assumes the nearest Saturday at 12:00 and follows today\'s date', () => {
  assert.equal(at('Weekend', '2026-12-09T16:28:00'), 'Sat 12 Dec 2026, 12:00');
  assert.equal(at('Weekend', '2026-12-12T09:00:00'), 'Sat 12 Dec 2026, 12:00');
  assert.equal(at('Weekend', '2026-12-13T13:00:00'), 'Sat 19 Dec 2026, 12:00');
});

test('a picked date wins over the assumption and sets the month', () => {
  const input = { travelWindow: 'Weekday Peak', travelDate: '2027-07-06T08:30' };
  assert.equal(resolveTravelDate(input).assumed, false);
  assert.equal(resolveTravelMonth(input), 7);
  assert.equal(parseInputValue('2026-02-31T10:00'), null);
  assert.equal(parseInputValue(''), null);
});

test('mismatched weekday/weekend picks are flagged', () => {
  assert.match(windowMismatchNote({ travelWindow: 'Weekday Peak', travelDate: '2027-07-03T09:00' }), /weekend/);
  assert.match(windowMismatchNote({ travelWindow: 'Weekend', travelDate: '2027-07-05T09:00' }), /weekday/);
  assert.equal(windowMismatchNote({ travelWindow: 'Weekend', travelDate: '2027-07-03T09:00' }), '');
});

test('the 16-25 July/August exemption follows the picked travel date', () => {
  const fare = { baseAdultFare: 15, operator: 'LNR', y1625RcEligible: true, networkRcEligible: true };
  const base = { railcard: '16-25 Railcard', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' };
  const jul = calcEffectiveFare(fare, { ...base, travelDate: '2027-07-06T08:00' });
  const jan = calcEffectiveFare(fare, { ...base, travelDate: '2027-01-12T08:00' });
  assert.equal(jan.price, 12);
  assert.ok(jul.price < 12);
});

test('dayType and minutesOfDay (shared with the miner and the fare explainer)', () => {
  assert.equal(dayType(new Date(2027, 0, 16, 9, 0)), 'weekend');
  assert.equal(dayType(new Date(2027, 0, 12, 9, 0)), 'weekday');
  assert.equal(minutesOfDay(new Date(2027, 0, 12, 8, 30)), 510);
});
