import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateJourney } from '../public/js/engine.js';
import { openReturnTipHtml } from '../public/js/season-callout.js';

const input = {
  from: 'Milton Keynes Central', to: 'London Euston', londonZones: 'None (Terminus only)',
  journeyType: 'Single (One-Way)', daysLabel: '2 days',
};

test('singles on two days suggest an open return when it is cheaper (TICK-P09-10)', () => {
  const res = evaluateJourney({ ...input, railcard: 'Network Railcard', travelWindow: 'Weekend' }, { month: 6 });
  const tip = res.openReturnTip;
  assert.ok(tip);
  assert.equal(tip.price, 12.55); // Avanti Super Off-Peak Return £18.90 with a Network Railcard, no weekend minimum
  assert.ok(tip.saving > 0 && tip.twoSingles > tip.price);
  const html = openReturnTipHtml(tip, res);
  for (const text of ['Out one day, back another?', '£12.55', 'Network Railcard', 'keep the singles']) assert.ok(html.includes(text), text);
});

test('no open return tip for one day, for returns, or where the open return is dearer', () => {
  assert.equal(evaluateJourney({ ...input, railcard: 'None', travelWindow: 'Weekend', daysLabel: '1 day' }).openReturnTip, null);
  assert.equal(evaluateJourney({ ...input, railcard: 'None', travelWindow: 'Weekend', journeyType: 'Return (Same Day)' }).openReturnTip, null);
  assert.equal(evaluateJourney({ ...input, railcard: 'None', travelWindow: 'Weekday Off-Peak' }).openReturnTip, null);
});
