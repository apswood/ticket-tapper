import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { findCrossLondonRoutes, priceCrossLondonPath, isChangeOfTrain } from '../public/js/pathfinder.js';
import { OSI_META, OSI_RULES, findOsiBetween, findSameNlcOsis, getOsiWindowMins } from '../public/js/osi-data.js';
import { DEFAULT_MAX_WALK_MIN, FARE_PROVENANCE, clampWalkMinutes } from '../public/js/data.js';
import { routeStripHtml } from '../public/js/line-colours.js';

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
  assert.equal(res.cheapest.fareGbp, 3.20);
  assert.equal(res.cheapest.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);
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
  // 16-25 railcard applies 33.4% off-peak discount floored to 5p (MD3464 Z2-3 notVia1 £2.30 * 0.666 -> £1.50)
  assert.equal(res.cheapest.fareGbp, 1.50);
  assert.equal(res.fastest.totalMins, 34);
});

test('priceCrossLondonPath applies exact 5p railcard rounding off-peak only', () => {
  const adultOff = priceCrossLondonPath({ minZone: 2, maxZone: 3, enteredZone1: false, usedNR: false, usedTfL: true, window: 'offpeak', railcard: 'None' });
  const rcOff = priceCrossLondonPath({ minZone: 2, maxZone: 3, enteredZone1: false, usedNR: false, usedTfL: true, window: 'offpeak', railcard: '26-30' });
  const rcPeak = priceCrossLondonPath({ minZone: 2, maxZone: 3, enteredZone1: false, usedNR: false, usedTfL: true, window: 'peak', railcard: '26-30' });
  assert.equal(adultOff, 2.30);
  assert.equal(rcOff, 1.50);
  assert.equal(rcPeak, 2.50);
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
  assert.equal(off.cheapest.fareGbp, 2.20);
  assert.equal(off.cheapest.osiSavingGbp, 2.20);
  assert.equal(off.cheapest.transferType, 'free-out-of-station');
  assert.equal(off.cheapest.osiInterchanges.length, 1);
  assert.equal(off.cheapest.osiInterchanges[0].kind, 'walk-osi');
  assert.equal(off.cheapest.osiInterchanges[0].maxMins, 20);
  assert.equal(off.cheapest.osiInterchanges[0].paperAllowed, true);
  assert.equal(off.sameRoute, true);

  const peak = findCrossLondonRoutes('GHR', 'ECT', { window: 'peak', railcard: 'None' });
  assert.equal(peak.ok, true);
  assert.equal(peak.cheapest.fareGbp, 2.30);
  assert.equal(peak.cheapest.osiSavingGbp, 2.30);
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

test('isChangeOfTrain eliminates bogus +4 min penalties in both Dijkstra weights and summaries', () => {
  const putHmd = findCrossLondonRoutes('PUT', 'HMD', { window: 'offpeak', railcard: 'None' });
  assert.equal(putHmd.ok, true);
  // PUT->EPU (5m walk) + EPU->WBP (7m District) + WBP->ECT (2m District) + ECT->HMD (5m District/Piccadilly) = 19m (not 23m)
  assert.equal(putHmd.fastest.totalMins, 19);
  assert.equal(putHmd.cheapest.totalMins, 19);
  assert.equal(isChangeOfTrain({ mode: 'LU', line: 'Circle / Hammersmith & City line' }, { mode: 'LU', line: 'District / Circle line' }), false);
  assert.equal(isChangeOfTrain({ mode: 'NR', line: 'Thameslink' }, { mode: 'NR', line: 'Southeastern' }), true);
  assert.equal(isChangeOfTrain({ mode: 'LU', line: 'District line' }, { mode: 'EL', line: 'Elizabeth line' }), true);
});

test('ticketMedia filters PAYG-only and contactless-only OSIs and honours getOsiWindowMins/magMins', () => {
  // SRA -> BHO uses FOG -> WNP (PAYG only mid-journey OSI)
  const cl = findCrossLondonRoutes('SRA', 'BHO', { ticketMedia: 'contactless', maxWalkMin: 10 });
  const oy = findCrossLondonRoutes('SRA', 'BHO', { ticketMedia: 'oyster', maxWalkMin: 10 });
  const pp = findCrossLondonRoutes('SRA', 'BHO', { ticketMedia: 'paper', maxWalkMin: 10 });
  assert.equal(cl.cheapest.nonOsiSplit, false);
  assert.equal(oy.cheapest.nonOsiSplit, false);
  assert.equal(pp.cheapest.nonOsiSplit, true);
  assert.equal(cl.cheapest.transferType, 'free-out-of-station');
  assert.equal(cl.cheapest.osiInterchanges.filter((o) => o.kind === 'walk-osi').length, 1);
  assert.equal(pp.cheapest.osiInterchanges.filter((o) => o.kind === 'walk-osi').length, 0);
  assert.ok(pp.cheapest.fareGbp > cl.cheapest.fareGbp);

  // BMS -> HRW: VIC is PAYG only, EUS is Magnetic & PAYG
  const bmsCl = findCrossLondonRoutes('BMS', 'HRW', { ticketMedia: 'contactless' });
  const bmsPp = findCrossLondonRoutes('BMS', 'HRW', { ticketMedia: 'paper' });
  assert.ok(bmsCl.fastest.osiInterchanges.some((o) => o.from === 'VIC'));
  assert.ok(!bmsPp.fastest.osiInterchanges.some((o) => o.from === 'VIC'));
  assert.ok(bmsPp.fastest.osiInterchanges.some((o) => o.from === 'EUS' && o.paperAllowed));

  // HXX -> LST fastest changes NR -> EL at PAD; Oyster must never be offered 'Magnetic & Contactless'
  const hxxOy = findCrossLondonRoutes('HXX', 'LST', { ticketMedia: 'oyster' });
  assert.ok(
    hxxOy.fastest.osiInterchanges.every((o) => !o.contactlessOnly && !(/contactless/i.test(o.type) && !/payg/i.test(o.type))),
    'Oyster route must not recommend contactless-only or Magnetic & Contactless OSIs'
  );

  // Paper-allowed walk-OSI (HMC <-> HMD) remains valid across all 3 media
  for (const media of ['contactless', 'oyster', 'paper']) {
    const ghr = findCrossLondonRoutes('GHR', 'ECT', { ticketMedia: media });
    assert.equal(ghr.cheapest.osiInterchanges.length, 1);
    assert.equal(ghr.cheapest.osiInterchanges[0].paperAllowed, true);
    assert.equal(ghr.cheapest.osiInterchanges[0].savedVsSplitGbp, 2.20);
  }

  // Same-NLC Bank rule exposes longer magMins window via getOsiWindowMins
  const [bnkSameNlc] = findSameNlcOsis('BNK');
  assert.equal(getOsiWindowMins(bnkSameNlc, { paper: false }), 15);
  assert.equal(getOsiWindowMins(bnkSameNlc, { paper: true }), 25);
});

test('maxWalkMin (0 vs 10 vs 15 vs 20) excludes optional walks, preserves internal complexes, and never double-counts walk-start/end', () => {
  const w0 = findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: 0 });
  const w10 = findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: 10 });
  const w15 = findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: 15 });
  const w20 = findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: 20 });

  assert.equal(w0.maxWalkMin, 0);
  assert.equal(w0.sameRoute, true);
  assert.equal(w0.cheapest.walkMins, 0);
  assert.equal(w0.cheapest.fareGbp, 5.10);

  assert.equal(w10.maxWalkMin, 10);
  assert.equal(w10.sameRoute, false);
  assert.equal(w10.cheapest.walkMins, 5); // PUT -> EPU allowed; CMR -> EUS (14m) excluded
  assert.equal(w10.cheapest.fareGbp, 3.10);
  assert.equal(w10.cheapest.transferType, 'walk-transfer');
  assert.equal(w10.cheapest.osiSavingGbp, 0);
  assert.equal(w10.cheapest.osiInterchanges.filter((o) => o.kind === 'walk-osi').length, 0);

  assert.equal(w15.maxWalkMin, 15);
  assert.equal(w15.cheapest.avoidsZone1, true);
  assert.equal(w15.cheapest.walkMins, 19); // 5m walk-start + 14m walk-end
  assert.equal(w15.cheapest.fareGbp, 2.20);
  assert.equal(w15.cheapest.osiSavingGbp, 0); // walk-start/end never double-counted as OSI savings
  assert.equal(w15.cheapest.osiInterchanges.filter((o) => o.kind === 'walk-osi').length, 0);
  assert.equal(w20.cheapest.fareGbp, 2.20);

  // Hammersmith street walk excluded when maxWalkMin === 0
  const ghr0 = findCrossLondonRoutes('GHR', 'ECT', { maxWalkMin: 0 });
  assert.equal(ghr0.cheapest.walkMins, 0);
  assert.equal(ghr0.cheapest.osiInterchanges.length, 0);

  // Internal complex interchange (STP <-> KGX) stays available when maxWalkMin === 0
  const wim0 = findCrossLondonRoutes('WIM', 'HHY', { maxWalkMin: 0 });
  assert.equal(wim0.fastest.totalMins, 34);
  assert.equal(wim0.fastest.transferType, 'same-station');

  // Delegates strictly to canonical clampWalkMinutes from data.js
  assert.equal(findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: 999 }).maxWalkMin, 30);
  assert.equal(findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: 'abc' }).maxWalkMin, DEFAULT_MAX_WALK_MIN);
  assert.equal(findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: NaN }).maxWalkMin, DEFAULT_MAX_WALK_MIN);
  assert.equal(findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: -5 }).maxWalkMin, clampWalkMinutes(-5, DEFAULT_MAX_WALK_MIN));
  assert.equal(findCrossLondonRoutes('PUT', 'EUS', { maxWalkMin: 15.7 }).maxWalkMin, clampWalkMinutes(15.7, DEFAULT_MAX_WALK_MIN));
});

test('Z1-6 routing, sameRoute dedup, routeStripHtml compatibility, jargon-free summaries, and optional stepFree flag', () => {
  const sraCnw = findCrossLondonRoutes('SRA', 'CNW', { window: 'offpeak' });
  assert.equal(sraCnw.ok, true);
  assert.equal(sraCnw.sameRoute, true);
  assert.equal(sraCnw.options.length, 1);
  assert.equal(sraCnw.alternatives.length, 0);
  assert.equal(sraCnw.cheapestWithWalk, null);
  assert.equal(sraCnw.cheapest.transferType, 'same-station');

  // Z5-6 routes never clamp to Zone 4 and report honest provenance
  const hxxLst = findCrossLondonRoutes('HXX', 'LST', { window: 'offpeak' });
  assert.equal(hxxLst.fastest.fareGbp, null);
  assert.equal(hxxLst.fastest.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);
  assert.equal(hxxLst.cheapest.fareGbp, 4.00);
  assert.equal(hxxLst.cheapest.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);
  assert.equal(hxxLst.cheapest.dailyCapGbp, 16.30);
  assert.equal(hxxLst.cheapest.weeklyCapGbp, 81.60);

  const orpUxb = findCrossLondonRoutes('ORP', 'UXB', { window: 'peak' });
  assert.equal(orpUxb.cheapest.fareGbp, 10.40);
  assert.equal(orpUxb.cheapest.weeklyCapGbp, 81.60);

  const ecrBnk = findCrossLondonRoutes('ECR', 'BNK', { window: 'offpeak' });
  assert.equal(ecrBnk.fastest.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);
  assert.equal(ecrBnk.cheapest.fareGbp, 3.80);

  const bmsHrw = findCrossLondonRoutes('BMS', 'HRW', { window: 'offpeak' });
  assert.equal(bmsHrw.ok, true);

  for (const res of [sraCnw, hxxLst, orpUxb, ecrBnk, bmsHrw, findCrossLondonRoutes('PUT', 'EUS')]) {
    assert.ok(!/\b(NLC|OSI|CRS)\b|<|>|\bnull\b|\bNaN\b/.test(res.tradeoff.summary), `Unexpected summary: ${res.tradeoff.summary}`);
    const sigs = res.options.map((o) => o.signature);
    assert.equal(new Set(sigs).size, sigs.length, 'options must be deduplicated by signature');
    const strip = routeStripHtml(res.cheapest.legs);
    assert.ok(strip.includes('route-strip'));
    assert.ok(!strip.includes('undefined'));
    assert.ok(!strip.includes(' to : '));
  }

  // Optional stepFree metadata flags 'none' / 'unknown' without crashing
  const sfFull = findCrossLondonRoutes('SRA', 'CNW', { stepFreeByNode: { SRA: 'full', CNW: 'full' } });
  assert.equal(sfFull.fastest.stepFree, true);
  assert.deepEqual(sfFull.fastest.nonStepFreeStations, []);

  const sfUnknown = findCrossLondonRoutes('SRA', 'CNW', { stepFreeByNode: { SRA: 'full', CNW: 'unknown' } });
  assert.equal(sfUnknown.fastest.stepFree, false);
  assert.deepEqual(sfUnknown.fastest.nonStepFreeStations, ['Canary Wharf']);
});

test('min-heap benchmark (< 50 ms worst case), iteration cap, and prototype-pollution safety', () => {
  // Warm up lazy graph/OSI indices once
  findCrossLondonRoutes('ORP', 'UXB');

  const pairs = [
    ['ORP', 'UXB'],
    ['FEL', 'UPM'],
    ['HXX', 'ABW'],
    ['IFD', 'TWI'],
    ['EPP', 'WHP'],
    ['EDG', 'ORP'],
    ['BMS', 'HRW'],
    ['PUT', 'EUS'],
  ];
  let worstMs = 0;
  for (const [f, t] of pairs) {
    const t0 = performance.now();
    const res = findCrossLondonRoutes(f, t, { window: 'offpeak', railcard: 'None' });
    const dt = performance.now() - t0;
    assert.equal(res.ok, true);
    if (dt > worstMs) worstMs = dt;
  }
  assert.ok(worstMs < 50, `Expected worst-case Z1-6 query < 50 ms, got ${worstMs.toFixed(2)} ms`);

  // Explicit iteration cap fails closed
  const capped = findCrossLondonRoutes('ORP', 'UXB', { maxIterations: 5 });
  assert.equal(capped.ok, false);
  assert.equal(capped.code, 'ITERATION_LIMIT_EXCEEDED');

  // Prototype-pollution & untrusted input safety
  for (const bad of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '', null, '<img src=x>']) {
    const res = findCrossLondonRoutes(bad, 'EUS');
    assert.equal(res.ok, false);
    assert.ok(!String(res.error).includes('<img'));
    assert.ok(!String(res.error).includes('__proto__'));
  }
  const protoStepFree = Object.create(null);
  protoStepFree.constructor = 'none';
  assert.equal(findCrossLondonRoutes('SRA', 'CNW', { stepFreeByNode: protoStepFree }).fastest.stepFree, undefined);
});
