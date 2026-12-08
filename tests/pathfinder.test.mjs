import test from 'node:test';
import assert from 'node:assert/strict';
import { findCrossLondonRoutes, priceCrossLondonPath, isChangeOfTrain } from '../public/js/pathfinder.js';
import { OSI_META, OSI_RULES, findOsiBetween, findSameNlcOsis } from '../public/js/osi-data.js';

test('Putney (PUT) -> Euston (EUS): Fastest cuts through Zone 1, Cheapest avoids Zone 1 via Overground & saves money', () => {
  const res = findCrossLondonRoutes('PUT', 'EUS', { window: 'offpeak', railcard: 'None' });
  assert.equal(res.ok, true);

  // Fastest route goes via Zone 1 (SWR + Victoria/Northern line)
  assert.equal(res.fastest.avoidsZone1, false);
  assert.ok(res.fastest.totalMins <= 35, `Expected fastest <= 35 min, got ${res.fastest.totalMins}`);

  // Cheapest route avoids Zone 1 via Overground orbital (Mildmay to Camden Road + walk)
  assert.equal(res.cheapest.avoidsZone1, true);
  assert.ok(res.cheapest.fareGbp < res.fastest.fareGbp, `Expected cheapest (${res.cheapest.fareGbp}) < fastest (${res.fastest.fareGbp})`);
  assert.ok(res.tradeoff.costSavingGbp >= 1.5, `Expected saving >= £1.50, got £${res.tradeoff.costSavingGbp}`);
  assert.ok(res.tradeoff.timeDiffMins > 0);
  assert.ok(res.cheapest.pinkCardReaderStations.length > 0, 'Expected Pink Card Reader interchange station(s) on Zone-1-avoiding route');
});

test('Richmond (RMD) -> Stratford (SRA): Mildmay Overground orbital avoids Zone 1 with Pink Card Readers', () => {
  const res = findCrossLondonRoutes('RMD', 'SRA', { window: 'peak', railcard: 'None' });
  assert.equal(res.ok, true);
  assert.equal(res.cheapest.avoidsZone1, true);
  assert.ok(res.cheapest.fareGbp <= 2.90);
  // One Mildmay train end to end: no change of train, so no pink reader tap is needed
  assert.deepEqual(res.cheapest.pinkCardReaderStations, []);
});

test('Pink Card Reader taps are only asked for where you change trains, not at stations the train runs through', () => {
  // Putney -> Hammersmith: District through West Brompton to Earl's Court, no change at West Brompton
  const put = findCrossLondonRoutes('PUT', 'HMD', { window: 'offpeak', railcard: 'None' });
  assert.equal(put.ok, true);
  assert.ok(!put.cheapest.pinkCardReaderStations.includes('West Brompton'));
  assert.ok(!put.fastest.pinkCardReaderStations.includes('West Brompton'));

  // Putney -> Euston (cheapest): change District -> Mildmay at West Brompton only;
  // the Overground then runs through Kensington (Olympia) and Willesden Junction.
  const eus = findCrossLondonRoutes('PUT', 'EUS', { window: 'offpeak', railcard: 'None' });
  assert.deepEqual(eus.cheapest.pinkCardReaderStations, ['West Brompton']);

  assert.equal(isChangeOfTrain({ mode: 'LU', line: 'District line' }, { mode: 'LU', line: 'District / Piccadilly line' }), false);
  assert.equal(isChangeOfTrain({ mode: 'LU', line: 'District line' }, { mode: 'LO', line: 'Mildmay line (Overground)' }), true);
});

test('Wimbledon (WIM) -> Highbury & Islington (HHY): compares Zone 1 vs orbital Overground', () => {
  const res = findCrossLondonRoutes('WIM', 'HHY', { window: 'offpeak', railcard: '16-25' });
  assert.equal(res.ok, true);
  assert.equal(res.cheapest.avoidsZone1, true);
  // 16-25 railcard applies 34% off-peak discount floored to 5p (£2.00 * 2/3 -> £1.30)
  assert.equal(res.cheapest.fareGbp, 1.30);
});

test('priceCrossLondonPath applies exact 5p railcard rounding off-peak only', () => {
  const adultOff = priceCrossLondonPath({ minZone: 2, maxZone: 3, enteredZone1: false, usedNR: false, usedTfL: true, window: 'offpeak', railcard: 'None' });
  const rcOff = priceCrossLondonPath({ minZone: 2, maxZone: 3, enteredZone1: false, usedNR: false, usedTfL: true, window: 'offpeak', railcard: '26-30' });
  const rcPeak = priceCrossLondonPath({ minZone: 2, maxZone: 3, enteredZone1: false, usedNR: false, usedTfL: true, window: 'peak', railcard: '26-30' });
  assert.equal(adultOff, 2.00);
  assert.equal(rcOff, 1.30);
  assert.equal(rcPeak, 2.20);
});

test('Official TfL OSI dataset compiles 152 rules and resolves walk & same-NLC OSIs', () => {
  assert.equal(OSI_META.asOf, '2026-03-01');
  assert.equal(OSI_RULES.length, 152);

  const ham = findOsiBetween('HMC', 'HMD');
  assert.ok(ham);
  assert.equal(ham.mins, 20);
  assert.equal(ham.type, 'Magnetic & PAYG');
  assert.equal(ham.paperAllowed, true);

  const put = findOsiBetween('PUT', 'EPU');
  assert.ok(put);
  assert.equal(put.mins, 30);
  assert.equal(put.type, 'PAYG only');

  const cam = findOsiBetween('CMR', 'CTN');
  assert.ok(cam);
  assert.equal(cam.mins, 20);
  assert.equal(cam.type, 'PAYG only');

  const wgc = findSameNlcOsis('WGC');
  assert.equal(wgc.length, 1);
  assert.equal(wgc[0].minsAB, 15);
  assert.equal(wgc[0].contactlessOnly, true);
});

test('Goldhawk Road (GHR) -> Earl\'s Court (ECT) via Hammersmith OSI merges into 1 Zone 2 fare saving vs 2 journeys', () => {
  const off = findCrossLondonRoutes('GHR', 'ECT', { window: 'offpeak', railcard: 'None' });
  assert.equal(off.ok, true);
  assert.equal(off.cheapest.fareGbp, 2.00);
  assert.equal(off.cheapest.osiSavingGbp, 2.00);
  assert.equal(off.cheapest.osiInterchanges.length, 1);
  assert.equal(off.cheapest.osiInterchanges[0].kind, 'walk-osi');
  assert.equal(off.cheapest.osiInterchanges[0].maxMins, 20);
  assert.equal(off.cheapest.osiInterchanges[0].paperAllowed, true);

  const peak = findCrossLondonRoutes('GHR', 'ECT', { window: 'peak', railcard: 'None' });
  assert.equal(peak.ok, true);
  assert.equal(peak.cheapest.fareGbp, 2.10);
  assert.equal(peak.cheapest.osiSavingGbp, 2.10);
});

test('cross-London quick picks: recent first, then saved London routes, deduped and capped', async () => {
  const { buildQuickPicks, pushRecentSearch } = await import('../public/js/view-cross-london.js');
  assert.deepEqual(buildQuickPicks({ recent: [], saved: [] }), []);

  const picks = buildQuickPicks({
    recent: [{ from: 'PUT', to: 'EUS' }, { from: 'put', to: 'eus' }, { from: 'XXX', to: 'EUS' }, { from: 'EUS', to: 'EUS' }],
    saved: [
      { input: { from: 'RMD', to: 'SRA' } },
      { input: { from: 'PUT', to: 'EUS' } }, // duplicate of a recent search
      { input: { from: 'MAN', to: 'EUS' } }, // not on the London graph
    ],
  });
  assert.deepEqual(picks.map((p) => `${p.from}>${p.to}`), ['PUT>EUS', 'RMD>SRA']);
  assert.match(picks[0].label, /Putney.*Euston/);

  const many = ['PUT', 'RMD', 'WIM', 'GHR', 'ECT'].map((f) => ({ from: f, to: 'EUS' }));
  assert.equal(buildQuickPicks({ recent: many }).length, 4);

  const next = pushRecentSearch([{ from: 'A', to: 'B' }, { from: 'C', to: 'D' }], 'C', 'D');
  assert.deepEqual(next, [{ from: 'C', to: 'D' }, { from: 'A', to: 'B' }]);
});
