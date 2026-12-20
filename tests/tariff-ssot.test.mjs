import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_WALK_MIN,
  FARE_PROVENANCE,
  MAX_WALK_CLAMP_MIN,
  NR_MIXED_TARIFFS,
  RAILCARDS,
  STATION_BY_NAME,
  TFL_DAILY_CAPS_BY_ZONE,
  TFL_DAY_TRAVELCARDS,
  TFL_PAYG_ZONAL_FARES,
  TFL_WEEKLY_CAPS_BY_ZONE,
  TFL_WEEKLY_CAPS_EXCL_ZONE1,
  WALK_TIME_PRESETS,
  buildSafeExternalUrl,
  clampWalkMinutes,
  floorTo5p,
  isOysterDiscountRailcard,
  lookupTflZoneCaps,
  normalizeRailcardId,
  oysterDiscountSingle,
} from '../public/js/data.js';
import {
  findCrossLondonRoutes,
  priceCrossLondonPath,
  priceCrossLondonPathDetailed,
} from '../public/js/pathfinder.js';

test('Canonical floorTo5p and oysterDiscountSingle match ADR-0002, data.js Z1-6, and TfL Railcard caps', () => {
  assert.equal(floorTo5p(20.0 * 0.666), 13.3);
  assert.equal(floorTo5p(18.9 * 0.666), 12.55);
  assert.equal(floorTo5p(24.4 * 0.666), 16.25);
  assert.ok(Number.isNaN(floorTo5p(NaN)));
  assert.ok(Number.isNaN(floorTo5p(Infinity)));
  assert.equal(oysterDiscountSingle(null), null);

  // TfL published Oyster Railcard off-peak daily caps (tfl.gov.uk)
  for (const z of [1, 2, 3, 4, 5, 6]) {
    const cap = TFL_DAILY_CAPS_BY_ZONE[z];
    assert.equal(cap.railcardOffPeak, oysterDiscountSingle(cap.offPeak), `Zone ${z} railcard cap`);
    const stn = STATION_BY_NAME.get(`TfL Zone ${z}`);
    assert.equal(stn.tubeYouthOffPeakSingle, oysterDiscountSingle(stn.tubeOffPeakSingle), `TfL Zone ${z} youth off-peak single`);
  }
  assert.equal(STATION_BY_NAME.get('TfL Zone 4').tubeYouthOffPeakSingle, 2.35);
});

test('NR_MIXED_TARIFFS covers Zones 1-6 plus dual-zone keys with honest unverified off-peak nulls', () => {
  const expectedKeys = ['1', '1/2', '2', '2/3', '3', '3/4', '4', '4/5', '5', '5/6', '6', '6/7'];
  assert.deepEqual(Object.keys(NR_MIXED_TARIFFS).sort(), [...expectedKeys].sort());

  assert.equal(NR_MIXED_TARIFFS['1'].peakSingle, 5.5);
  assert.equal(NR_MIXED_TARIFFS['1'].offPeakSingle, 4.8);
  assert.equal(NR_MIXED_TARIFFS['2'].peakSingle, 5.9);
  assert.equal(NR_MIXED_TARIFFS['2/3'].peakSingle, 5.9);
  assert.equal(NR_MIXED_TARIFFS['3'].peakSingle, 6.6);
  assert.equal(NR_MIXED_TARIFFS['3/4'].offPeakSingle, 5.4);
  assert.equal(NR_MIXED_TARIFFS['4'].peakSingle, 7.3);
  assert.equal(NR_MIXED_TARIFFS['5'].peakSingle, 8.8);
  assert.equal(NR_MIXED_TARIFFS['6'].peakSingle, 10.4);
  assert.equal(NR_MIXED_TARIFFS['6/7'].peakSingle, 10.4);

  for (const k of ['4', '4/5', '5', '5/6', '6', '6/7']) {
    assert.equal(NR_MIXED_TARIFFS[k].offPeakSingle, null, `key ${k} must not fabricate unverified off-peak fare`);
    assert.equal(NR_MIXED_TARIFFS[k].youthOffPeakSingle, null);
    assert.equal(NR_MIXED_TARIFFS[k].offPeakProvenance, FARE_PROVENANCE.CHECK_CONTACTLESS);
  }
  assert.equal(TFL_DAY_TRAVELCARDS[4].anytime, 16.6);
  assert.equal(TFL_DAY_TRAVELCARDS[6].anytime, 23.6);
  assert.equal(TFL_DAY_TRAVELCARDS[6].offPeak, 16.6);
});

test('priceCrossLondonPath matches data.js across Zones 1-6 (via1, notVia1, NR+TfL) with no Z4 clamp or 1-3 fallback', () => {
  for (let z = 1; z <= 6; z++) {
    const via1 = TFL_PAYG_ZONAL_FARES.via1[z];
    const peak = priceCrossLondonPathDetailed({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'peak', railcard: 'None' });
    const off = priceCrossLondonPathDetailed({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'offpeak', railcard: 'None' });
    const rc = priceCrossLondonPathDetailed({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'offpeak', railcard: '16-25 Railcard' });
    const rcShort = priceCrossLondonPathDetailed({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'offpeak', railcard: '16-25' });
    assert.equal(peak.fareGbp, via1.peak);
    assert.equal(peak.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);
    assert.equal(peak.caps.weeklyCap, TFL_WEEKLY_CAPS_BY_ZONE[z]);
    assert.equal(off.fareGbp, via1.offPeak);
    assert.equal(rc.fareGbp, oysterDiscountSingle(via1.offPeak));
    assert.equal(rcShort.fareGbp, rc.fareGbp);
    assert.equal(rcShort.railcard, '16-25 Railcard');
  }

  for (let zLow = 2; zLow <= 6; zLow++) {
    for (let zHigh = zLow; zHigh <= 6; zHigh++) {
      const row = TFL_PAYG_ZONAL_FARES.notVia1[zHigh - zLow + 1];
      const det = priceCrossLondonPathDetailed({ minZone: zLow, maxZone: zHigh, enteredZone1: false, usedNR: false, usedTfL: true, window: 'offpeak', railcard: 'None' });
      assert.equal(det.fareGbp, row.offPeak, `notVia1 Z${zLow}-${zHigh} offPeak`);
      assert.equal(det.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);
      assert.equal(det.caps.weeklyCap, Math.min(TFL_WEEKLY_CAPS_BY_ZONE[zHigh], TFL_WEEKLY_CAPS_EXCL_ZONE1[zHigh]));
      assert.equal(priceCrossLondonPath({ minZone: zLow, maxZone: zHigh, enteredZone1: false, usedNR: false, usedTfL: true, window: 'peak', railcard: 'None' }), row.peak);
    }
  }

  // Zones 5 and 6 must not clamp to Zone 4
  assert.equal(priceCrossLondonPath({ minZone: 1, maxZone: 5, enteredZone1: true, usedNR: false, usedTfL: true, window: 'peak' }), 5.3);
  assert.equal(priceCrossLondonPath({ minZone: 1, maxZone: 6, enteredZone1: true, usedNR: false, usedTfL: true, window: 'peak' }), 5.9);
  assert.equal(priceCrossLondonPath({ minZone: 1, maxZone: 5, enteredZone1: true, usedNR: true, usedTfL: true, window: 'peak' }), 8.8);
  assert.equal(priceCrossLondonPath({ minZone: 1, maxZone: 6, enteredZone1: true, usedNR: true, usedTfL: true, window: 'peak' }), 10.4);

  // Unverified / unmodelled cells return null + check-contactless (never table['1-3'])
  const z5MixedOff = priceCrossLondonPathDetailed({ minZone: 1, maxZone: 5, enteredZone1: true, usedNR: true, usedTfL: true, window: 'offpeak' });
  assert.equal(z5MixedOff.fareGbp, null);
  assert.equal(z5MixedOff.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);

  const nrNotVia1 = priceCrossLondonPathDetailed({ minZone: 2, maxZone: 4, enteredZone1: false, usedNR: true, usedTfL: true, window: 'peak' });
  assert.equal(nrNotVia1.fareGbp, null);
  assert.equal(nrNotVia1.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);

  assert.equal(priceCrossLondonPath({ minZone: 1, maxZone: 7, enteredZone1: true, usedNR: false, usedTfL: true, window: 'peak' }), null);
  assert.equal(priceCrossLondonPath({ minZone: 4, maxZone: 2, enteredZone1: false, usedNR: false, usedTfL: true, window: 'peak' }), null);

  // Railcard normalization aligns with RAILCARDS and drops unknown/non-RAILCARDS values
  const railcardIds = new Set(RAILCARDS.map((r) => r.id));
  assert.ok(railcardIds.has(normalizeRailcardId('16-25')));
  assert.equal(normalizeRailcardId('HM Forces'), 'None');
  assert.equal(normalizeRailcardId('Veterans'), 'None');
  assert.equal(normalizeRailcardId('__proto__'), 'None');
  assert.equal(isOysterDiscountRailcard('HM Forces'), false);
  assert.equal(isOysterDiscountRailcard('Veterans'), false);
  assert.equal(isOysterDiscountRailcard('26-30'), true);
  assert.equal(isOysterDiscountRailcard('Network Railcard'), false);
  assert.equal(lookupTflZoneCaps({ minZone: 2, maxZone: 6, enteredZone1: false }).weeklyCap, 55.9);

  // findCrossLondonRoutes rejects prototype keys and returns provenance + caps
  assert.equal(findCrossLondonRoutes('__proto__', 'EUS').ok, false);
  const put = findCrossLondonRoutes('PUT', 'EUS', { window: 'bogus', railcard: 'HM Forces' });
  assert.equal(put.ok, true);
  assert.equal(put.window, 'offpeak');
  assert.equal(put.railcard, 'None');
  assert.equal(put.fastest.fareGbp, 5.1);
  assert.equal(put.cheapest.fareGbp, 2.2);
  assert.equal(put.cheapest.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);
  assert.equal(put.cheapest.caps.weeklyCap, 33.5);
});

test('walk-time presets, clampWalkMinutes, and buildSafeExternalUrl enforce strict bounds and allowlists', () => {
  assert.deepEqual(WALK_TIME_PRESETS, [0, 5, 10, 15, 20]);
  assert.equal(DEFAULT_MAX_WALK_MIN, 10);
  assert.equal(MAX_WALK_CLAMP_MIN, 30);

  assert.equal(clampWalkMinutes(0), 0);
  assert.equal(clampWalkMinutes('0'), 0);
  assert.equal(clampWalkMinutes(15), 15);
  assert.equal(clampWalkMinutes('20'), 20);
  assert.equal(clampWalkMinutes(45), 30);
  assert.equal(clampWalkMinutes('99'), 30);
  assert.equal(clampWalkMinutes(999), 30);
  assert.equal(clampWalkMinutes(-1), 10);
  assert.equal(clampWalkMinutes(-5, 10), 10);
  assert.equal(clampWalkMinutes('-5', 10), 10);
  assert.equal(clampWalkMinutes(15.7), 10);
  assert.equal(clampWalkMinutes('15.7'), 10);
  assert.equal(clampWalkMinutes(NaN), 10);
  assert.equal(clampWalkMinutes(Infinity), 10);
  assert.equal(clampWalkMinutes(-Infinity), 10);
  assert.equal(clampWalkMinutes('abc'), 10);
  assert.equal(clampWalkMinutes('15px'), 10);
  assert.equal(clampWalkMinutes(''), 10);
  assert.equal(clampWalkMinutes(null, 5), 5);
  assert.equal(clampWalkMinutes(true), 10);
  assert.equal(clampWalkMinutes(undefined, 99), 10);

  assert.equal(
    buildSafeExternalUrl('https://www.brfares.com/!fares?orig=EUS&dest=MKC&expert=on'),
    'https://www.brfares.com/!fares?orig=EUS&dest=MKC&expert=on'
  );
  assert.equal(
    buildSafeExternalUrl('https://www.nationalrail.co.uk/ticket-types/validity/km/'),
    'https://www.nationalrail.co.uk/ticket-types/validity/km/'
  );
  assert.equal(buildSafeExternalUrl('https://WWW.NATIONALRAIL.CO.UK/journey'), 'https://www.nationalrail.co.uk/journey');
  assert.equal(buildSafeExternalUrl('  https://www.brfares.com/  '), 'https://www.brfares.com/');
  assert.equal(buildSafeExternalUrl('javascript:alert(1)'), null);
  assert.equal(buildSafeExternalUrl('http://www.brfares.com/!fares?orig=EUS&dest=MKC'), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com.evil.example/!fares'), null);
  assert.equal(buildSafeExternalUrl('https://sub.www.brfares.com/!fares'), null);
  assert.equal(buildSafeExternalUrl('https://user:pass@www.brfares.com/!fares'), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com:8443/!fares'), null);
  assert.equal(buildSafeExternalUrl('https://evil.example\\@www.brfares.com/!fares'), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/\n!fares'), null);
  assert.equal(buildSafeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/', []), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/', null), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/', 'www.brfares.com'), null);
});
