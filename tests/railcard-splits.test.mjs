import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RAILCARDS } from '../public/js/data.js';
import { evaluateJourney, floorTo5p } from '../public/js/engine.js';
import { RAIL_SPLITS } from '../public/js/rail-splits-data.js';
import { findRailSplit } from '../public/js/rail-splits.js';
import { buildRailcardSplitHtml, priceSplitWithRailcard } from '../public/js/railcard-splits.js';

const makeRes = ({
  railcard = 'None',
  travelWindow = 'Weekday Off-Peak',
  journeyType = 'Return (Same Day)',
  fromName = 'Alpha',
  toName = 'Gamma',
  fromArea = true,
  toArea = true,
  options = [],
  londonAddon = 0,
  days = 1,
  lowOrder = 1,
  month = 6,
  daysLabel = '1 day',
} = {}) => ({
  input: {
    from: fromName,
    to: toName,
    railcard,
    travelWindow,
    journeyType,
    daysLabel,
    month,
  },
  fromStn: { name: fromName, networkRcArea: fromArea },
  toStn: { name: toName, networkRcArea: toArea },
  londonAddon,
  days,
  lowOrder,
  options,
});

const makeSplit = (over = {}) => ({
  through: 50.0,
  throughTicket: 'Off-Peak Day Return (CDR)',
  operator: 'Test Rail',
  dep: '10:30',
  returnDep: '17:15',
  legs: [
    { to: 'Beta', price: 30.0, ticket: 'Off-Peak Day Return (CDR)', restriction: 'B1', routeName: 'Any Permitted' },
    { to: 'Gamma', price: 10.0, ticket: 'Off-Peak Day Return (CDR)', restriction: 'B1', routeName: 'Any Permitted' },
  ],
  price: 40.0,
  checkContactless: false,
  timeLimited: true,
  ...over,
});

test('Network Railcard £13 weekday minimum on a two-ticket split: mixed legs and suppressed splits', () => {
  // Real mined split: London Euston -> Milton Keynes Central Off-Peak Single (£17.50 through vs £11.60 + £5.00 = £16.60 adult).
  // With Network Railcard (£13 weekday min), through drops to £13.00 while both short legs stay at adult (£16.60) -> null.
  const eusMkcInput = {
    from: 'London Euston',
    to: 'Milton Keynes Central',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  };
  const eusMkcRes = evaluateJourney(eusMkcInput, { month: 6 });
  const eusMkcSplit = findRailSplit(RAIL_SPLITS, {
    fromCrs: eusMkcRes.fromStn.crs,
    toCrs: eusMkcRes.toStn.crs,
    travelWindow: eusMkcInput.travelWindow,
    journeyType: eusMkcInput.journeyType,
  });
  assert.ok(eusMkcSplit, 'Expected mined adult split for EUS->MKC Off-Peak Single');
  assert.equal(priceSplitWithRailcard(eusMkcSplit, eusMkcRes), null);

  // Two-ticket split where Leg 2 (£16.00 -> raw £10.65 -> clamped £13.00) is still cheaper than £16.00 adult
  const clampedBoth = priceSplitWithRailcard(
    makeSplit({
      through: 50.0,
      legs: [
        { to: 'Beta', price: 25.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
        { to: 'Gamma', price: 16.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
      ],
      price: 41.0,
    }),
    makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekday Off-Peak' })
  );
  assert.ok(clampedBoth);
  assert.equal(clampedBoth.legs[0].effectivePrice, 16.65);
  assert.equal(clampedBoth.legs[0].railcardApplied, true);
  assert.equal(clampedBoth.legs[0].clamped, false);
  assert.equal(clampedBoth.legs[1].effectivePrice, 13.0);
  assert.equal(clampedBoth.legs[1].railcardApplied, true);
  assert.equal(clampedBoth.legs[1].clamped, true);
  assert.match(clampedBoth.legs[1].reason, /£13\.00/);
  assert.equal(clampedBoth.total, 29.65);
  assert.equal(clampedBoth.throughPrice, 33.3);
  assert.equal(clampedBoth.saving, 3.65);

  // Mixed-leg pricing: Leg 1 (£30 -> £19.95) discounted, Leg 2 (£10 -> £13 min > £10) kept at adult £10.00
  const mixed = priceSplitWithRailcard(
    makeSplit(),
    makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekday Off-Peak' })
  );
  assert.ok(mixed);
  assert.equal(mixed.legs[0].effectivePrice, 19.95);
  assert.equal(mixed.legs[0].railcardApplied, true);
  assert.equal(mixed.legs[1].effectivePrice, 10.0);
  assert.equal(mixed.legs[1].adultPrice, 10.0);
  assert.equal(mixed.legs[1].railcardApplied, false);
  assert.match(mixed.legs[1].reason, /£13\.00/);
  assert.equal(mixed.total, 29.95);
  assert.equal(mixed.saving, 3.35);

  // When both legs are under £13 and discounted through beats adult split -> returns null
  const killedByMin = priceSplitWithRailcard(
    makeSplit({
      through: 24.0,
      legs: [
        { to: 'Beta', price: 11.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
        { to: 'Gamma', price: 9.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
      ],
      price: 20.0,
    }),
    makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekday Off-Peak' })
  );
  // Discounted through = floorTo5p(24 * 0.666) = £15.95 < adult split £20.00
  assert.equal(killedByMin, null);
});

test('Network Railcard Weekend has no £13 minimum; Weekday Peak is invalid before 10:00; outside networkRcArea stays adult', () => {
  // Weekend: no £13 minimum fare on either leg
  const weekend = priceSplitWithRailcard(
    makeSplit({
      through: 30.0,
      legs: [
        { to: 'Beta', price: 16.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
        { to: 'Gamma', price: 8.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
      ],
      price: 24.0,
    }),
    makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekend' })
  );
  assert.ok(weekend);
  assert.equal(weekend.legs[0].effectivePrice, floorTo5p(16.0 * 0.666));
  assert.equal(weekend.legs[0].railcardApplied, true);
  assert.equal(weekend.legs[1].effectivePrice, floorTo5p(8.0 * 0.666));
  assert.equal(weekend.legs[1].railcardApplied, true);
  assert.equal(weekend.throughPrice, 19.95);
  assert.equal(weekend.total, 15.95);
  assert.equal(weekend.saving, 4.0);

  // Weekday Peak: Network Railcard not valid before 10:00 Mon-Fri; adult prices apply to all legs and through
  const peak = priceSplitWithRailcard(
    makeSplit({ through: 50.0 }),
    makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekday Peak' })
  );
  assert.ok(peak);
  assert.equal(peak.legs[0].railcardApplied, false);
  assert.equal(peak.legs[1].railcardApplied, false);
  assert.match(peak.legs[0].reason, /before 10:00/);
  assert.equal(peak.total, 40.0);
  assert.equal(peak.throughPrice, 50.0);
  assert.equal(peak.saving, 10.0);

  // Network Railcard area boundary: Leg 1 starts outside networkRcArea (stays adult), Leg 2 inside (gets 1/3 off)
  const areaMixed = priceSplitWithRailcard(
    makeSplit({
      through: 60.0,
      legs: [
        { to: 'Milton Keynes Central', price: 20.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
        { to: 'London Euston', price: 30.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
      ],
      price: 50.0,
    }),
    makeRes({
      railcard: 'Network Railcard',
      travelWindow: 'Weekday Off-Peak',
      fromName: 'Birmingham New Street',
      toName: 'London Euston',
      fromArea: false,
      toArea: true,
    })
  );
  assert.ok(areaMixed);
  assert.equal(areaMixed.legs[0].railcardApplied, false);
  assert.equal(areaMixed.legs[0].effectivePrice, 20.0);
  assert.match(areaMixed.legs[0].reason, /Outside Network Railcard area/);
  assert.equal(areaMixed.legs[1].railcardApplied, true);
  assert.equal(areaMixed.legs[1].effectivePrice, 19.95);
  assert.equal(areaMixed.total, 39.95);
  assert.equal(areaMixed.throughPrice, 60.0);
  assert.equal(areaMixed.saving, 20.05);
});

test('16-25 and 26-30 Railcard £12 weekday peak minimum on two-ticket split and July/August exemption', () => {
  // Real mined split: London Euston -> Milton Keynes Central Weekday Peak Return:
  // Adult through = £42.80 (rebuilt Dec 2026; was £43.20), adult legs = £27.90 + £11.00 = £38.90.
  const baseInput = {
    from: 'London Euston',
    to: 'Milton Keynes Central',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  };

  // Non-summer (June = month 6): 16-25 £12 peak min leaves Leg 2 at £11.00 adult -> £18.55 + £11.00 = £29.55 vs £28.50 through -> null
  const jun1625Res = evaluateJourney({ ...baseInput, railcard: '16-25 Railcard' }, { month: 6 });
  const split = findRailSplit(RAIL_SPLITS, {
    fromCrs: jun1625Res.fromStn.crs,
    toCrs: jun1625Res.toStn.crs,
    travelWindow: baseInput.travelWindow,
    journeyType: baseInput.journeyType,
  });
  assert.ok(split);
  assert.equal(priceSplitWithRailcard(split, jun1625Res), null);

  // July (month 7): 16-25 is exempt from £12 min -> £18.55 + £7.30 = £25.85 vs £27.95 (16-25 on the £42.00 Lumo Anytime Return) -> saves £2.10
  const jul1625Res = evaluateJourney({ ...baseInput, railcard: '16-25 Railcard' }, { month: 7 });
  const jul1625Split = priceSplitWithRailcard(split, jul1625Res);
  assert.ok(jul1625Split);
  assert.equal(jul1625Split.legs[0].effectivePrice, 18.55);
  assert.equal(jul1625Split.legs[0].railcardApplied, true);
  assert.equal(jul1625Split.legs[1].effectivePrice, 7.3);
  assert.equal(jul1625Split.legs[1].railcardApplied, true);
  assert.equal(jul1625Split.total, 25.85);
  assert.equal(jul1625Split.saving, 2.1);

  // 26-30 in July (month 7): NOT exempt from £12 min -> £18.55 + £11.00 = £29.55 vs £28.50 through -> null
  const jul2630Res = evaluateJourney({ ...baseInput, railcard: '26-30 Railcard' }, { month: 7 });
  assert.equal(priceSplitWithRailcard(split, jul2630Res), null);

  // Explicit two-ticket peak split where Leg 2 (£15.00 -> raw £9.95 -> clamped £12.00) beats adult £15.00 and saves vs through
  const peakClamped = priceSplitWithRailcard(
    makeSplit({
      through: 45.0,
      throughTicket: 'Anytime Day Return (SDR)',
      legs: [
        { to: 'Beta', price: 24.0, ticket: 'Anytime Day Return (SDR)', restriction: '', routeName: 'Any Permitted' },
        { to: 'Gamma', price: 15.0, ticket: 'Anytime Day Return (SDR)', restriction: '', routeName: 'Any Permitted' },
      ],
      price: 39.0,
    }),
    makeRes({ railcard: '16-25 Railcard', travelWindow: 'Weekday Peak', month: 6 })
  );
  assert.ok(peakClamped);
  assert.equal(peakClamped.legs[0].effectivePrice, 15.95);
  assert.equal(peakClamped.legs[0].clamped, false);
  assert.equal(peakClamped.legs[1].effectivePrice, 12.0);
  assert.equal(peakClamped.legs[1].clamped, true);
  assert.equal(peakClamped.legs[1].railcardApplied, true);
  assert.equal(peakClamped.total, 27.95);
  assert.equal(peakClamped.throughPrice, 29.95);
  assert.equal(peakClamped.saving, 2.0);

  // Mixed-leg 26-30 Weekday Peak: Leg 1 (£30 -> £19.95) discounted, Leg 2 (£10 -> £12 min > £10) kept at adult £10.00
  const peakMixed = priceSplitWithRailcard(
    makeSplit({ through: 50.0, throughTicket: 'Anytime Day Return (SDR)' }),
    makeRes({ railcard: '26-30 Railcard', travelWindow: 'Weekday Peak', month: 7 })
  );
  assert.ok(peakMixed);
  assert.equal(peakMixed.legs[0].effectivePrice, 19.95);
  assert.equal(peakMixed.legs[0].railcardApplied, true);
  assert.equal(peakMixed.legs[1].effectivePrice, 10.0);
  assert.equal(peakMixed.legs[1].railcardApplied, false);
  assert.match(peakMixed.legs[1].reason, /£12\.00/);
  assert.equal(peakMixed.total, 29.95);
  assert.equal(peakMixed.saving, 3.35);
});

test('All remaining Railcards in RAILCARDS: None, Two Together, Senior, Disabled Persons, 16-17 Saver', () => {
  assert.equal(RAILCARDS.length, 8);
  const split = makeSplit({
    through: 40.0,
    legs: [
      { to: 'Beta', price: 24.0, ticket: 'Anytime Day Return (SDR)', restriction: '', routeName: 'Any Permitted' },
      { to: 'Gamma', price: 10.0, ticket: 'Anytime Day Return (SDR)', restriction: '', routeName: 'Any Permitted' },
    ],
    price: 34.0,
  });

  // None: adult prices
  const noneRes = priceSplitWithRailcard(split, makeRes({ railcard: 'None', travelWindow: 'Weekday Peak' }));
  assert.equal(noneRes.total, 34.0);
  assert.equal(noneRes.saving, 6.0);
  assert.equal(noneRes.legs[0].railcardApplied, false);
  assert.equal(noneRes.legs[1].railcardApplied, false);

  // Two Together: not valid on Weekday Peak (full adult prices); 1/3 off with no min fare Off-Peak
  const ttPeak = priceSplitWithRailcard(split, makeRes({ railcard: 'Two Together Railcard', travelWindow: 'Weekday Peak' }));
  assert.equal(ttPeak.total, 34.0);
  assert.equal(ttPeak.legs[0].railcardApplied, false);
  assert.match(ttPeak.legs[0].reason, /before 09:30/);

  const ttOff = priceSplitWithRailcard(split, makeRes({ railcard: 'Two Together Railcard', travelWindow: 'Weekday Off-Peak' }));
  assert.equal(ttOff.legs[0].effectivePrice, 15.95);
  assert.equal(ttOff.legs[1].effectivePrice, 6.65);
  assert.equal(ttOff.total, 22.6);
  assert.equal(ttOff.throughPrice, 26.6);
  assert.equal(ttOff.saving, 4.0);

  // Senior Railcard: 1/3 off on Peak, no min fare
  const seniorPeak = priceSplitWithRailcard(split, makeRes({ railcard: 'Senior Railcard', travelWindow: 'Weekday Peak' }));
  assert.equal(seniorPeak.legs[0].effectivePrice, 15.95);
  assert.equal(seniorPeak.legs[1].effectivePrice, 6.65);
  assert.equal(seniorPeak.total, 22.6);
  assert.equal(seniorPeak.saving, 4.0);

  // Disabled Persons Railcard: 1/3 off all times, no min fare (even Anytime Day Travelcard)
  const tcSplit = makeSplit({
    through: 40.0,
    throughTicket: 'Anytime Day Travelcard (Zones 1-6)',
    legs: [
      { to: 'Beta', price: 24.0, ticket: 'Anytime Day Travelcard (Zones 1-6)', restriction: '', routeName: 'Any Permitted' },
      { to: 'Gamma', price: 10.0, ticket: 'Anytime Day Return (SDR)', restriction: '', routeName: 'Any Permitted' },
    ],
    price: 34.0,
  });
  const dprPeak = priceSplitWithRailcard(tcSplit, makeRes({ railcard: 'Disabled Persons Railcard', travelWindow: 'Weekday Peak' }));
  assert.equal(dprPeak.legs[0].effectivePrice, 15.95);
  assert.equal(dprPeak.legs[1].effectivePrice, 6.65);
  assert.equal(dprPeak.total, 22.6);
  assert.equal(dprPeak.saving, 4.0);

  // 16-17 Saver: 50% off (floorTo5p) all times, no min fare
  const saverPeak = priceSplitWithRailcard(split, makeRes({ railcard: '16-17 Saver', travelWindow: 'Weekday Peak' }));
  assert.equal(saverPeak.legs[0].effectivePrice, 12.0);
  assert.equal(saverPeak.legs[1].effectivePrice, 5.0);
  assert.equal(saverPeak.total, 17.0);
  assert.equal(saverPeak.throughPrice, 20.0);
  assert.equal(saverPeak.saving, 3.0);

  // Weekday Super Off-Peak: Network Railcard enforces £13 min while 16-25 / Two Together have no min fare
  const superNet = priceSplitWithRailcard(split, makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekday Super Off-Peak' }));
  assert.equal(superNet.legs[0].effectivePrice, 15.95);
  assert.equal(superNet.legs[1].effectivePrice, 10.0);
  assert.equal(superNet.legs[1].railcardApplied, false);

  const super1625 = priceSplitWithRailcard(split, makeRes({ railcard: '16-25 Railcard', travelWindow: 'Weekday Super Off-Peak' }));
  assert.equal(super1625.legs[0].effectivePrice, 15.95);
  assert.equal(super1625.legs[1].effectivePrice, 6.65);
  assert.equal(super1625.legs[1].railcardApplied, true);

  // Original split object is not mutated
  assert.equal(split.price, 34.0);
  assert.equal(split.legs[0].price, 24.0);
  assert.equal(split.legs[0].railcardApplied, undefined);
});

test('Suppresses split when Railcard through option or calculator option is as cheap (saving < £0.10)', () => {
  // Through with Railcard cheaper or equal -> null
  const split = makeSplit({
    through: 30.0,
    legs: [
      { to: 'Beta', price: 15.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
      { to: 'Gamma', price: 15.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
    ],
    price: 30.0,
  });
  assert.equal(priceSplitWithRailcard(split, makeRes({ railcard: 'Senior Railcard' })), null);

  // Saving of £0.09 -> null; saving of £0.10 -> returned
  const split09 = makeSplit({
    through: 20.0,
    legs: [
      { to: 'Beta', price: 10.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
      { to: 'Gamma', price: 10.0, ticket: 'Off-Peak Day Return (CDR)', restriction: '', routeName: 'Any Permitted' },
    ],
  });
  // Senior through = £13.30, legs = £6.65 + £6.65 = £13.30 -> null
  assert.equal(priceSplitWithRailcard(split09, makeRes({ railcard: 'Senior Railcard' })), null);

  // Options in res: Direct Rail with Railcard beats the split -> null
  const beatenByDirect = priceSplitWithRailcard(
    makeSplit({ through: 50.0 }),
    makeRes({
      railcard: 'Senior Railcard',
      options: [{ id: 'direct', shortLabel: 'Direct Rail', weekly: 25.0, fare: { singleLegWarning: false } }],
    })
  );
  // Senior legs: £19.95 + £6.65 = £26.60 > £25.00 Direct Rail -> null
  assert.equal(beatenByDirect, null);

  // Options with singleLegWarning or contactless at lowOrder > 1 are ignored, and londonAddon/days scale cleanly
  const withAddon = priceSplitWithRailcard(
    makeSplit({ through: 50.0 }),
    makeRes({
      railcard: 'Senior Railcard',
      londonAddon: 4.0,
      days: 2,
      lowOrder: 2,
      daysLabel: '2 days',
      options: [
        { id: 'direct', shortLabel: 'Direct Rail', weekly: 20.0, fare: { singleLegWarning: true } },
        { id: 'contactless', shortLabel: 'Contactless PAYG', weekly: 20.0 },
      ],
    })
  );
  assert.ok(withAddon);
  // (19.95 + 6.65 + 4.00) * 2 = 61.20 vs through (33.30 + 4.00) * 2 = 74.60
  assert.equal(withAddon.total, 61.2);
  assert.equal(withAddon.vsTotal, 74.6);
  assert.equal(withAddon.saving, 13.4);

  // Threshold check: saving £0.09 vs £0.10
  const nearMiss = priceSplitWithRailcard(
    makeSplit({ through: 50.0 }),
    makeRes({
      railcard: 'Senior Railcard',
      options: [{ id: 'direct', shortLabel: 'Direct Rail', weekly: 26.69 }],
    })
  );
  assert.equal(nearMiss, null);

  const exactMin = priceSplitWithRailcard(
    makeSplit({ through: 50.0 }),
    makeRes({
      railcard: 'Senior Railcard',
      options: [{ id: 'direct', shortLabel: 'Direct Rail', weekly: 26.7 }],
    })
  );
  assert.ok(exactMin);
  assert.equal(exactMin.saving, 0.1);
});

test('buildRailcardSplitHtml escapes all strings, respects strict CSP, avoids em-dashes, and preserves RDG "as is" footer', () => {
  const split = makeSplit({
    through: 50.0,
    throughTicket: '<img src=x onerror=alert(1)>',
    operator: '<script>evil()</script>',
    legs: [
      { to: '<b>Beta</b>', price: 30.0, ticket: 'Off-Peak Day Return', restriction: 'B1"', routeName: 'Any <Permitted>' },
      { to: 'Gamma', price: 10.0, ticket: 'Off-Peak Day Return', restriction: '', routeName: 'Any Permitted' },
    ],
  });
  const res = makeRes({
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Off-Peak',
    fromName: '<Alpha>',
    toName: 'Gamma',
  });
  const found = priceSplitWithRailcard(split, res);
  assert.ok(found);

  const xssHtml = buildRailcardSplitHtml(found, res, 'Tuesday <b>12</b> January 2027');
  assert.ok(!xssHtml.includes('<img') && !xssHtml.includes('<script') && !xssHtml.includes('<b>'));
  assert.ok(xssHtml.includes('&lt;Alpha&gt; to &lt;b&gt;Beta&lt;/b&gt;'));
  assert.ok(xssHtml.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(xssHtml.includes('&lt;script&gt;evil()&lt;/script&gt;'));

  const cleanSplit = makeSplit();
  const cleanRes = makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekday Off-Peak' });
  const cleanFound = priceSplitWithRailcard(cleanSplit, cleanRes);
  const html = buildRailcardSplitHtml(cleanFound, cleanRes, 'Tuesday 12 January 2027');
  assert.doesNotMatch(html, /\sstyle=|\son\w+=|<script|<img|<b>|\u2014|undefined|NaN|\[object/);
  assert.ok(html.includes('£29.95'));
  assert.ok(html.includes('£19.95'));
  assert.ok(html.includes('£10.00'));
  assert.ok(html.includes('Network Railcard'));
  assert.ok(html.includes('Mixed Railcard and adult tickets'));
  assert.ok(html.includes('National Rail'));
  assert.ok(html.includes('Rail Delivery Group'));
  assert.ok(html.includes('provided "as is"'));
  assert.ok(html.includes('Neither endorses Ticket Tapper'));

  // Empty guard
  assert.equal(buildRailcardSplitHtml(null, res, 'Tuesday'), '');

  // Source hygiene check on public/js/railcard-splits.js itself
  const src = fs.readFileSync(new URL('../public/js/railcard-splits.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('\u2014'), 'No em-dash characters allowed in railcard-splits.js');
});

test('Per-ticket Railcard validity from the fares feed: a leg the Railcard is not valid on stays at the adult fare (TICK-P09-08)', () => {
  const res = makeRes({ railcard: 'Network Railcard', travelWindow: 'Weekday Off-Peak', month: 6 });
  const split = makeSplit({
    through: 80.0,
    throughRailcards: ['Network Railcard', '16-25 Railcard'],
    legs: [
      { to: 'Beta', price: 30.0, ticket: 'Off-Peak Day Return (CDR)', restriction: 'B1', routeName: 'Any Permitted', railcards: ['16-25 Railcard'] },
      { to: 'Gamma', price: 20.0, ticket: 'Off-Peak Day Return (CDR)', restriction: 'B1', routeName: 'Any Permitted', railcards: ['Network Railcard'] },
    ],
    price: 50.0,
  });
  const found = priceSplitWithRailcard(split, res);
  assert.ok(found);
  assert.equal(found.legs[0].railcardApplied, false);
  assert.equal(found.legs[0].effectivePrice, 30.0);
  assert.match(found.legs[0].reason, /not valid on this ticket/);
  assert.equal(found.legs[1].railcardApplied, true);
  assert.equal(found.legs[1].effectivePrice, 13.3);
  assert.equal(found.throughPrice, 53.25);
});

test('parseRailcardDiscounts reads RLC adult status codes and DIS percentages', async () => {
  const { parseRailcardDiscounts } = await import('../scripts/miner/fares.mjs');
  const rlc = ['NEW311229992010202620102026ANETWORK RAILCARD    0001200        YZMU048049XXX'];
  const dis = ['D04831122999010334', 'D0483112299905X000'];
  const d = parseRailcardDiscounts(rlc, dis, () => true, ['NEW']);
  assert.equal(d.get('NEW').get('01'), 33.4);
  assert.equal(d.get('NEW').get('05'), null);
});
