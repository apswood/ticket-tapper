import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MINED_SECTIONS,
  breakOfJourneyAllowed,
  buildMinedSectionHtml,
  formatTimetableDay,
  minedMoreLabel,
} from '../public/js/mined-anomalies.js';
import { MINED_ANOMALIES } from '../public/js/mined-anomalies-data.js';
import { formatGBP } from '../public/js/engine.js';
import { escapeHtml } from '../public/js/ui-utils.js';

const helpers = { escapeHtml, formatGBP };
const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const section = (key) => MINED_SECTIONS.find((s) => s.key === key);
const build = (key, rows) => buildMinedSectionHtml(section(key), { [key]: rows }, helpers);

// Own row, so these tests do not depend on what the generated data holds
const makeRow = (over = {}) => ({
  rank: 1,
  from: 'Alpha',
  to: 'Beta',
  fromCrs: 'AAA',
  toCrs: 'BBB',
  routeLabel: 'Test line',
  window: 'Weekday Off-Peak',
  journeyType: 'Return (Same Day)',
  operator: 'Test Trains',
  exampleTrain: { dep: '10:02', from: 'AAA', to: 'BBB', returnDep: '17:31' },
  direct: { ticket: 'Anytime Day Return', price: 20 },
  best: {
    price: 15,
    legs: [
      { from: 'Alpha', to: 'Middle', ticket: 'Day Return', price: 9.5, kind: 'rail', restriction: 'B1', routeName: 'Any Permitted' },
      { from: 'Middle', to: 'Beta', ticket: 'Contactless', price: 5.5, kind: 'payg', restriction: '', routeName: '' },
    ],
  },
  saving: 5,
  pct: 25,
  rules: ['The train must call at Middle.'],
  boj: { out: true, ret: true },
  shortKind: 'start',
  input: {},
  ...over,
});

test('Mined anomalies: a row shows the journey, train, prices, legs, rules and calculator button', () => {
  for (const { key } of MINED_SECTIONS) {
    const { html } = build(key, [makeRow()]);
    for (const text of [
      'Alpha → Beta', 'Weekday Off-Peak', 'Test Trains', '10:02 Alpha to Beta, back at 17:31', '£20.00', '£15.00', '£9.50',
      '£5.50', '£5.00', '25% less', 'Alpha to Middle', 'Middle to Beta', 'Restriction B1', 'Pay as you go',
      'The train must call at Middle.', 'Open in calculator', `data-mined-key="${key}" data-mined-idx="0"`,
    ]) {
      assert.ok(html.includes(text), `${key}: missing ${text}`);
    }
  }
});

test('Mined anomalies: five rows show first and the rest start hidden', () => {
  const six = build('splits', Array.from({ length: 6 }, () => makeRow()));
  assert.equal(six.extra, 1);
  assert.equal(six.html.match(/data-mined-extra hidden/g).length, 1);
  const five = build('splits', Array.from({ length: 5 }, () => makeRow()));
  assert.equal(five.extra, 0);
  assert.ok(!five.html.includes('data-mined-extra'));
  assert.equal(minedMoreLabel(1, false), 'Show 1 more');
  assert.equal(minedMoreLabel(1, true), 'Show fewer');
});

test('Mined anomalies: every section has an empty state', () => {
  for (const s of MINED_SECTIONS) {
    for (const data of [{}, { [s.key]: [] }]) {
      const { html, extra } = buildMinedSectionHtml(s, data, helpers);
      assert.ok(html.includes(s.empty));
      assert.equal(extra, 0);
    }
  }
});

test('Mined anomalies: short-starts state break of journey and leave out tickets that do not allow it', () => {
  const single = 'Single (One-Way)';
  assert.equal(breakOfJourneyAllowed(makeRow({ boj: { out: true, ret: false } })), false);
  assert.equal(breakOfJourneyAllowed(makeRow({ boj: { out: true, ret: false }, journeyType: single })), true);
  assert.equal(breakOfJourneyAllowed(makeRow({ boj: undefined })), false);

  const { html } = build('shortStarts', [makeRow({ boj: { out: false, ret: true } }), makeRow()]);
  assert.equal(html.match(/<tr /g).length, 1);
  assert.ok(html.includes('data-mined-idx="1"'), 'button keeps the row index from the data');
  assert.ok(html.includes('Break of journey is allowed on this ticket in both directions. Get on at Alpha'));
  assert.ok(build('shortStarts', [makeRow({ shortKind: 'finish' })]).html.includes('Get off at Beta'));
});

test('Mined anomalies: operator-only rows name the operators', () => {
  const { html } = build('operatorGaps', [makeRow({ operatorsCheap: ['Slow Co'], operatorsDear: ['Fast Co', 'Other Co'] })]);
  assert.ok(html.includes('valid only on: Slow Co'));
  assert.ok(html.includes('Not valid on: Fast Co, Other Co'));
});

test('Mined anomalies: data text is escaped and markup has no inline styles or handlers', () => {
  const { html } = build('splits', [makeRow({ from: '<img src=x onerror=alert(1)>', rules: ['<b>bold</b>'] })]);
  assert.ok(!html.includes('<img') && !html.includes('<b>'));
  assert.doesNotMatch(build('splits', [makeRow()]).html, /\sstyle=|\son\w+=|<script|—/);
});

test('Mined anomalies: timetable day is written out in full', () => {
  assert.equal(formatTimetableDay('2027-01-12'), 'Tuesday 12 January 2027');
  assert.equal(formatTimetableDay(undefined), '');
});

test('Mined anomalies: page hooks, licence wording and offline assets are in place', () => {
  const page = read('public/index.html');
  const view = page.slice(page.indexOf('id="view-anomalies"'), page.indexOf('id="view-zones"'));
  for (const { id } of MINED_SECTIONS) {
    for (const suffix of ['tbody', 'more-row', 'more']) assert.ok(view.includes(`id="${id}-${suffix}"`));
  }
  for (const re of [/id="mined-day"/, /National Rail/, /Rail Delivery Group/, /as is/, /endorses/, /Check before you buy/]) {
    assert.match(view, re);
  }
  const sw = read('public/sw.js');
  assert.ok(sw.includes("'/js/mined-anomalies.js'") && sw.includes("'/js/mined-anomalies-data.js'"));
});

test('Mined anomalies: the shipped data file renders in every section', () => {
  for (const s of MINED_SECTIONS) {
    assert.ok(Array.isArray(MINED_ANOMALIES[s.key]) && MINED_ANOMALIES[s.key].length <= 25);
    assert.doesNotMatch(buildMinedSectionHtml(s, MINED_ANOMALIES, helpers).html, /undefined|NaN|\[object/);
  }
});
