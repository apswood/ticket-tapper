import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FARES_META,
  STATIONS,
  FARES_DB,
  OPEN_RETURN_FARES,
  JOURNEY_TYPES,
  RAILCARDS,
  LONDON_ZONES_OPTIONS,
  SEASON_FARES,
  NR_MIXED_TARIFFS,
  HUB_PAYG_FARES,
  ROUTE_META,
  MKC_BASELINES,
  MKC_COMPARISONS,
  buildMkcBaselines,
  buildMkcComparisons,
} from '../public/js/data.js';
import {
  floorTo5p,
  round2,
  calcEffectiveFare,
  calcLondonAddon,
  calcZonePayg,
  evaluateJourney,
  evaluateWithNearbyAsync,
  calcWeeklyCurve,
  resolveSeasonData,
  cheapestTflZonePair,
  tflZonalFare,
} from '../public/js/engine.js';
import { renderSeasonCallout } from '../public/js/season-callout.js';
import { composeCrossCorridorJourney } from '../public/js/cross-corridor.js';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  getTflStations,
  getTflFeedDate,
  getAllTflLines,
  searchTflStations,
  searchUnifiedStations,
  resolveStation,
  normalizeStationId,
  mapTflStationToCalculator,
  mapZoneToCalcZone,
  matchesZoneGroup,
  getZoneTariff,
  getZoneChartCounts,
  tflZoneCandidates,
  getTflStationByName,
  tflPickZoneLabel,
} from '../public/js/tfl-lookup.js';

test('Lazy TfL lookup: safe before ensureTflZonesLoaded() and loads 663 stations once on demand', async () => {
  assert.equal(isTflZonesLoaded(), false);
  assert.deepEqual(getTflStations(), []);
  assert.equal(getTflFeedDate(), '');
  assert.deepEqual(getAllTflLines(), []);
  assert.deepEqual(searchTflStations({ query: 'East Putney' }), []);

  // Core STATIONS search still works before TfL dataset is loaded
  const preHml = searchUnifiedStations('HML');
  assert.equal(preHml[0].calcStation, 'Hemel Hempstead');

  const first = await ensureTflZonesLoaded();
  assert.equal(isTflZonesLoaded(), true);
  assert.equal(first.stations.length, 663);
  assert.equal(first.feedDate, '2026-10-20');
  assert.equal(getTflStations().length, 663);
  assert.equal(getTflFeedDate(), '2026-10-20');
  assert.ok(getAllTflLines().length > 10);

  // Idempotent cached promise/result on subsequent calls
  const second = await ensureTflZonesLoaded();
  assert.equal(second.stations, first.stations);
  assert.equal(second.feedDate, first.feedDate);
});

test('Dataset integrity: FARES_META, exact counts, and valid station references', () => {
  assert.equal(STATIONS.length, 135);
  assert.equal(FARES_DB.length, 2195);
  assert.equal(FARES_META.lastVerified, 'Dec 2026');
  assert.equal(FARES_META.tariffPeriod, '2026');
  assert.equal(FARES_META.fareCount, FARES_DB.length);
  assert.equal(FARES_META.stationCount, STATIONS.length);
  assert.equal(Object.keys(NR_MIXED_TARIFFS).length, 12);
  assert.equal(HUB_PAYG_FARES.length, 9);
  assert.equal(MKC_BASELINES.length, 5);
  assert.equal(MKC_COMPARISONS.length, 10);

  const stationNames = new Set(STATIONS.map((s) => s.name));
  for (const fare of FARES_DB) {
    assert.ok(stationNames.has(fare.origin), `Unknown fare origin: ${fare.origin}`);
    assert.ok(stationNames.has(fare.destination), `Unknown fare destination: ${fare.destination}`);
    assert.ok(fare.lowOrder <= fare.highOrder, `Invalid order on fare #${fare.id}`);
    assert.ok(Number.isFinite(fare.baseAdultFare) && fare.baseAdultFare > 0, `Invalid price on fare #${fare.id}`);
    assert.ok(['WCML', 'ECML', 'MML', 'BML', 'TL', 'XR', 'SWML', 'PDL', 'WRL', 'WNR', 'SHP', 'HMC', 'CSS', 'HOU', 'DKG', 'COB', 'CHY', 'AON', 'GWML', 'GEML', 'SEML', 'HS1'].includes(fare.route), `Unexpected route on fare #${fare.id}`);
  }
  // Appended MML/BML/TL rows start at id 87 so VERIFIED_SINGLE_FARES and MKC ids are unchanged
  assert.ok(FARES_DB.slice(0, 86).every((f) => f.route === 'WCML' || f.route === 'ECML'));
  assert.equal(FARES_DB[86].route, 'MML');
  for (const r of ['WCML', 'ECML', 'MML', 'BML', 'TL', 'SWML', 'PDL', 'WRL', 'WNR', 'SHP', 'HMC', 'CSS', 'HOU', 'DKG', 'COB', 'CHY', 'AON', 'GWML', 'GEML', 'SEML', 'HS1']) assert.ok(ROUTE_META[r], `Missing ROUTE_META.${r}`);
  // South Western rows are appended after the TL rows so earlier ids are unchanged
  assert.equal(FARES_DB[258].route, 'SWML');
});

test('Automated FARES_DB completeness: every non-terminus SWML/PDL/WRL/WNR/SHP/HMC/CSS/HOU/DKG/COB/CHY/AON station has Anytime and off-peak fares and the right caps', () => {
  const nonTermini = STATIONS.filter((s) => ['SWML', 'PDL', 'WRL', 'WNR', 'SHP', 'HMC', 'CSS', 'HOU', 'DKG', 'COB', 'CHY', 'AON'].includes(s.route) && s.order >= 2);
  assert.equal(nonTermini.length, 53);
  for (const stn of nonTermini) {
    const direct = FARES_DB.filter(
      (f) => f.route === stn.route && f.lowOrder === 1 && f.highOrder === stn.order && !f.includesTravelcard
    );
    assert.ok(direct.some((f) => f.travelWindow === 'Anytime' && f.operator !== 'PAYG'), `Missing Anytime fare for ${stn.name}`);
    assert.ok(direct.some((f) => f.travelWindow === 'Off-Peak'), `Missing off-peak fare for ${stn.name}`);
    assert.ok(direct.every((f) => f.destination === 'London Waterloo'), `Non-Waterloo fare for ${stn.name}`);
    if (stn.contactlessValid) assert.ok(stn.paygWeeklyCap > 0, `Missing PAYG cap for ${stn.name}`);
    else assert.equal(stn.paygWeeklyCap, null);
  }
});

test('Automated FARES_DB completeness: every non-terminus MML/BML station has Anytime and off-peak fares', () => {
  const nonTermini = STATIONS.filter((s) => (s.route === 'MML' || s.route === 'BML') && s.order >= 2);
  assert.equal(nonTermini.length, 18);
  for (const stn of nonTermini) {
    const direct = FARES_DB.filter(
      (f) => f.route === stn.route && f.lowOrder === 1 && f.highOrder === stn.order && !f.includesTravelcard
    );
    assert.ok(direct.some((f) => f.travelWindow === 'Anytime' && f.operator !== 'PAYG'), `Missing Anytime fare for ${stn.name}`);
    assert.ok(
      direct.some((f) => f.travelWindow === 'Off-Peak' || f.travelWindow === 'Super Off-Peak'),
      `Missing off-peak fare (paper or PAYG) for ${stn.name}`
    );
    // Every contactless station carries caps; every non-contactless station carries none
    if (stn.contactlessValid) assert.ok(stn.paygWeeklyCap > 0, `Missing PAYG cap for ${stn.name}`);
    else assert.equal(stn.paygWeeklyCap, null);
  }
});

test('Automated FARES_DB completeness: every non-terminus WCML/ECML station has Anytime and Off-Peak direct fares', () => {
  const nonTermini = STATIONS.filter((s) => (s.route === 'WCML' || s.route === 'ECML') && s.order >= 2);
  assert.ok(nonTermini.length >= 20);

  for (const stn of nonTermini) {
    const directFares = FARES_DB.filter(
      (f) =>
        f.route === stn.route &&
        f.lowOrder === 1 &&
        f.highOrder === stn.order &&
        !f.includesTravelcard &&
        f.operator !== 'PAYG'
    );
    const hasAnytime = directFares.some((f) => f.travelWindow === 'Anytime');
    const hasOffPeak = directFares.some(
      (f) => f.travelWindow === 'Off-Peak' || f.travelWindow === 'Super Off-Peak'
    );
    assert.ok(hasAnytime, `Missing Anytime direct fare for ${stn.name}`);
    assert.ok(hasOffPeak, `Missing Off-Peak/Super Off-Peak direct fare for ${stn.name}`);
  }
});

test('floorTo5p matches Google Sheets FLOOR(x, 0.05) to the penny', () => {
  assert.equal(floorTo5p(20.0 * 0.666), 13.3);
  assert.equal(floorTo5p(18.9 * 0.666), 12.55);
  assert.equal(floorTo5p(24.4 * 0.666), 16.25);
  assert.equal(floorTo5p(25.5 * 0.666), 16.95);
  assert.equal(floorTo5p(15.2 * 0.666), 10.1);
  assert.equal(floorTo5p(16.7 * 0.666), 11.1);
  assert.equal(floorTo5p(14.8 * 0.666), 9.85);
});

test('Mobile sheet live snapshot: TfL Zone 2/3 -> Hemel Hempstead, Network RC, Weekday Peak, 2 days', () => {
  const res = evaluateJourney({
    from: 'TfL Zone 2/3',
    to: 'Hemel Hempstead',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '2 days',
    journeyType: 'Return (Same Day)',
  });

  assert.equal(res.route, 'WCML');
  assert.equal(res.zonePayg, 7.2);
  assert.equal(res.londonAddon, 0);

  // 1. Direct Rail: £35.00/d (verified U12 Zones 1-2 Tube/DLR SDR), £70.00/wk
  assert.equal(res.options[0].daily, 35.0);
  assert.equal(res.options[0].weekly, 70.0);
  // 2. Split: PAYG + Rail: £7.20 + £28.00 = £35.20/d, £70.40/wk
  assert.equal(res.options[1].daily, 35.2);
  assert.equal(res.options[1].weekly, 70.4);
  // 3. Day Travelcard: unavailable for Peak HML
  assert.equal(res.options[2].daily, null);
  // 4. Contactless: £35.00/d, £70.00/wk
  assert.equal(res.options[3].daily, 35.0);
  assert.equal(res.options[3].weekly, 70.0);

  assert.equal(res.winner.id, 'contactless');
  assert.equal(res.savingsVsDirect, 0);
});

test('TfL Zone 1, TfL Zone 2, and TfL Zone 3 Tube PAYG split and caps calculate accurately', () => {
  // TfL Zone 1 -> Hemel Hempstead, Weekday Peak, 1 day, Return: Zone 1 Tube PAYG = 2 * £3.10 = £6.20 + £28.00 = £34.20
  const z1 = evaluateJourney({
    from: 'TfL Zone 1',
    to: 'Hemel Hempstead',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z1.zonePayg, 6.2);
  assert.equal(z1.options[1].daily, 34.2);

  // TfL Zone 2 -> Hemel Hempstead shares Zones 1-2 tariff (£3.60 peak single -> £7.20 return)
  const z2 = evaluateJourney({
    from: 'TfL Zone 2',
    to: 'Hemel Hempstead',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '2 days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z2.zonePayg, 7.2);
  assert.equal(z2.options[0].daily, 35.0);
  assert.equal(z2.options[3].daily, 35.0);

  // TfL Zone 3 -> Hemel Hempstead, Weekday Peak, 1 day, Return: Zone 3 Tube PAYG = 2 * £3.90 = £7.80 + £28.00 = £35.80
  const z3 = evaluateJourney({
    from: 'TfL Zone 3',
    to: 'Hemel Hempstead',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z3.zonePayg, 7.8);
  assert.equal(z3.options[1].daily, 35.8);
  assert.equal(z3.options[3].daily, 36.0);
  assert.equal(z3.winner.id, 'split');

  // Pure Tube: TfL Zone 3 -> London Euston, Weekday Off-Peak, 1 day, Return: 2 * £3.30 = £6.60, weekly cap £52.50
  const z3Tube = evaluateJourney({
    from: 'TfL Zone 3',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z3Tube.options[3].daily, 6.6);
  assert.equal(z3Tube.options[3].weeklyCap, 52.5);
  assert.equal(z3Tube.winner.id, 'contactless');
});

test('TfL Zones 4, 5, and 6 Tube PAYG split, daily/weekly caps, and youth off-peak caps', () => {
  // TfL Zone 4 -> London Euston (Peak return: 2 * £4.80 = £9.60 per MD3464 Table A1, weekly cap £64.20)
  const z4Peak = evaluateJourney({
    from: 'TfL Zone 4',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z4Peak.zonePayg, 9.6);
  assert.equal(z4Peak.options[3].daily, 9.6);
  assert.equal(z4Peak.options[3].dailyCap, 12.8);
  assert.equal(z4Peak.options[3].weeklyCap, 64.2);

  // TfL Zone 5 -> Hemel Hempstead (Weekday Off-Peak, 16-25 Railcard): Z5 youth single £2.50 -> £5.00 return + £13.30 HML OPR = £18.30
  const z5Split = evaluateJourney({
    from: 'TfL Zone 5',
    to: 'Hemel Hempstead',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z5Split.zonePayg, 5.0);
  assert.equal(z5Split.options[1].daily, 18.3);

  // TfL Zone 6 -> London King's Cross (Heavy Off-Peak, 16-25 Railcard): youth off-peak daily cap £10.85, weekly cap £81.60
  const z6Youth = evaluateJourney({
    from: 'TfL Zone 6',
    to: "London King's Cross",
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z6Youth.options[3].dailyCap, 10.85);
  assert.equal(z6Youth.options[3].daily, 10.85);
  assert.equal(z6Youth.options[3].weeklyCap, 81.6);
});

test('Zones 4, 5, and 6 TfL station mapping and Trams fare zone matching', async () => {
  await ensureTflZonesLoaded();

  assert.equal(mapZoneToCalcZone('4'), 'TfL Zone 4');
  assert.equal(mapZoneToCalcZone('5'), 'TfL Zone 5');
  assert.equal(mapZoneToCalcZone('6'), 'TfL Zone 6');
  assert.equal(mapZoneToCalcZone('3/Trams fare zone'), 'TfL Zone 3');
  assert.equal(mapZoneToCalcZone('4/Trams fare zone'), 'TfL Zone 4');
  assert.equal(mapZoneToCalcZone('5/Trams fare zone'), 'TfL Zone 5');
  assert.equal(mapZoneToCalcZone('6/7'), 'TfL Zone 6');
  assert.equal(mapZoneToCalcZone('7'), null);

  assert.equal(matchesZoneGroup('3/Trams fare zone', '3'), true);
  assert.equal(matchesZoneGroup('4/Trams fare zone', '4-6'), true);
  assert.equal(matchesZoneGroup('5/Trams fare zone', '4-6'), true);
  assert.equal(matchesZoneGroup('6/7', '4-6'), true);
  assert.equal(matchesZoneGroup('6/7', '7+'), true);

  const richmond = searchTflStations({ query: 'Richmond' }).find((s) => s.name === 'Richmond');
  assert.ok(richmond);
  assert.equal(mapTflStationToCalculator(richmond)?.calcStation, 'TfL Zone 4');

  const uxbridge = searchTflStations({ query: 'Uxbridge' }).find((s) => s.name === 'Uxbridge');
  assert.ok(uxbridge);
  assert.equal(mapTflStationToCalculator(uxbridge)?.calcStation, 'TfL Zone 6');
});

test('MKC-EUS Start/Finish Short: Hemel -> Euston Super Off-Peak across all railcards', () => {
  // No Railcard: Direct £20.00 vs MKC OPR £19.70 -> saves £0.30
  const noRc = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(noRc.options[0].daily, 20.0);
  assert.equal(noRc.options[1].daily, 19.7);
  assert.equal(noRc.winner.id, 'split');
  assert.equal(noRc.savingsVsDirect, 0.3);

  // Network RC Weekday Super Off-Peak: Direct £13.30 vs MKC OPR £13.10 -> saves £0.20
  const netWk = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(netWk.options[0].daily, 13.3);
  assert.equal(netWk.options[1].daily, 13.1);
  assert.equal(netWk.winner.id, 'split');
  assert.equal(netWk.savingsVsDirect, 0.2);

  // Network RC Weekend: Direct £13.30 vs MKC OPR £13.10 (no min fare on weekends) -> saves £0.20
  const netWe = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Network Railcard',
    travelWindow: 'Weekend',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(netWe.options[0].daily, 13.3);
  assert.equal(netWe.options[1].daily, 13.1);
  assert.equal(netWe.winner.id, 'split');
  assert.equal(netWe.savingsVsDirect, 0.2);

  // 16-25 RC Weekday Super Off-Peak: Direct £13.30 vs MKC OPR £13.10 -> saves £0.20
  const y1625 = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(y1625.options[0].daily, 13.3);
  assert.equal(y1625.options[1].daily, 13.1);
  assert.equal(y1625.winner.id, 'split');
  assert.equal(y1625.savingsVsDirect, 0.2);
});

test('Contactless Mon-Sun Weekly Cap wins on 5-day peak commute with Heavy Z1-6', () => {
  const res = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  // Direct = £28.00 + £8.90 = £36.90/d -> £184.50/wk
  assert.equal(res.options[0].daily, 36.9);
  assert.equal(res.options[0].weekly, 184.5);
  // Contactless = £36.00/d cap -> 5*36 = £180 capped at £154.20/wk
  assert.equal(res.options[3].daily, 36.0);
  assert.equal(res.options[3].weekly, 154.2);
  assert.equal(res.options[3].hitsWeeklyCap, true);
  assert.equal(res.winner.id, 'contactless');
  assert.equal(res.savingsVsDirect, 30.3);

  const curve = calcWeeklyCurve({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(curve.capValue, 154.2);
  assert.equal(curve.series[0].values[4], 154.2);
});

test('ECML Weekend Super Off-Peak + Day Travelcard with 16-25 Railcard', () => {
  const res = evaluateJourney({
    from: 'Welwyn Garden City',
    to: "London King's Cross",
    railcard: '16-25 Railcard',
    travelWindow: 'Weekend',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  // Direct = floor(12.80 * 0.666, 0.05) = £8.50 + £5.90 Heavy Z1-6 = £14.40
  assert.equal(res.options[0].daily, 14.4);
  // Travelcard = floor(21.00 * 0.666, 0.05) = £13.95
  assert.equal(res.options[2].daily, 13.95);
  assert.equal(res.winner.id, 'travelcard');
  assert.equal(res.savingsVsDirect, 0.45);
});

test("Walking Easter eggs trigger for St Pancras / King's Cross / Euston", () => {
  const walk1 = evaluateJourney({
    from: 'London St Pancras',
    to: "London King's Cross",
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(walk1.walkingEgg);
  assert.match(walk1.verdict, /Walking wins — £0\.00/);

  const walk2 = evaluateJourney({
    from: 'London Euston',
    to: "London King's Cross",
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(walk2.walkingEgg);
  assert.match(walk2.verdict, /Euston Road/);
});

test('TfL Zone Lookup: search by station name, postcode, line, and calculator zone mapping', async () => {
  await ensureTflZonesLoaded();
  const tflStations = getTflStations();
  assert.equal(tflStations.length, 663);

  // East Putney -> TfL Zone 2/3 -> District -> Use TfL Zone 2/3
  const ep = searchTflStations({ query: 'East Putney' })[0];
  assert.equal(ep.name, 'East Putney');
  assert.equal(ep.zone, '2/3');
  assert.ok(ep.lines.includes('District'));
  assert.equal(mapTflStationToCalculator(ep)?.calcStation, 'TfL Zone 2/3');

  // Boundary Zone 1/2 (e.g. Vauxhall) maps to inner TfL Zone 1 for Central London travel
  const vaux = searchTflStations({ query: 'Vauxhall' })[0];
  assert.equal(vaux.zone, '1/2');
  assert.equal(mapTflStationToCalculator(vaux)?.calcStation, 'TfL Zone 1');

  // Authoritative Oct 2026 TfL Stations.csv zone (Acton Central = Zone 3, Mildmay Overground)
  const acton = searchTflStations({ query: 'Acton Central' })[0];
  assert.equal(acton.zone, '3');
  assert.ok(acton.lines.includes('Mildmay'));
  assert.equal(mapTflStationToCalculator(acton)?.calcStation, 'TfL Zone 3');
  assert.equal(getZoneTariff(acton.zone).summary, '£3.90 pk · £3.30 off-pk');

  // Postcode search (SW15 returns Putney / East Putney stations)
  const sw15 = searchTflStations({ query: 'SW15' });
  assert.ok(sw15.some((s) => s.name === 'East Putney'));

  // Main WCML/ECML station maps directly to station name
  const wfj = searchTflStations({ query: 'Watford Junction' })[0];
  assert.equal(mapTflStationToCalculator(wfj)?.calcStation, 'Watford Junction');

  // Zone distribution sums cleanly to total stations
  const totalCharted = getZoneChartCounts().reduce((sum, b) => sum + b.count, 0);
  assert.equal(totalCharted, tflStations.length);
});

test('Unified picker search includes WCML, ECML, CRS codes, and TfL stations without duplicates', async () => {
  await ensureTflZonesLoaded();

  // WCML by CRS code
  const hml = searchUnifiedStations('HML');
  assert.equal(hml[0].calcStation, 'Hemel Hempstead');
  assert.equal(hml[0].badge, 'WCML');

  // ECML by name
  const wgc = searchUnifiedStations('Welwyn Garden');
  assert.equal(wgc[0].calcStation, 'Welwyn Garden City');
  assert.equal(wgc[0].badge, 'ECML');

  // TfL station maps cleanly to TfL Zone 2/3
  const ep = searchUnifiedStations('East Putney');
  assert.equal(ep[0].name, 'East Putney');
  assert.equal(ep[0].calcStation, 'TfL Zone 2/3');
  assert.equal(ep[0].badge, 'TfL Zone 2/3');

  // Deduplicated main WCML station (Watford Junction appears once, not twice)
  const wfj = searchUnifiedStations('Watford Junction');
  assert.equal(wfj.filter((r) => r.name === 'Watford Junction').length, 1);
  assert.equal(wfj[0].calcStation, 'Watford Junction');

  // King's Cross St Pancras resolves to London King's Cross rather than NR:King's Cross St Pancras
  const kx = searchUnifiedStations("King's Cross St Pancras");
  assert.equal(kx[0].calcStation, "London King's Cross");
  assert.ok(!kx.some((r) => r.calcStation === "NR:King's Cross St Pancras"));

  // Zones 1-3 London NR station search (by name and hub CRS code)
  const put = searchUnifiedStations('Putney');
  assert.equal(put[0].name, 'Putney');
  assert.equal(put[0].calcStation, 'NR:Putney');
  assert.equal(put[0].badge, 'NR · Z2/3');

  const clj = searchUnifiedStations('CLJ');
  assert.equal(clj[0].name, 'Clapham Junction');
  assert.equal(clj[0].calcStation, 'NR:Clapham Junction');
  assert.equal(clj[0].badge, 'NR · Z2');
});

test('resolveStation handles NR:<Name> pure TOC vs TfL-served NR tariffs and CRS codes', async () => {
  await ensureTflZonesLoaded();

  const put = resolveStation('NR:Putney');
  assert.equal(put.crs, 'PUT');
  assert.equal(put.isNr, true);
  assert.equal(put.isTflRail, false);
  assert.equal(put.tubePeakSingle, 5.9);
  assert.equal(put.tubeOffPeakSingle, 5.1);
  assert.equal(put.tubeYouthOffPeakSingle, 3.35);
  assert.equal(put.nearestTube.name, 'East Putney');
  assert.equal(put.nearestTube.distM, 444);

  const clj = resolveStation('NR:Clapham Junction');
  assert.equal(clj.crs, 'CLJ');
  assert.equal(clj.isTflRail, true);
  assert.equal(clj.tubePeakSingle, 3.6);
  assert.equal(clj.tubeOffPeakSingle, 3.1);

  const wim = resolveStation('NR:Wimbledon');
  assert.equal(wim.crs, 'WIM');
  assert.equal(wim.isTflRail, true);
  assert.equal(wim.tubePeakSingle, 3.9);
  assert.equal(wim.nearestTube.distM, 0);

  const wand = resolveStation('NR:Wandsworth Town');
  assert.equal(wand.crs, 'WNT');
  assert.equal(wand.isTflRail, false);
  assert.equal(wand.tubePeakSingle, 5.9);
});

test('NR+Tube mixed-mode pricing, verified hub fares, and fallback behaviour', async () => {
  await ensureTflZonesLoaded();

  // NR:Putney -> Hemel Hempstead (Weekday Peak, 1 day, Return):
  // Direct matches Zone 2/3 (£36.00); Split = £11.80 + £28.00 = £39.80; Contactless = £30.40 verified FareTo
  const putHml = evaluateJourney({
    from: 'NR:Putney',
    to: 'Hemel Hempstead',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(putHml.options[0].daily, 36.0);
  assert.equal(putHml.options[1].daily, 39.8);
  assert.equal(putHml.options[3].daily, 30.4);
  assert.equal(putHml.winner.id, 'contactless');
  assert.equal(putHml.nearbyTubeTip, null); // East Putney (£35.00) is not cheaper than £30.40

  // NR:Clapham Junction -> Hemel Hempstead (Weekday Off-Peak):
  // Direct prompts BR Fares check; Split uses TfL Z2 scale (£6.20 + £20.00 = £26.20); Contactless = £19.20 verified FareTo
  const cljHml = evaluateJourney({
    from: 'NR:Clapham Junction',
    to: 'Hemel Hempstead',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(cljHml.options[0].daily, null);
  assert.equal(cljHml.options[0].ticket, 'Verify direct NR fare on BR Fares');
  assert.equal(cljHml.options[1].daily, 26.2);
  assert.equal(cljHml.options[3].daily, 19.2);
  assert.equal(cljHml.winner.id, 'contactless');

  // NR:Wimbledon -> Welwyn Garden City (FareTo anomaly omitted -> falls back cleanly to WGC terminus PAYG + Z3 TfL PAYG)
  const wimWgc = evaluateJourney({
    from: 'NR:Wimbledon',
    to: 'Welwyn Garden City',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wimWgc.options[3].daily, 31.0); // £23.20 WGC peak PAYG + £7.80 Z3 TfL peak PAYG

  // Weekly curve works seamlessly for NR:<Name>
  const curve = calcWeeklyCurve({
    from: 'NR:Putney',
    to: 'Hemel Hempstead',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(curve.series[0].values[0], 30.4);
  assert.equal(curve.capValue, 154.2);
});

test('nearbyTubeTip triggers <= 1.2km when cheaper (incl. Zone 4 Richmond) and suppresses > 1.2km and 0m', async () => {
  await ensureTflZonesLoaded();

  // NR:Putney (444m from East Putney Z2/3) -> Stevenage (Peak, 1d): £40.60 -> £35.90 (U12 SDR) saves £4.70
  const putSvg = evaluateJourney({
    from: 'NR:Putney',
    to: 'Stevenage',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(putSvg.nearbyTubeTip);
  assert.equal(putSvg.nearbyTubeTip.tubeName, 'East Putney');
  assert.equal(putSvg.nearbyTubeTip.calcZone, 'TfL Zone 2/3');
  assert.equal(putSvg.nearbyTubeTip.distM, 444);
  assert.equal(putSvg.nearbyTubeTip.saving, 4.7);
  assert.equal(putSvg.nearbyTubeTip.which, 'from');

  // NR:Putney -> London Euston (Peak, 1d): £8.90 cap -> £7.20 Tube saves £1.70
  const putEus = evaluateJourney({
    from: 'NR:Putney',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(putEus.nearbyTubeTip);
  assert.equal(putEus.nearbyTubeTip.saving, 1.7);

  // > 1.2 km (Wandsworth Town -> East Putney is 1618m): suppressed
  const wandSvg = evaluateJourney({
    from: 'NR:Wandsworth Town',
    to: 'Stevenage',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wandSvg.nearbyTubeTip, null);

  // 0m direct interchange (Balham, Wimbledon): suppressed
  const balSvg = evaluateJourney({
    from: 'NR:Balham',
    to: 'Stevenage',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(balSvg.nearbyTubeTip, null);

  const wimSvg = evaluateJourney({
    from: 'NR:Wimbledon',
    to: 'Stevenage',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wimSvg.nearbyTubeTip, null);

  // Nearest Tube in Zone 4 (North Sheen -> Richmond Zone 4, 1055m): unlocked in Phase 3, saves £3.60 (Z1-4 peak £4.80)
  const nshSvg = evaluateJourney({
    from: 'NR:North Sheen',
    to: 'Stevenage',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(nshSvg.nearbyTubeTip);
  assert.equal(nshSvg.nearbyTubeTip.tubeName, 'Richmond');
  assert.equal(nshSvg.nearbyTubeTip.calcZone, 'TfL Zone 4');
  assert.equal(nshSvg.nearbyTubeTip.saving, 3.6);
});

test('MKC benchmark baselines and comparisons stay in sync with calcEffectiveFare()', () => {
  const baselines = buildMkcBaselines(calcEffectiveFare);
  const comparisons = buildMkcComparisons(calcEffectiveFare);

  assert.equal(baselines.length, MKC_BASELINES.length);
  assert.equal(comparisons.length, MKC_COMPARISONS.length);

  // Every baseline row's computed prices match MKC_BASELINES static values
  baselines.forEach((b, idx) => {
    assert.equal(b.adult, MKC_BASELINES[idx].adult, `baseline[${idx}] adult`);
    assert.equal(b.networkRc, MKC_BASELINES[idx].networkRc, `baseline[${idx}] networkRc`);
    assert.equal(b.y1625Rc, MKC_BASELINES[idx].y1625Rc, `baseline[${idx}] y1625Rc`);
  });

  // Every comparison row's computed strings match MKC_COMPARISONS static strings
  comparisons.forEach((c, idx) => {
    assert.equal(c.savingNoRc, MKC_COMPARISONS[idx].savingNoRc, `comparison[${idx}] savingNoRc`);
    assert.equal(c.savingNetwork, MKC_COMPARISONS[idx].savingNetwork, `comparison[${idx}] savingNetwork`);
    assert.equal(c.saving1625, MKC_COMPARISONS[idx].saving1625, `comparison[${idx}] saving1625`);
    assert.equal(c.maxSaving, MKC_COMPARISONS[idx].maxSaving, `comparison[${idx}] maxSaving`);
  });

  // Spot-check key dynamically derived values against calcEffectiveFare directly
  const mkcSupOpr = FARES_DB.find((f) => f.id === 1);
  const hmlOpr = FARES_DB.find((f) => f.id === 5);
  const hmlTc = FARES_DB.find((f) => f.id === 6);
  const mkcSupTc = FARES_DB.find((f) => f.id === 2);

  const mkcAdult = calcEffectiveFare(mkcSupOpr, { railcard: 'None', travelWindow: 'Weekday Super Off-Peak', journeyType: 'Return (Same Day)' }).price;
  const hmlAdult = calcEffectiveFare(hmlOpr, { railcard: 'None', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)' }).price;
  assert.equal(comparisons[0].savingNoRc, `+£${(hmlAdult - mkcAdult).toFixed(2)} (£${mkcAdult.toFixed(2)} vs £${hmlAdult.toFixed(2)})`);

  const mkcTcRc = calcEffectiveFare(mkcSupTc, { railcard: '16-25 Railcard', travelWindow: 'Weekday Super Off-Peak', journeyType: 'Return (Same Day)' }).price;
  const hmlTcRc = calcEffectiveFare(hmlTc, { railcard: '16-25 Railcard', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)' }).price;
  assert.equal(comparisons[1].maxSaving, "+£0.90 (No Railcard)");
  assert.equal(comparisons[3].saving1625, `Negative (dearer than £${hmlTcRc.toFixed(2)})`);
});

test('Season Ticket & Flexi Season (8-in-28) comparison on MKC, PBO, and weekly curve', () => {
  assert.ok(SEASON_FARES.length >= 13);

  // 1 day -> seasonComparison is null
  const mkc1d = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(mkc1d.seasonComparison, null);
  assert.equal(mkc1d.options.length, 4);

  // MKC 2 days Peak: Flexi (£38/d -> £76/wk) beats 7-Day (£170.90) and beats 2x £51.80 SDR (£103.60)
  const mkc2d = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '2 days',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(mkc2d.seasonComparison);
  assert.equal(mkc2d.seasonComparison.sevenDay.weekly, 170.9);
  assert.equal(mkc2d.seasonComparison.flexi.bundle8, 304.0);
  assert.equal(mkc2d.seasonComparison.flexi.perDay, 38.0);
  assert.equal(mkc2d.seasonComparison.flexi.weeklyEquiv, 76.0);
  assert.equal(mkc2d.seasonComparison.bestSeason.type, 'flexi');
  assert.equal(mkc2d.seasonComparison.cheaperThanDaily, true);
  // Cheapest daily is now the Lumo Anytime Return (£42.00 x 2 = £84.00) against the £76.00 Flexi
  assert.equal(mkc2d.seasonComparison.savingVsCheapestDaily, 8);

  // MKC 5 days Peak: 7-Day (£170.90) beats Flexi (5 * £38 = £190) and beats 5 * £42.00 Lumo Anytime Return (£210.00)
  const mkc5d = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(mkc5d.seasonComparison.bestSeason.type, 'sevenDay');
  assert.equal(mkc5d.seasonComparison.cheaperThanDaily, true);
  assert.equal(mkc5d.seasonComparison.savingVsCheapestDaily, 39.1); // 5 x £42.00 Lumo Anytime Return - £170.90

  // Peterborough 3 days Off-Peak: seasonComparison populated with verified PBO fares
  const pbo3d = evaluateJourney({
    from: 'Peterborough',
    to: "London King's Cross",
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '3 days',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(pbo3d.seasonComparison);
  assert.equal(pbo3d.seasonComparison.sevenDay.weekly, 254.4);
  assert.equal(pbo3d.seasonComparison.flexi.bundle8, 432.0);
  assert.equal(pbo3d.seasonComparison.flexi.perDay, 54.0);
  assert.equal(pbo3d.seasonComparison.cheaperThanDaily, false);

  // calcWeeklyCurve exposes sevenDaySeason, flexiPerDay, flexiWeekly, sevenDaySeries
  const curve = calcWeeklyCurve({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(curve.sevenDaySeason, 122.6);
  assert.equal(curve.flexiPerDay, 25.6);
  assert.deepEqual(curve.flexiWeekly, [25.6, 51.2, 76.8, 102.4, 128.0]);
  assert.deepEqual(curve.sevenDaySeries, [122.6, 122.6, 122.6, 122.6, 122.6]);
});

test('16-25 Railcard July/August £12 minimum-fare exemption vs 26-30 Railcard', () => {
  // Harrow & Wealdstone Anytime Day Return (£14.00) -> raw 33.4% discount = £9.30
  const hrwSdr = FARES_DB.find((f) => f.origin === 'Harrow & Wealdstone' && f.travelWindow === 'Anytime');
  assert.ok(hrwSdr);

  // Non-summer month (March = 3): 16-25 clamps to £12.00
  const mar1625 = calcEffectiveFare(hrwSdr, {
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Peak',
    journeyType: 'Return (Same Day)',
    month: 3,
  });
  assert.equal(mar1625.price, 12.0);
  assert.equal(mar1625.clamped, true);

  // July (7) & August (8): 16-25 exempt from £12 min fare -> £9.30
  const jul1625 = calcEffectiveFare(hrwSdr, {
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Peak',
    journeyType: 'Return (Same Day)',
    month: 7,
  });
  assert.equal(jul1625.price, 9.3);
  assert.equal(jul1625.clamped, false);

  const augEval = evaluateJourney(
    {
      from: 'Harrow & Wealdstone',
      to: 'London Euston',
      railcard: '16-25 Railcard',
      travelWindow: 'Weekday Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    },
    { month: 8 }
  );
  assert.equal(augEval.options[0].daily, 9.3);

  // 26-30 Railcard is NOT exempt in July/August -> still clamped to £12.00
  const jul2630 = calcEffectiveFare(hrwSdr, {
    railcard: '26-30 Railcard',
    travelWindow: 'Weekday Peak',
    journeyType: 'Return (Same Day)',
    month: 7,
  });
  assert.equal(jul2630.price, 12.0);
  assert.equal(jul2630.clamped, true);
});

test('16-25 and 26-30 Railcards enforce £23.60 Anytime Day Travelcard minimum fare', () => {
  const wfjAdt = FARES_DB.find(
    (f) => f.origin === 'Watford Junction' && f.includesTravelcard && f.travelWindow === 'Anytime'
  );
  assert.ok(wfjAdt);
  // Base £32.30 -> raw 33.4% discount = £21.50 -> clamped to £23.60 even in July
  for (const rc of ['16-25 Railcard', '26-30 Railcard']) {
    const res = calcEffectiveFare(wfjAdt, {
      railcard: rc,
      travelWindow: 'Weekday Peak',
      journeyType: 'Return (Same Day)',
      month: 7,
    });
    assert.equal(res.price, 23.6, `${rc} ADT min fare`);
    assert.equal(res.clamped, true, `${rc} ADT clamped`);
  }
});

test('PAYG peak ineligibility across all railcards and off-peak PAYG rules', () => {
  const wgcPaygPeak = FARES_DB.find(
    (f) => f.origin === 'Welwyn Garden City' && f.operator === 'PAYG' && f.travelWindow === 'Anytime'
  );
  const wfjPaygOffPeak = FARES_DB.find(
    (f) => f.origin === 'Watford Junction' && f.operator === 'PAYG' && f.travelWindow === 'Off-Peak'
  );
  assert.ok(wgcPaygPeak);
  assert.ok(wfjPaygOffPeak);

  for (const rc of RAILCARDS) {
    const peakRes = calcEffectiveFare(wgcPaygPeak, {
      railcard: rc.id,
      travelWindow: 'Weekday Peak',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(peakRes.price, wgcPaygPeak.baseAdultFare, `${rc.id} peak PAYG must stay full adult fare`);
    assert.equal(peakRes.discounted, false, `${rc.id} peak PAYG must not be discounted`);
  }

  // Even on Oyster-discountable PAYG (y1625RcEligible: true), Weekday Peak gets NO discount
  const peakOnEligiblePayg = calcEffectiveFare(wfjPaygOffPeak, {
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Peak',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(peakOnEligiblePayg.price, wfjPaygOffPeak.baseAdultFare);
  assert.equal(peakOnEligiblePayg.discounted, false);

  // Network & Two Together are never eligible on PAYG (even Off-Peak)
  for (const rcId of ['Network Railcard', 'Two Together Railcard']) {
    const offRes = calcEffectiveFare(wfjPaygOffPeak, {
      railcard: rcId,
      travelWindow: 'Weekday Off-Peak',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(offRes.price, wfjPaygOffPeak.baseAdultFare, `${rcId} off-peak PAYG ineligible`);
    assert.equal(offRes.discounted, false);
  }
});

test('Outer Oyster youth off-peak daily caps apply to WFJ, BSH, HRW, PBR', () => {
  const cases = [
    { station: 'Watford Junction', dest: 'London Euston', expectedCap: 16.05 },
    { station: 'Bushey', dest: 'London Euston', expectedCap: 10.85 },
    { station: 'Harrow & Wealdstone', dest: 'London Euston', expectedCap: 10.85 },
    { station: 'Potters Bar', dest: "London King's Cross", expectedCap: 13.9 },
  ];

  for (const { station, dest, expectedCap } of cases) {
    const res = evaluateJourney({
      from: station,
      to: dest,
      railcard: '16-25 Railcard',
      travelWindow: 'Weekday Off-Peak',
      londonZones: 'Heavy (3+ trips / Daily Cap)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(res.options[3].dailyCap, expectedCap, `${station} 16-25 off-peak cap`);
    assert.equal(res.options[3].daily, expectedCap, `${station} 16-25 heavy daily`);
  }

  // 16-17 Saver also triggers outer Oyster youth cap on Weekend
  const wfj1617 = evaluateJourney({
    from: 'Watford Junction',
    to: 'London Euston',
    railcard: '16-17 Saver',
    travelWindow: 'Weekend',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wfj1617.options[3].dailyCap, 16.05);

  // Peak does NOT apply youth off-peak cap
  const wfjPeak = evaluateJourney({
    from: 'Watford Junction',
    to: 'London Euston',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wfjPeak.options[3].dailyCap, 32.3);
});

test('All 8 railcards: None, Network, 16-25, 26-30, Two Together, Senior, Disabled Persons, 16-17 Saver', () => {
  assert.equal(RAILCARDS.length, 8);
  const hmlPeak = FARES_DB.find((f) => f.origin === 'Hemel Hempstead' && f.travelWindow === 'Anytime');
  const hrwPeak = FARES_DB.find((f) => f.origin === 'Harrow & Wealdstone' && f.travelWindow === 'Anytime');
  const pbrOffPeak = FARES_DB.find((f) => f.origin === 'Potters Bar' && f.travelWindow === 'Off-Peak');
  const wfjAdt = FARES_DB.find(
    (f) => f.origin === 'Watford Junction' && f.includesTravelcard && f.travelWindow === 'Anytime'
  );

  // None: full adult fare
  assert.equal(
    calcEffectiveFare(hmlPeak, { railcard: 'None', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }).price,
    28.0
  );

  // Network Railcard: invalid peak, £13 weekday off-peak floor, no floor weekend
  assert.equal(
    calcEffectiveFare(hmlPeak, { railcard: 'Network Railcard', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }).price,
    28.0
  );
  assert.equal(
    calcEffectiveFare(pbrOffPeak, { railcard: 'Network Railcard', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)' }).price,
    13.0
  );
  assert.equal(
    calcEffectiveFare(pbrOffPeak, { railcard: 'Network Railcard', travelWindow: 'Weekend', journeyType: 'Return (Same Day)' }).price,
    8.45
  );

  // 16-25 & 26-30: 1/3 off with £12 peak floor (non-summer)
  assert.equal(
    calcEffectiveFare(hmlPeak, { railcard: '16-25 Railcard', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)', month: 3 }).price,
    18.6
  );
  assert.equal(
    calcEffectiveFare(hmlPeak, { railcard: '26-30 Railcard', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)', month: 3 }).price,
    18.6
  );

  // Two Together: not valid on Weekday Peak; 1/3 off with no min fare on Weekday Off-Peak
  assert.equal(
    calcEffectiveFare(hmlPeak, { railcard: 'Two Together Railcard', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }).price,
    28.0
  );
  assert.equal(
    calcEffectiveFare(pbrOffPeak, { railcard: 'Two Together Railcard', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)' }).price,
    8.45
  );

  // Senior Railcard: 1/3 off, no weekday peak min fare (HRW £14.00 -> £9.30 even on Peak)
  assert.equal(
    calcEffectiveFare(hrwPeak, { railcard: 'Senior Railcard', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }).price,
    9.3
  );

  // Disabled Persons Railcard: £20/yr, 1/3 off all times, no min fare (even Anytime Travelcard!)
  assert.equal(
    calcEffectiveFare(wfjAdt, { railcard: 'Disabled Persons Railcard', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }).price,
    21.5
  );

  // 16-17 Saver: £30/yr, 50% off, no min fare
  assert.equal(
    calcEffectiveFare(hmlPeak, { railcard: '16-17 Saver', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }).price,
    14.0
  );
  assert.equal(
    calcEffectiveFare(hrwPeak, { railcard: '16-17 Saver', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }).price,
    7.0
  );
});

test('Light (1-2 Tube/Bus trips) London add-on across Peak, Off-Peak, Oyster railcards, and Zone origins', () => {
  assert.equal(
    calcLondonAddon({ londonZones: 'Light (1-2 Tube/Bus trips)', lowOrder: 1, railcard: 'None', travelWindow: 'Weekday Peak' }),
    6.2
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Light (1-2 Tube/Bus trips)', lowOrder: 1, railcard: 'None', travelWindow: 'Weekday Off-Peak' }),
    6.0
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Light (1-2 Tube/Bus trips)', lowOrder: 1, railcard: '16-25 Railcard', travelWindow: 'Weekday Off-Peak' }),
    4.0
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Light (1-2 Tube/Bus trips)', lowOrder: 1, railcard: 'Senior Railcard', travelWindow: 'Weekend' }),
    4.0
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Light (1-2 Tube/Bus trips)', lowOrder: 0, railcard: 'None', travelWindow: 'Weekday Peak' }),
    0
  );

  // End-to-end evaluation: Hemel -> Euston Off-Peak + Light (None): £20.00 + £6.00 = £26.00
  const lightEval = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Light (1-2 Tube/Bus trips)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(lightEval.londonAddon, 6.0);
  assert.equal(lightEval.options[0].daily, 26.0);
  assert.match(lightEval.options[0].ticket, /\+ PAYG London \(£6\.00\)/);
});

test('MISMATCH route (WCML to ECML) returns null options and TfL Zone (1-6) guidance', () => {
  const res = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'Welwyn Garden City',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(res.route, 'MISMATCH');
  assert.equal(res.winner, null);
  assert.ok(res.options.every((o) => o.daily === null && o.weekly === null));
  assert.equal(res.verdict, 'These stations are on different lines.');
  assert.match(res.practicalNote, /same line.*TfL Zone/);
});

test('sameStation returns null options and identical-station verdict', () => {
  const res = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'Hemel Hempstead',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(res.sameStation, true);
  assert.equal(res.winner, null);
  assert.ok(res.options.every((o) => o.daily === null && o.weekly === null));
  assert.match(res.verdict, /Select two different stations/);
});

test('bothCross (intra-London Zone-to-Zone) prices the zone range travelled and its cap', () => {
  const z1ToZ3 = evaluateJourney({
    from: 'TfL Zone 1',
    to: 'TfL Zone 3',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z1ToZ3.route, 'CROSS');
  assert.equal(z1ToZ3.zonePayg, 7.8); // 2 * £3.90 (Zone 3 peak)
  assert.equal(z1ToZ3.options[0].daily, null);
  assert.equal(z1ToZ3.options[3].daily, 7.8);
  assert.equal(z1ToZ3.options[3].dailyCap, 10.5);
  assert.equal(z1ToZ3.winner.id, 'contactless');

  const z4ToZ6 = evaluateJourney({
    from: 'TfL Zone 4',
    to: 'TfL Zone 6',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z4ToZ6.route, 'CROSS');
  assert.equal(z4ToZ6.zonePayg, 4.8); // 2 * £2.40 (3 zones outside Zone 1, off-peak)
  assert.equal(z4ToZ6.options[3].dailyCap, 16.3); // Zones 1-6 daily cap
  assert.equal(z4ToZ6.options[3].weeklyCap, 55.9); // Zones 2-6 weekly cap (journey stays outside Zone 1)
});

test('bothFastToc gates Fast TOC Only fares to fast-stop pairs only', () => {
  // MKC <-> Euston (both fastTocStops=true): Avanti/Fast TOC Only fares are eligible if cheapest
  const mkcEus = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(mkcEus.fromStn.fastTocStops, true);
  assert.equal(mkcEus.toStn.fastTocStops, true);
  assert.ok(mkcEus.options[0].daily > 0);

  // Hemel Hempstead (fastTocStops=false) -> Euston: Fast TOC Only fares must never be selected
  const hmlEus = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(hmlEus.fromStn.fastTocStops, false);
  for (const opt of hmlEus.options) {
    assert.notEqual(opt.operator, 'Fast TOC Only');
  }
});

test('contactlessValid: false disables Option 4 on outer stations (MKC, Peterborough)', () => {
  const mkc = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(mkc.outerStation.contactlessValid, false);
  assert.equal(mkc.options[3].daily, null);
  assert.match(mkc.options[3].ticket, /Contactless N\/A at Milton Keynes Central/);

  const pbo = evaluateJourney({
    from: 'Peterborough',
    to: "London King's Cross",
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(pbo.outerStation.contactlessValid, false);
  assert.equal(pbo.options[3].daily, null);
  assert.match(pbo.options[3].ticket, /Contactless N\/A at Peterborough/);
});

test('Corridor output includes ordered stations, Oyster/Contactless boundaries, and shortStartOverhang', () => {
  const wcml = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wcml.corridor.route, 'WCML');
  assert.equal(wcml.corridor.oysterLastOrder, 4);
  assert.equal(wcml.corridor.contactlessLastOrder, 12);
  assert.ok(wcml.corridor.stations.length >= 10);
  for (let i = 1; i < wcml.corridor.stations.length; i++) {
    assert.ok(wcml.corridor.stations[i - 1].order <= wcml.corridor.stations[i].order);
  }
  assert.ok(wcml.corridor.shortStartOverhang);
  assert.equal(wcml.corridor.shortStartOverhang.ticketOrigin, 'Milton Keynes Central');

  const ecml = evaluateJourney({
    from: 'Welwyn Garden City',
    to: "London King's Cross",
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(ecml.corridor.route, 'ECML');
  assert.equal(ecml.corridor.oysterLastOrder, 3);
  assert.equal(ecml.corridor.contactlessLastOrder, 11);
  assert.equal(ecml.corridor.stations.filter((s) => s.order === 1).length, 1);
});

test('Single-leg pricing uses explicit singleFare on MKC/PBO and flags warning on unverified classic NR returns', () => {
  // MKC cheapest single = Lumo Off-Peak Single £17.50 (Avanti Super Off-Peak Day Single is £17.90; NOT £9.45 = 0.5 * £18.90)
  const mkcSingle = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  });
  assert.equal(mkcSingle.options[0].daily, 17.5);
  assert.equal(mkcSingle.singleLegWarning, false);
  assert.match(mkcSingle.singleLegNote, /£17\.50/);

  // Peterborough Off-Peak Single = £38.20 (NOT £19.15 = 0.5 * £38.30)
  const pboSingle = evaluateJourney({
    from: 'Peterborough',
    to: "London King's Cross",
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  });
  assert.equal(pboSingle.options[0].daily, 38.2);
  assert.match(pboSingle.singleLegNote, /£38\.20/);

  // Project Oval single-leg pricing stays exact 50% with no warning (Hemel Off-Peak £20 -> £10)
  const hmlSingle = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  });
  assert.equal(hmlSingle.options[0].daily, 10.0);
  assert.equal(hmlSingle.singleLegWarning, false);
  assert.equal(hmlSingle.singleLegNote, null);

  // Classic NR Cross-London (+VIA LONDON) without explicit single flags singleLegWarning
  const crossSingle = evaluateJourney({
    from: 'TfL Zone 2/3',
    to: 'Milton Keynes Central',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  });
  assert.equal(crossSingle.singleLegWarning, true);
  assert.ok(crossSingle.singleLegNote);
});

test('railcardBreakeven calculates annualCost, savingPerDay, and tripsToPayBack accurately', () => {
  // Hemel -> Euston Off-Peak with 16-25 Railcard: £20.00 -> £13.30 saves £6.70/day; £35 / £6.70 = 6 trips
  const res = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(res.railcardBreakeven);
  assert.equal(res.railcardBreakeven.annualCost, 35);
  assert.equal(res.railcardBreakeven.savingPerDay, 6.7);
  assert.equal(res.railcardBreakeven.tripsToPayBack, 6);

  // Disabled Persons Railcard (£20/yr) on Hemel Peak (£28.00 -> £18.60 saves £9.40/day -> 3 trips)
  const disRes = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Disabled Persons Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(disRes.railcardBreakeven);
  assert.equal(disRes.railcardBreakeven.annualCost, 20);
  assert.equal(disRes.railcardBreakeven.savingPerDay, 9.4);
  assert.equal(disRes.railcardBreakeven.tripsToPayBack, 3);

  // No Railcard or Network Railcard on Weekday Peak (0 saving) -> null
  const noneRes = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(noneRes.railcardBreakeven, null);

  const netPeak = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(netPeak.railcardBreakeven, null);
});

test('Backward compatibility: legacy Zone 1..6 and Zone 2/3 names transparently resolve to TfL Zone names', () => {
  const legacyPairs = [
    ['Zone 1', 'TfL Zone 1'],
    ['Zone 2', 'TfL Zone 2'],
    ['Zone 2/3', 'TfL Zone 2/3'],
    ['Zone 3', 'TfL Zone 3'],
    ['Zone 4', 'TfL Zone 4'],
    ['Zone 5', 'TfL Zone 5'],
    ['Zone 6', 'TfL Zone 6'],
  ];

  for (const [legacy, modern] of legacyPairs) {
    assert.equal(normalizeStationId(legacy), modern);
    assert.equal(normalizeStationId(modern), modern);
    const stn = resolveStation(legacy);
    assert.ok(stn, `resolveStation('${legacy}') should resolve`);
    assert.equal(stn.name, modern);
  }

  // evaluateJourney with legacy 'Zone 2/3' produces identical results to 'TfL Zone 2/3'
  const legacyRes = evaluateJourney({
    from: 'Zone 2/3',
    to: 'Hemel Hempstead',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '2 days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(legacyRes.fromStn.name, 'TfL Zone 2/3');
  assert.equal(legacyRes.options[0].daily, 35.0);
  assert.equal(legacyRes.options[1].daily, 35.2);
  assert.equal(legacyRes.options[3].daily, 35.0);
  assert.equal(legacyRes.winner.id, 'contactless');
});


// ---------- MML / BML / Thameslink (BRFares Dec 2026) ----------
const base = {
  railcard: 'None',
  travelWindow: 'Weekday Off-Peak',
  londonZones: 'None (Terminus only)',
  daysLabel: '1 day',
  journeyType: 'Return (Same Day)',
};

test('MML: St Albans City -> St Pancras off-peak, singles and season', () => {
  const res = evaluateJourney({ ...base, from: 'St Albans City', to: 'London St Pancras' });
  assert.equal(res.route, 'MML');
  assert.equal(res.options[0].daily, 20.0);
  assert.equal(res.winner.id, 'direct');
  assert.equal(res.corridor.route, 'MML');
  assert.equal(res.corridor.contactlessLastOrder, 10);
  assert.equal(res.corridor.stations[0].name, 'London St Pancras');

  const peakSingle = evaluateJourney({ ...base, from: 'St Albans City', to: 'London St Pancras', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)' });
  // PAYG peak single (£13.50) undercuts the paper Anytime Day Single (£15.90, not half of the £27.20 SDR)
  assert.equal(peakSingle.options[0].daily, 13.5);
  const sdr = FARES_DB.find((f) => f.origin === 'St Albans City' && f.ticketType === 'Anytime Day Return (SDR)');
  assert.equal(sdr.singleFare, 15.9);

  const week = evaluateJourney({ ...base, from: 'St Albans City', to: 'London St Pancras', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(week.seasonComparison.sevenDay.weekly, 114.7);
  assert.equal(week.options[3].weeklyCap, 144.1);
});

test('MML: Luton Airport Parkway start-short on the cheaper Luton Off-Peak Day Return', () => {
  const res = evaluateJourney({ ...base, from: 'Luton Airport Parkway', to: 'London St Pancras' });
  assert.equal(res.options[0].daily, 24.4);
  assert.equal(res.options[1].daily, 21.0);
  assert.equal(res.options[1].fare.origin, 'Luton');
  assert.equal(res.winner.id, 'split');
});

test('MML: Thameslink core NR picks (Farringdon) and London Bridge use London Thameslink fares', () => {
  const far = evaluateJourney({ ...base, from: 'NR:Farringdon', to: 'St Albans City', travelWindow: 'Weekday Peak' });
  assert.equal(far.route, 'MML');
  assert.equal(far.lowOrder, 1);
  assert.equal(far.corridor.stations[0].name, 'Farringdon');

  const lbg = evaluateJourney({ ...base, from: 'London Bridge', to: 'St Albans City' });
  assert.equal(lbg.route, 'MML');
  assert.equal(lbg.options[0].daily, 20.0);
});

test('BML: Victoria uses Any Permitted fares, London Bridge and St Pancras get Thameslink Only fares', () => {
  const vic = evaluateJourney({ ...base, from: 'Brighton', to: 'London Victoria' });
  assert.equal(vic.route, 'BML');
  assert.equal(vic.options[0].daily, 38.9);
  assert.notEqual(vic.options[0].operator, 'Thameslink Only');

  const lbg = evaluateJourney({ ...base, from: 'Brighton', to: 'London Bridge' });
  assert.equal(lbg.options[0].daily, 23.8);
  assert.equal(lbg.options[0].operator, 'Thameslink Only');

  const stp = evaluateJourney({ ...base, from: 'Brighton', to: 'London St Pancras', travelWindow: 'Weekend' });
  assert.equal(stp.route, 'BML');
  assert.equal(stp.options[0].daily, 18.2);

  const week = evaluateJourney({ ...base, from: 'Brighton', to: 'London Bridge', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(week.seasonComparison.sevenDay.weekly, 130.1);
  assert.equal(week.seasonComparison.operator, 'Thameslink Only');
  assert.equal(week.options[3].daily, null); // Brighton is outside Contactless PAYG
});

test('BML: Gatwick Airport Contactless weekly cap beats peak paper fares', () => {
  const res = evaluateJourney({ ...base, from: 'Gatwick Airport', to: 'London Victoria', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(res.options[0].daily, 34.3);
  assert.equal(res.options[3].weekly, 129.4);
  assert.equal(res.winner.id, 'contactless');
  assert.equal(res.corridor.oysterLastOrder, 4);
  assert.equal(res.corridor.contactlessLastOrder, 4);
});

test('TL: cross-London Thameslink through fares match on exact pairs', () => {
  const sacGtw = evaluateJourney({ ...base, from: 'St Albans City', to: 'Gatwick Airport' });
  assert.equal(sacGtw.route, 'TL');
  assert.equal(sacGtw.options[0].daily, 35.4);
  assert.equal(sacGtw.options[1].daily, null);
  assert.equal(sacGtw.options[2].daily, null);
  assert.equal(sacGtw.corridor.route, 'TL');
  assert.deepEqual(
    sacGtw.corridor.stations.map((s) => s.crs),
    ['SAC', 'RDT', 'ELS', 'MIL', 'STP', 'LBG', 'ECR', 'RDH', 'GTW']
  );

  const reverse = evaluateJourney({ ...base, from: 'Gatwick Airport', to: 'St Albans City' });
  assert.equal(reverse.options[0].daily, 35.4);
  assert.equal(reverse.corridor.stations[0].crs, 'GTW');

  const ltnPeak = evaluateJourney({ ...base, from: 'Luton Airport Parkway', to: 'Gatwick Airport', travelWindow: 'Weekday Peak' });
  assert.equal(ltnPeak.options[0].daily, 61.2);
  assert.equal(ltnPeak.options[3].daily, 61.6);
  assert.equal(ltnPeak.options[3].weeklyCap, null);

  const bdmBtn = evaluateJourney({ ...base, from: 'Bedford', to: 'Brighton', travelWindow: 'Weekend' });
  assert.equal(bdmBtn.options[0].daily, 31.3);

  const missing = evaluateJourney({ ...base, from: 'Harpenden', to: 'Burgess Hill' });
  assert.equal(missing.route, 'TL');
  assert.equal(missing.winner.id, 'direct');
  assert.equal(missing.options[0].daily, 38.4);
});

test('Victoria / London Bridge to WCML/ECML fall back to a TfL Zone 1 cross-London trip', () => {
  const res = evaluateJourney({ ...base, from: 'London Victoria', to: 'Hemel Hempstead' });
  assert.equal(res.route, 'WCML');
  assert.equal(res.fromStn.name, 'TfL Zone 1');
  assert.ok(res.winner);

  const legacy = evaluateJourney({ ...base, from: 'NR:Victoria', to: 'Welwyn Garden City' });
  assert.equal(legacy.route, 'ECML');
});

test('SWML: Waterloo main line picks the cheapest route-restricted fare', () => {
  const wok = evaluateJourney({ ...base, from: 'Woking', to: 'London Waterloo' });
  assert.equal(wok.route, 'SWML');
  assert.equal(wok.options[0].daily, 23.6);
  assert.equal(wok.options[3].daily, null); // Woking is outside Contactless PAYG

  // Weybridge: 'Via Surbiton' (£17.60) beats any permitted (£19.80)
  const wyb = evaluateJourney({ ...base, from: 'Weybridge', to: 'London Waterloo' });
  assert.equal(wyb.options[0].daily, 17.6);
  assert.equal(wyb.options[0].operator, 'Via Surbiton');

  // Basingstoke peak: via Woking £54.60 (any permitted £64.80); Hook is 30p cheaper
  const bsk = evaluateJourney({ ...base, from: 'Basingstoke', to: 'London Waterloo', travelWindow: 'Weekday Peak' });
  assert.equal(bsk.options[0].daily, 54.6);
  assert.equal(bsk.options[0].operator, 'Via Woking');
  const hok = evaluateJourney({ ...base, from: 'Hook', to: 'London Waterloo', travelWindow: 'Weekday Peak' });
  assert.equal(hok.options[0].daily, 54.3);

  // Evening Out counts as Super Off-Peak and as a weekend fare
  const fle = evaluateJourney({ ...base, from: 'Fleet', to: 'London Waterloo', travelWindow: 'Weekend' });
  assert.equal(fle.options[0].daily, 23.0);
  assert.equal(fle.corridor.contactlessLastOrder, 2);

  const season = evaluateJourney({ ...base, from: 'Woking', to: 'London Waterloo', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(season.seasonComparison.sevenDay.weekly, 106.5);
});

test('PDL: Guildford resolves to the Portsmouth Direct line via Woking', () => {
  const gld = evaluateJourney({ ...base, from: 'Guildford', to: 'London Waterloo' });
  assert.equal(gld.route, 'PDL');
  assert.equal(gld.options[0].daily, 27.2);
  assert.deepEqual(gld.corridor.stations.map((s) => s.crs), ['WAT', 'SUR', 'WAL', 'WYB', 'WOK', 'GLD']);

  const wokGld = evaluateJourney({ ...base, from: 'Woking', to: 'Guildford' });
  assert.equal(wokGld.route, 'PDL');
  assert.equal(wokGld.winner.id, 'direct'); // the Woking–Guildford return beats finishing short
  assert.equal(wokGld.winner.daily, 7.5);

  const mismatch = evaluateJourney({ ...base, from: 'Basingstoke', to: 'Guildford' });
  assert.equal(mismatch.route, 'MISMATCH');
});

test('WRL: Reading via Staines is cheaper than any permitted, and PAYG ends at Virginia Water / Reading', () => {
  const off = evaluateJourney({ ...base, from: 'Reading', to: 'London Waterloo' });
  assert.equal(off.route, 'WRL');
  assert.equal(off.options[0].daily, 25.1);
  assert.equal(off.options[0].operator, 'Via Staines');
  assert.equal(off.options[3].daily, 29.4); // contactless any permitted 2 x £14.70
  assert.equal(off.corridor.contactlessLastOrder, 5);

  const peak = evaluateJourney({ ...base, from: 'Reading', to: 'London Waterloo', travelWindow: 'Weekday Peak' });
  assert.equal(peak.options[0].daily, 44.5);

  const sop = evaluateJourney({ ...base, from: 'Reading', to: 'London Waterloo', travelWindow: 'Weekday Super Off-Peak' });
  assert.equal(sop.options[0].daily, 19.8);

  const sns = evaluateJourney({ ...base, from: 'Staines', to: 'London Waterloo', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(sns.options[3].weekly, 109.0);
  assert.equal(sns.options[3].weeklyCap, 110.0);

  const asc = evaluateJourney({ ...base, from: 'Ascot', to: 'London Waterloo' });
  assert.equal(asc.options[3].daily, null);
});

test('London Waterloo pairs with other lines as a Zone 1 trip; NR:Waterloo is a legacy alias', () => {
  const res = evaluateJourney({ ...base, from: 'London Waterloo', to: 'Hemel Hempstead' });
  assert.equal(res.route, 'WCML');
  assert.equal(res.fromStn.name, 'TfL Zone 1');
  assert.ok(res.winner);

  assert.equal(normalizeStationId('NR:Waterloo'), 'London Waterloo');
  const legacy = evaluateJourney({ ...base, from: 'NR:Waterloo', to: 'Woking' });
  assert.equal(legacy.route, 'SWML');
  assert.equal(legacy.options[0].daily, 23.6);
});

test('Fare anomalies: generated top 5 is current and ranked by saving', async () => {
  const { computeFareAnomalies } = await import('../public/js/anomalies.js');
  const { FARE_ANOMALIES } = await import('../public/js/anomalies-data.js');
  const fresh = computeFareAnomalies();
  assert.deepEqual(FARE_ANOMALIES, fresh, 'public/js/anomalies-data.js is stale: run `npm run build:anomalies`');

  assert.equal(fresh.meta.stations, STATIONS.length);
  assert.equal(fresh.meta.pairs, (STATIONS.length * (STATIONS.length - 1)) / 2);
  assert.equal(fresh.anomalies.length, 5);
  for (let i = 1; i < fresh.anomalies.length; i++) {
    assert.ok(fresh.anomalies[i - 1].saving >= fresh.anomalies[i].saving);
  }
  for (const a of fresh.anomalies) {
    assert.equal(a.saving, Math.round((a.direct.daily - a.best.daily) * 100) / 100);
    assert.ok(a.saving > 0);
    // Each anomaly reproduces in the calculator
    const res = evaluateJourney(a.input, { month: 6 });
    assert.equal(res.winner.daily, a.best.daily);
  }
  // Top saving (TICK-P09-11): Rugby -> Apsley peak single, an LNR-only Rugby -> Bushey ticket (finish short) beats the
  // not-via-London Anytime Day Single. Watford Junction -> London Victoria (Zone 1 fallback) is still in the top 5.
  assert.equal(fresh.anomalies[0].from, 'Rugby');
  assert.equal(fresh.anomalies[0].saving, 13.2);
  assert.ok(fresh.anomalies.some((a) => a.from === 'Watford Junction' && a.saving === 11.2));
});

test('MML Zones 1-2 Tube/DLR (NLC 0790): St Albans City beats Contactless PAYG and Luton U12 undercuts Harpenden & LTN', () => {
  const base = {
    railcard: 'None',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  };

  // St Albans City -> TfL Zone 2, Weekday Off-Peak: £22.00 (Restriction LS) beats Contactless £26.20 by £4.20
  const sacZ2 = evaluateJourney({ ...base, from: 'St Albans City', to: 'TfL Zone 2', travelWindow: 'Weekday Off-Peak' });
  assert.equal(sacZ2.route, 'MML');
  assert.equal(sacZ2.options[0].daily, 22.0);
  assert.equal(sacZ2.options[0].fare.validityCode, 'ls');
  assert.equal(sacZ2.options[3].daily, 26.2);
  assert.equal(sacZ2.winner.id, 'direct');

  // St Albans City -> TfL Zone 1 also matches Zones 1-2 Tube/DLR (£22.00 vs £26.00 PAYG)
  const sacZ1 = evaluateJourney({ ...base, from: 'St Albans City', to: 'TfL Zone 1', travelWindow: 'Weekday Off-Peak' });
  assert.equal(sacZ1.options[0].daily, 22.0);
  assert.equal(sacZ1.options[3].daily, 26.0);
  assert.equal(sacZ1.winner.id, 'direct');

  // Weekday Peak: St Albans City -> TfL Zone 2 Anytime £32.50 beats Contactless £34.20
  const sacPeak = evaluateJourney({ ...base, from: 'St Albans City', to: 'TfL Zone 2', travelWindow: 'Weekday Peak' });
  assert.equal(sacPeak.options[0].daily, 32.5);
  assert.equal(sacPeak.options[3].daily, 34.2);
  assert.equal(sacPeak.winner.id, 'direct');

  // Weekend: Tube PAYG (£6.20) + Weekend Super Off-Peak (£12.80) = £19.00 beats £22.00 Zones 1-2 paper return
  const sacWknd = evaluateJourney({ ...base, from: 'St Albans City', to: 'TfL Zone 2', travelWindow: 'Weekend' });
  assert.equal(sacWknd.options[0].daily, 22.0);
  assert.equal(sacWknd.options[1].daily, 19.0);
  assert.equal(sacWknd.winner.id, 'split');

  // Luton Airport Parkway -> TfL Zone 2: Luton Zones 1-2 (£23.30) undercuts LTN (£26.90) by £3.60 via Start/Finish Short
  const ltnZ2 = evaluateJourney({ ...base, from: 'Luton Airport Parkway', to: 'TfL Zone 2', travelWindow: 'Weekday Off-Peak' });
  assert.equal(ltnZ2.options[0].daily, 26.9);
  assert.equal(ltnZ2.options[1].daily, 23.3);
  assert.equal(ltnZ2.options[1].shortLabel, 'Start / Finish Short');
  assert.equal(ltnZ2.winner.id, 'split');
  assert.equal(ltnZ2.savingsVsDirect, 3.6);

  // TrainSplit 1NEW Network Railcard snapshot: St Albans City -> TfL Zone 2 Super Off-Peak (£14.65 U12 vs £15.50 Luton U12 short-start vs £16.50 Travelcard vs £26.20 PAYG; rail-only £13.00 min fare)
  const sacNew = evaluateJourney({
    ...base,
    from: 'St Albans City',
    to: 'TfL Zone 2',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Super Off-Peak',
  });
  assert.equal(sacNew.options[0].daily, 14.65);
  assert.equal(sacNew.options[1].daily, 15.5);
  assert.equal(sacNew.options[2].daily, 16.5);
  assert.equal(sacNew.options[3].daily, 26.2);
  assert.equal(sacNew.winner.id, 'direct');
  assert.match(sacNew.practicalNote, /£1\.65 extra/);
});

test('Fare anomalies: Zones 1-2 tickets cheaper than tapping ranks verified multi-corridor U12 savings', async () => {
  const { FARE_ANOMALIES } = await import('../public/js/anomalies-data.js');
  const zonal = FARE_ANOMALIES.zonalBeatsPayg;
  assert.equal(zonal.length, 5);
  assert.equal(zonal[0].from, 'Reading');
  assert.equal(zonal[0].ticket.daily, 51.5);
  assert.equal(zonal[0].payg.daily, 71.0);
  assert.equal(zonal[0].saving, 19.5);
  assert.equal(zonal[1].from, 'Hitchin');
  assert.equal(zonal[1].ticket.daily, 40.7);
  assert.equal(zonal[1].payg.daily, 46.0);
  assert.equal(zonal[1].saving, 5.3);
  const sac = zonal.find((z) => z.from === 'St Albans City');
  assert.ok(sac);
  assert.equal(sac.ticket.daily, 22.0);
  assert.equal(sac.payg.daily, 26.2);
  assert.equal(sac.saving, 4.2);
  assert.equal(sac.validityCode, 'ls');
  for (let i = 1; i < zonal.length; i++) {
    assert.ok(zonal[i - 1].saving >= zonal[i].saving);
  }
  for (const z of zonal) {
    const res = evaluateJourney(z.input, { month: 6 });
    assert.equal(res.options[0].daily, z.ticket.daily);
    assert.equal(res.options[3].daily, z.payg.daily);
  }
});

test('Fare anomalies: same journey, different routes ranks the widest same-ticket price gaps', async () => {
  const { FARE_ANOMALIES } = await import('../public/js/anomalies-data.js');
  const gaps = FARE_ANOMALIES.routeGaps;
  assert.equal(gaps.length, 5);
  // Birmingham New Street Anytime Return: £197.00 any permitted vs £99.20 LNR only (TICK-P09-11)
  assert.equal(gaps[0].station, 'Birmingham New Street');
  assert.equal(gaps[0].dear.fare, 197);
  assert.equal(gaps[0].cheap.fare, 99.2);
  assert.equal(gaps[0].gap, 97.8);
  assert.equal(new Set(gaps.map((g) => g.station)).size, gaps.length);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i - 1].gap >= gaps[i].gap);
});

test('LU paper-ticket constraint: starting at East Putney / TfL Zone 2/3 prefers digital on ties, warns on LU-blocked paper, and supports digitalOnly', async () => {
  await ensureTflZonesLoaded();
  const ep = searchUnifiedStations('East Putney')[0];
  assert.equal(ep.calcStation, 'TfL Zone 2/3');
  assert.match(ep.meta, /No NR ticket printing/);

  // User example: TfL Zone 2/3 (East Putney) -> Milton Keynes Central, Weekday Peak, Network RC
  // Direct (+VIA LONDON, £59.00, paper-only) ties Split PAYG + Rail (£59.00, Tap + e-ticket) -> Split wins!
  const mkcPeak = evaluateJourney({
    from: 'TfL Zone 2/3',
    to: 'Milton Keynes Central',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(mkcPeak.startsAtLu, true);
  assert.equal(mkcPeak.options[0].daily, 59.0);
  assert.equal(mkcPeak.options[0].requiresPaper, true);
  assert.equal(mkcPeak.options[0].luOriginBlocked, true);
  assert.equal(mkcPeak.options[1].daily, 59.0);
  assert.equal(mkcPeak.options[1].requiresPaper, false);
  assert.equal(mkcPeak.options[1].luOriginBlocked, false);
  assert.equal(mkcPeak.winner.id, 'split');
  assert.ok(mkcPeak.rules.some((r) => r.code === 'LU Paper Only'));

  // Starting from LU (TfL Zone 2 -> St Albans City, Weekday Off-Peak): £22.00 U12 paper ticket is cheaper than £26.20 digital,
  // so default mode warns & surfaces digitalAlternative, while digitalOnly excludes paper-only tickets.
  const luToSac = evaluateJourney({
    from: 'TfL Zone 2',
    to: 'St Albans City',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(luToSac.startsAtLu, true);
  assert.equal(luToSac.winner.id, 'direct');
  assert.equal(luToSac.winner.luOriginBlocked, true);
  assert.equal(luToSac.digitalAlternative.daily, 26.2);
  assert.match(luToSac.practicalNote, /cannot sell or print National Rail tickets/);

  const luToSacDigital = evaluateJourney({
    from: 'TfL Zone 2',
    to: 'St Albans City',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
    digitalOnly: true,
  });
  assert.equal(luToSacDigital.options[0].digitalExcluded, true);
  assert.equal(luToSacDigital.options[2].digitalExcluded, true);
  assert.equal(luToSacDigital.winner.requiresPaper, false);
  assert.equal(luToSacDigital.winner.daily, 26.2);

  // Reverse direction (St Albans City -> TfL Zone 2): starts at NR station, so paper ticket is printable before boarding
  const sacToLu = evaluateJourney({
    from: 'St Albans City',
    to: 'TfL Zone 2',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(sacToLu.startsAtLu, false);
  assert.equal(sacToLu.endsAtLu, true);
  assert.equal(sacToLu.options[0].requiresPaper, true);
  assert.equal(sacToLu.options[0].luOriginBlocked, false);
  assert.ok(sacToLu.rules.some((r) => r.code === 'Paper Only'));
});

test('Advanced options: e-ticket / paper format filters, avoidShortStart, and step-free accessibility guidance', () => {
  // Every fare in FARES_DB has a valid ticketFulfilment and consistent eticketAllowed flag
  for (const f of FARES_DB) {
    assert.ok(['eticket', 'paper', 'payg'].includes(f.ticketFulfilment), `Unexpected ticketFulfilment on fare #${f.id}`);
    assert.equal(f.eticketAllowed, f.ticketFulfilment === 'eticket');
  }

  // E-ticket only: St Albans City -> TfL Zone 2 excludes paper-only U12 (£22.00), Travelcard (£29.10), and PAYG (£26.20)
  // leaving Split PAYG + Rail e-ticket (£26.20) as the e-ticket-compatible rail option
  const eticket = evaluateJourney({
    from: 'St Albans City',
    to: 'TfL Zone 2',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
    ticketFormat: 'eticket',
  });
  assert.equal(eticket.options[0].formatExcluded, true);
  assert.equal(eticket.options[2].formatExcluded, true);
  assert.equal(eticket.options[3].formatExcluded, true);
  assert.equal(eticket.winner.id, 'split');

  // Paper only: Watford Junction -> Euston excludes Contactless/Oyster PAYG (£14.40) and picks paper Off-Peak (£15.20)
  const paper = evaluateJourney({
    from: 'Watford Junction',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
    ticketFormat: 'paper',
  });
  assert.equal(paper.options[3].formatExcluded, true);
  assert.equal(paper.winner.id, 'direct');
  assert.equal(paper.winner.daily, 15.2);

  // avoidShortStart: Hemel Hempstead -> Euston Super Off-Peak disables MKC short-start (£18.90) -> picks direct £20.00
  const noShort = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
    avoidShortStart: true,
  });
  assert.equal(noShort.options[1].daily, null);
  assert.equal(noShort.winner.id, 'direct');
  assert.equal(noShort.winner.daily, 20.0);

  // stepFree: emits corridor-specific Step-Free rule card (Euston LU warning on WCML, level boarding on MML)
  const sfWcml = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
    stepFree: true,
  });
  const sfRule = sfWcml.rules.find((r) => r.code === 'Step-Free');
  assert.ok(sfRule);
  assert.match(sfRule.body, /Euston Underground is NOT step-free/);
  assert.match(sfRule.body, /Disabled Persons Railcard/);
});

test('Zone 1-2 only additional London travel applies £8.90 Z1–2 cap add-on and compares against Travelcard & PAYG', () => {
  const z12Opt = LONDON_ZONES_OPTIONS.find((z) => z.id === 'Zone 1-2 only');
  assert.ok(z12Opt, 'LONDON_ZONES_OPTIONS should include Zone 1-2 only');
  assert.equal(z12Opt.short, 'Z1–2');

  assert.equal(
    calcLondonAddon({ londonZones: 'Zone 1-2 only', lowOrder: 1, railcard: 'None', travelWindow: 'Weekday Off-Peak' }),
    8.9
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Zone 1-2 only', lowOrder: 1, railcard: 'None', travelWindow: 'Weekday Peak' }),
    8.9
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Zone 1-2 only', lowOrder: 1, railcard: '16-25 Railcard', travelWindow: 'Weekday Off-Peak' }),
    5.9
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Zone 1-2 only', lowOrder: 0, railcard: 'None', travelWindow: 'Weekday Off-Peak' }),
    0
  );

  // Hemel Hempstead -> London Euston, Adult Off-Peak Return, 1 day
  const baseNone = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  const res = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Zone 1-2 only',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });

  assert.equal(res.londonAddon, 8.9);
  assert.equal(res.options[0].daily, Math.round((baseNone.options[0].daily + 8.9) * 100) / 100);
  assert.match(res.options[0].ticket, /\+ TfL Z1–2 cap \(£8\.90\)/);
  // Day Travelcard (Z1-6, £26.40) beats Direct+Z1-2 cap, and Contactless PAYG (£25.60) beats both
  assert.ok(res.options[2].daily != null && res.options[2].daily > 0);
  assert.equal(res.options[3].daily, 25.6);
  assert.ok(res.options[2].daily < res.options[0].daily);
  assert.equal(res.winner.id, 'contactless');

  // Youth Railcard off-peak applies £5.90 Z1-2 Oyster off-peak cap add-on
  const youth = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'Zone 1-2 only',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(youth.londonAddon, 5.9);
  assert.match(youth.options[0].ticket, /\+ TfL Z1–2 cap \(£5\.90\)/);
  assert.match(youth.options[1].ticket, /\+ TfL Z1–2 cap \(£5\.90\)/);
});

test('Open Return (1 Month): JOURNEY_TYPES order, SVR/SOR/OPR pricing, railcards, Travelcard exclusion & PAYG 2-day comparison', () => {
  // 1. JOURNEY_TYPES order: Single, Return, Open Return
  assert.deepEqual(
    JOURNEY_TYPES.map((t) => t.short),
    ['Single', 'Return', 'Open Return']
  );
  assert.deepEqual(
    JOURNEY_TYPES.map((t) => t.id),
    ['Single (One-Way)', 'Return (Same Day)', 'Open Return (1 Month)']
  );
  assert.ok(OPEN_RETURN_FARES.length >= 10, 'Expected verified 2026 Open Return reference fares');
  for (const f of OPEN_RETURN_FARES) {
    assert.ok(['SVR', 'SOR', 'OPR'].includes(f.ticketCode), `Unexpected Open Return code on ${f.id}`);
    assert.equal(f.isOpenReturn, true);
  }

  // 2. MKC-EUS Super Off-Peak Return (OPR, Avanti £18.90 adult)
  const mkcAdult = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Open Return (1 Month)',
  });
  assert.equal(mkcAdult.options[0].daily, 18.9);
  assert.match(mkcAdult.options[0].ticket, /OPR/);
  assert.equal(mkcAdult.options[2].daily, null);
  assert.match(mkcAdult.options[2].notes, /same-day only/i);
  assert.match(mkcAdult.practicalNote, /1 calendar month/i);
  assert.ok(mkcAdult.rules.some((r) => r.code === 'Open Return'));

  const mkcYouth = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Open Return (1 Month)',
  });
  assert.equal(mkcYouth.options[0].daily, floorTo5p(18.9 * 0.666)); // £12.55

  // 3. Hemel Hempstead -> London Euston has no period return, so it is priced as two singles:
  //    Adult: 2 x £10.00, the same as Contactless PAYG on 2 separate days
  const hmlAdult = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Open Return (1 Month)',
  });
  assert.equal(hmlAdult.options[0].daily, 20);
  assert.match(hmlAdult.options[0].ticket, /Est\. Period Return/);
  assert.equal(hmlAdult.options[2].daily, null);
  assert.equal(hmlAdult.options[3].daily, 20.0);
  assert.match(hmlAdult.options[3].ticket, /2 separate days/);
  assert.equal(hmlAdult.winner.id, 'direct');

  //    Network Railcard: £20.00 -> £13.30 beats Contactless PAYG £20.00
  const hmlNet = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Open Return (1 Month)',
  });
  assert.equal(hmlNet.options[0].daily, floorTo5p(20 * 0.666)); // £13.30
  assert.equal(hmlNet.options[3].daily, 20.0);
  assert.equal(hmlNet.winner.id, 'direct');

  // 4. PAYG with Heavy London travel on Open Return: daily cap applies separately per direction day (2 x £25.60 = £51.20)
  //    and Day Travelcard remains excluded even when London Zones is Heavy
  const hmlHeavy = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Open Return (1 Month)',
  });
  assert.equal(hmlHeavy.options[2].daily, null);
  assert.match(hmlHeavy.options[2].notes, /same-day only/i);
  assert.equal(hmlHeavy.options[3].daily, 51.2);

  // 5. Fallback flow without verified Open Return (Tring -> London Euston) uses transparent Est. Period Return (2x single)
  const tringEst = evaluateJourney({
    from: 'Tring',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Open Return (1 Month)',
  });
  assert.equal(tringEst.options[0].daily, 22.2);
  assert.match(tringEst.options[0].ticket, /Est\. Period Return/);
  assert.equal(tringEst.options[2].daily, null);
});

test('TICK-P01-01: Senior & Disabled Persons Railcards apply Oyster off-peak daily caps and accurate Option 4 notes', () => {
  for (const railcard of ['Senior Railcard', 'Disabled Persons Railcard']) {
    // 1. Watford Junction -> London Euston (Weekday Off-Peak, Return): £16.05 dailyCap (vs £24.10 adult)
    const wfjNone = evaluateJourney({
      from: 'Watford Junction',
      to: 'London Euston',
      railcard,
      travelWindow: 'Weekday Off-Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(wfjNone.options[3].dailyCap, 16.05, `${railcard} WFJ off-peak cap`);
    assert.equal(wfjNone.options[3].daily, 9.55, `${railcard} WFJ PAYG return discounted`);
    assert.ok(wfjNone.options[3].notes.includes(railcard), `${railcard} WFJ note names active railcard`);
    assert.match(wfjNone.options[3].notes, /£16\.05 vs £24\.10 adult/);

    const wfjHeavy = evaluateJourney({
      from: 'Watford Junction',
      to: 'London Euston',
      railcard,
      travelWindow: 'Weekday Off-Peak',
      londonZones: 'Heavy (3+ trips / Daily Cap)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(wfjHeavy.options[3].dailyCap, 16.05);
    assert.equal(wfjHeavy.options[3].daily, 16.05);

    // East Croydon -> London Victoria (Weekday Off-Peak, Heavy): £10.15 dailyCap (vs £15.30 adult)
    const ecrHeavy = evaluateJourney({
      from: 'East Croydon',
      to: 'London Victoria',
      railcard,
      travelWindow: 'Weekday Off-Peak',
      londonZones: 'Heavy (3+ trips / Daily Cap)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(ecrHeavy.options[3].dailyCap, 10.15);
    assert.equal(ecrHeavy.options[3].daily, 10.15);
    assert.ok(ecrHeavy.options[3].notes.includes(railcard));

    // 2. Pure Tube (TfL Zone 2 -> London Euston, Weekday Off-Peak, Heavy): £5.90 cap & accurate note
    const z2TubeHeavy = evaluateJourney({
      from: 'TfL Zone 2',
      to: 'London Euston',
      railcard,
      travelWindow: 'Weekday Off-Peak',
      londonZones: 'Heavy (3+ trips / Daily Cap)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(z2TubeHeavy.options[3].dailyCap, 5.9, `${railcard} Z2 Pure Tube off-peak cap`);
    assert.equal(z2TubeHeavy.options[3].daily, 5.9);
    assert.ok(z2TubeHeavy.options[3].notes.includes(`linked ${railcard} Oyster off-peak discount applies`));
    assert.match(z2TubeHeavy.practicalNote, new RegExp(railcard));

    // Pure Tube with None (Terminus only): 2 x £2.05 = £4.10
    const z2TubeSingle = evaluateJourney({
      from: 'TfL Zone 2',
      to: 'London Euston',
      railcard,
      travelWindow: 'Weekday Off-Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(z2TubeSingle.options[3].dailyCap, 5.9);
    assert.equal(z2TubeSingle.options[3].daily, 4.1);

    // Weekday Peak does NOT apply Oyster off-peak cap
    const wfjPeak = evaluateJourney({
      from: 'Watford Junction',
      to: 'London Euston',
      railcard,
      travelWindow: 'Weekday Peak',
      londonZones: 'Heavy (3+ trips / Daily Cap)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    });
    assert.equal(wfjPeak.options[3].dailyCap, 32.3);
    assert.equal(wfjPeak.options[3].daily, 32.3);
  }

  // Pure Tube without Oyster discount railcard (or on Peak) must NOT claim 16-25/26-30 Oyster discount applies
  const z2Adult = evaluateJourney({
    from: 'TfL Zone 2',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z2Adult.options[3].dailyCap, 8.9);
  assert.match(z2Adult.options[3].notes, /no Railcard discount on Contactless/);
  assert.doesNotMatch(z2Adult.options[3].notes, /16–25\/26–30/);
});

test('TICK-P01-01: 16-17 Saver Oyster proxy behaviour and Zip Oyster guidance', () => {
  assert.equal(
    calcLondonAddon({ londonZones: 'Zone 1-2 only', lowOrder: 1, railcard: '16-17 Saver', travelWindow: 'Weekday Off-Peak' }),
    5.9
  );
  assert.equal(
    calcLondonAddon({ londonZones: 'Zone 1-2 only', lowOrder: 1, railcard: '16-17 Saver', travelWindow: 'Weekday Peak' }),
    8.9
  );

  const wfj1617 = evaluateJourney({
    from: 'Watford Junction',
    to: 'London Euston',
    railcard: '16-17 Saver',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wfj1617.options[3].dailyCap, 16.05);
  assert.equal(wfj1617.options[3].daily, 16.05);
  assert.match(wfj1617.options[3].notes, /16\+ Zip Oyster/);
  const saverRule = wfj1617.rules.find((r) => r.code === '16–17 Saver');
  assert.ok(saverRule);
  assert.match(saverRule.body, /16\+ Zip Oyster photocard/);

  const z21617 = evaluateJourney({
    from: 'TfL Zone 2',
    to: 'London Euston',
    railcard: '16-17 Saver',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z21617.options[3].dailyCap, 5.9);
  assert.equal(z21617.options[3].daily, 5.9);
  assert.match(z21617.options[3].notes, /16\+ Zip Oyster/);
});

test('TICK-P01-01: Zone 1-2 only vs Heavy (3+ trips / Daily Cap) add-on parity and Option 4 cap distinction', () => {
  for (const railcard of ['None', 'Senior Railcard', 'Disabled Persons Railcard']) {
    for (const travelWindow of ['Weekday Peak', 'Weekday Off-Peak']) {
      assert.equal(
        calcLondonAddon({ londonZones: 'Zone 1-2 only', lowOrder: 1, railcard, travelWindow }),
        calcLondonAddon({ londonZones: 'Heavy (3+ trips / Daily Cap)', lowOrder: 1, railcard, travelWindow }),
        `Addon parity for ${railcard} (${travelWindow})`
      );
    }
  }

  // On Watford Junction -> London Euston (Weekday Off-Peak, Senior Railcard):
  // Options 1 & 2 both receive the £5.90 Z1-2 add-on, whereas Option 4 distinguishes:
  // - Zone 1-2 only: £9.55 rail PAYG + £5.90 Z1-2 cap = £15.45 (< £16.05 outer cap)
  // - Heavy (3+ trips / Daily Cap): saturates outer dailyCap (£16.05)
  const wfjZ12 = evaluateJourney({
    from: 'Watford Junction',
    to: 'London Euston',
    railcard: 'Senior Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Zone 1-2 only',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  const wfjHeavy = evaluateJourney({
    from: 'Watford Junction',
    to: 'London Euston',
    railcard: 'Senior Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(wfjZ12.londonAddon, 5.9);
  assert.equal(wfjHeavy.londonAddon, 5.9);
  assert.equal(wfjZ12.options[0].daily, wfjHeavy.options[0].daily);
  assert.equal(wfjZ12.options[3].daily, 15.45);
  assert.equal(wfjHeavy.options[3].daily, 16.05);
  assert.equal(wfjZ12.options[3].dailyCap, 16.05);
  assert.equal(wfjHeavy.options[3].dailyCap, 16.05);
});

test('Smart Railcard Advisory: cheaper-without min fare warning, no-suggest when adult is cheaper, and suggest payback prompt', () => {
  // 1. Exact real-world case: SAC -> VIC, Weekday Super Off-Peak, Single (One-Way), 1 day, None (Terminus only)
  //    With Network Railcard: £13.00 (clamped to £13.00 weekday min fare) vs None: £11.40 -> cheaper without by £1.60!
  const sacVicRc = evaluateJourney({
    from: 'St Albans City',
    to: 'London Victoria',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  });
  assert.equal(sacVicRc.winner.weekly, 13.0);
  assert.equal(sacVicRc.railcardBreakeven, null);
  assert.ok(sacVicRc.railcardAdvice);
  assert.equal(sacVicRc.railcardAdvice.mode, 'cheaper-without');
  assert.equal(sacVicRc.railcardAdvice.adultPrice, 11.4);
  assert.equal(sacVicRc.railcardAdvice.railcardPrice, 13.0);
  assert.equal(sacVicRc.railcardAdvice.savingWithout, 1.6);
  assert.equal(sacVicRc.railcardAdvice.adultDaily, 11.4);
  assert.equal(sacVicRc.railcardAdvice.railcardDaily, 13.0);
  assert.match(sacVicRc.railcardAdvice.reason, /£13\.00 weekday minimum fare/);
  assert.match(sacVicRc.railcardAdvice.reason, /£11\.40/);

  // 2. Same route with railcard: 'None' -> does NOT suggest Network Railcard (adult £11.40 is already cheaper than £13.00)
  const sacVicNone = evaluateJourney({
    from: 'St Albans City',
    to: 'London Victoria',
    railcard: 'None',
    travelWindow: 'Weekday Super Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  });
  assert.equal(sacVicNone.winner.weekly, 11.4);
  assert.equal(sacVicNone.railcardBreakeven, null);
  assert.equal(sacVicNone.railcardAdvice, null);

  // 3. Weekday Peak with railcard: 'None' -> does NOT suggest Network Railcard (ineligible before 10:00 Mon-Fri)
  const hmlPeakNone = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(hmlPeakNone.railcardAdvice, null);

  // 4. HML -> EUS, Weekday Off-Peak, Return (Same Day), 1 day with railcard: 'None'
  //    Adult £20.00 vs Network Railcard £13.30 -> saves £6.70/day, £35 / £6.70 = 6 trips payback
  const hmlOffPeakNone = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(hmlOffPeakNone.railcardBreakeven, null);
  assert.ok(hmlOffPeakNone.railcardAdvice);
  assert.equal(hmlOffPeakNone.railcardAdvice.mode, 'suggest');
  assert.equal(hmlOffPeakNone.railcardAdvice.suggestedRailcard, 'Network Railcard');
  assert.equal(hmlOffPeakNone.railcardAdvice.annualCost, 35);
  assert.equal(hmlOffPeakNone.railcardAdvice.currentPrice, 20.0);
  assert.equal(hmlOffPeakNone.railcardAdvice.railcardPrice, 13.3);
  assert.equal(hmlOffPeakNone.railcardAdvice.savingPerDay, 6.7);
  assert.equal(hmlOffPeakNone.railcardAdvice.savingWeekly, 6.7);
  assert.equal(hmlOffPeakNone.railcardAdvice.tripsToPayBack, 6);

  // 5. Existing saving mode populates both railcardBreakeven and railcardAdvice.mode === 'saving'
  const hmlOffPeakRc = evaluateJourney({
    from: 'Hemel Hempstead',
    to: 'London Euston',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.ok(hmlOffPeakRc.railcardBreakeven);
  assert.ok(hmlOffPeakRc.railcardAdvice);
  assert.equal(hmlOffPeakRc.railcardAdvice.mode, 'saving');
  assert.equal(hmlOffPeakRc.railcardAdvice.tripsToPayBack, 6);
  assert.equal(hmlOffPeakRc.railcardAdvice.savingPerDay, 6.7);
});

test('Dual-zone TfL stations: zone candidates, cheapest pair and picker labels', async () => {
  await ensureTflZonesLoaded();
  assert.deepEqual(tflZoneCandidates('1/2'), [1, 2]);
  assert.deepEqual(tflZoneCandidates('3/Trams fare zone'), [3]);
  assert.deepEqual(tflZoneCandidates('6/7'), [6, 7]);
  assert.deepEqual(tflZoneCandidates('Trams fare zone'), []);

  // Andrew's list (Time Out / MyLondon) all match the official TfL feed
  const expected = {
    '1/2': ["Earl's Court", 'Vauxhall', 'Notting Hill Gate', 'Elephant & Castle', 'Kennington'],
    '2/3': ['East Putney', 'Clapham South', 'Stratford', 'North Greenwich', 'Turnham Green', 'Hampstead', 'Willesden Junction'],
    '3/4': ['Kew Gardens', 'South Wimbledon', 'Leytonstone', 'Bounds Green'],
    '5/6': ['Hatton Cross'],
    '6/7': ['Moor Park'],
  };
  for (const [zone, names] of Object.entries(expected)) {
    for (const n of names) assert.equal(getTflStationByName(n)?.zone, zone, n);
  }
  // ...and the feed has more boundary stations than the news lists, e.g. Hoxton and West Ham
  assert.equal(getTflStationByName('Hoxton')?.zone, '1/2');
  assert.equal(getTflStationByName('West Ham')?.zone, '2/3');
  assert.equal(getTflStationByName('West Brompton')?.zone, '2');

  assert.equal(tflPickZoneLabel('TfL Zone 1', "Earl's Court"), 'TfL Zone 1/2');
  assert.equal(tflPickZoneLabel('TfL Zone 5', 'Hatton Cross'), 'TfL Zone 5/6');
  assert.equal(tflPickZoneLabel('TfL Zone 2/3', 'East Putney'), 'TfL Zone 2/3');
  assert.equal(tflPickZoneLabel('TfL Zone 2', 'East Putney'), null); // name does not belong to that zone

  const hx = searchUnifiedStations('Hatton Cross')[0];
  assert.equal(hx.calcStation, 'TfL Zone 5');
  assert.equal(hx.badge, 'TfL Zone 5/6');
  assert.match(hx.meta, /cheapest of Zones 5\/6/);

  // Cheapest pair: Earl's Court (1/2) <-> East Putney (2/3) is Zone 2 only
  const pair = cheapestTflZonePair([1, 2], [2, 3], 'Weekday Peak');
  assert.deepEqual([pair.lo, pair.hi, pair.viaZone1], [2, 2, false]);
  assert.equal(pair.fare.peak, 2.3);
  // Earl's Court -> Zone 1 counts as Zone 1
  assert.deepEqual(cheapestTflZonePair([1, 2], [1], 'Weekday Peak').hi, 1);
  // Hatton Cross (5/6) -> Zone 6 is a single-zone (Zone 6) trip; Zone 4 -> Hatton Cross is Zones 4-5
  assert.deepEqual([cheapestTflZonePair([5, 6], [6], 'Weekday Peak').lo, cheapestTflZonePair([5, 6], [6], 'Weekday Peak').hi], [6, 6]);
  assert.deepEqual([cheapestTflZonePair([4], [5, 6], 'Weekday Off-Peak').lo, cheapestTflZonePair([4], [5, 6], 'Weekday Off-Peak').hi], [4, 5]);
  assert.equal(tflZonalFare(1, 4).peak, 4.8);
  assert.equal(tflZonalFare(3, 6).offPeak, 2.5); // 4 zones outside Zone 1
});

test('Dual-zone TfL stations: East Putney -> Earl\'s Court prices as Zone 2 -> Zone 2', async () => {
  await ensureTflZonesLoaded();
  const base = {
    railcard: 'None',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  };
  const peak = evaluateJourney({
    ...base,
    from: 'TfL Zone 2/3',
    fromTflName: 'East Putney',
    to: 'TfL Zone 1',
    toTflName: "Earl's Court",
    travelWindow: 'Weekday Peak',
  });
  assert.equal(peak.sameStation, false);
  assert.equal(peak.zonePayg, 4.6); // 2 * £2.30 Zone 2 only peak (was 2 * £3.60 Zones 1-2)
  assert.equal(peak.options[3].daily, 4.6);
  assert.equal(peak.options[3].weeklyCap, 33.5); // Zones 2-3 weekly cap
  assert.match(peak.practicalNote, /Zone 2 \(not via Zone 1\)/);

  const offPeakRc = evaluateJourney({
    ...base,
    from: 'TfL Zone 1',
    fromTflName: "Earl's Court",
    to: 'TfL Zone 2/3',
    toTflName: 'East Putney',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
  });
  assert.equal(offPeakRc.zonePayg, 2.9); // 2 * £1.45 (one third off £2.20, rounded down to 5p)

  // Without the TfL names the placeholder zones are used: Zone 1 <-> Zone 2/3 is a Zones 1-2 trip
  const generic = evaluateJourney({ ...base, from: 'TfL Zone 2/3', to: 'TfL Zone 1', travelWindow: 'Weekday Peak' });
  assert.equal(generic.zonePayg, 7.2);

  // Two different Zone 1 stations are a real journey; the same TfL station twice is not
  const z1 = evaluateJourney({
    ...base,
    from: 'TfL Zone 1',
    fromTflName: "Earl's Court",
    to: 'TfL Zone 1',
    toTflName: 'Kennington',
    travelWindow: 'Weekday Peak',
  });
  assert.equal(z1.sameStation, false);
  assert.equal(z1.zonePayg, 4.6); // both 1/2: Zone 2 only beats Zone 1 (£2.30 vs £3.10)
  const same = evaluateJourney({
    ...base,
    from: 'TfL Zone 1',
    fromTflName: "Earl's Court",
    to: 'TfL Zone 1',
    toTflName: "Earl's Court",
    travelWindow: 'Weekday Peak',
  });
  assert.equal(same.sameStation, true);

  // Hatton Cross (5/6) <-> Moor Park (6/7, Zone 7 outside the model) is a Zone 6 only trip
  const hxMp = evaluateJourney({
    ...base,
    from: 'TfL Zone 5',
    fromTflName: 'Hatton Cross',
    to: 'TfL Zone 6',
    toTflName: 'Moor Park',
    travelWindow: 'Weekday Peak',
  });
  assert.equal(hxMp.zonePayg, 4.6);

  // Boundary stations heading for a main-line terminus still use their inner zone (cheapest to Zone 1)
  const ecToEus = evaluateJourney({ ...base, from: 'TfL Zone 1', fromTflName: "Earl's Court", to: 'London Euston', travelWindow: 'Weekday Peak' });
  assert.equal(ecToEus.zonePayg, 6.2);
});

test('TICK-P02-02: calcWeeklyCurve applies BML thameslinkOnly seasons and forwards opts.month', () => {
  const btnBase = {
    from: 'Brighton',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  };

  // Brighton -> London Bridge uses Thameslink-only season fares (£130.10 / £48.13)
  const lbgEval = evaluateJourney({ ...btnBase, to: 'London Bridge' });
  const lbgCurve = calcWeeklyCurve({ ...btnBase, to: 'London Bridge' });
  assert.equal(lbgCurve.sevenDaySeason, lbgEval.seasonComparison.sevenDay.weekly);
  assert.equal(lbgCurve.sevenDaySeason, 130.1);
  assert.equal(lbgCurve.flexiPerDay, lbgEval.seasonComparison.flexi.perDay);
  assert.equal(lbgCurve.flexiPerDay, 48.13);
  assert.deepEqual(lbgCurve.sevenDaySeries, [130.1, 130.1, 130.1, 130.1, 130.1]);
  assert.deepEqual(lbgCurve.flexiWeekly, [48.13, 96.26, 144.39, 192.52, 240.65]);

  // Brighton -> London Victoria uses standard Any Permitted season fares (£142.00 / £54.53)
  const vicEval = evaluateJourney({ ...btnBase, to: 'London Victoria' });
  const vicCurve = calcWeeklyCurve({ ...btnBase, to: 'London Victoria' });
  assert.equal(vicCurve.sevenDaySeason, vicEval.seasonComparison.sevenDay.weekly);
  assert.equal(vicCurve.sevenDaySeason, 142.0);
  assert.equal(vicCurve.flexiPerDay, vicEval.seasonComparison.flexi.perDay);
  assert.equal(vicCurve.flexiPerDay, 54.53);

  // resolveSeasonData helper directly
  const btn = resolveStation('Brighton');
  assert.equal(resolveSeasonData(btn, resolveStation('London Bridge')).sevenDay, 130.1);
  assert.equal(resolveSeasonData(btn, resolveStation('London Bridge')).operator, 'Thameslink Only');
  assert.equal(resolveSeasonData(btn, resolveStation('London Victoria')).sevenDay, 142.0);
  assert.equal(resolveSeasonData(null, null), null);

  // calcWeeklyCurve(input, { month: 7 }) forwards month for 16-25 July/August £12 peak minimum-fare exemption
  const hrwInput = {
    from: 'Harrow & Wealdstone',
    to: 'London Euston',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  };
  const marEval = evaluateJourney(hrwInput, { month: 3 });
  const julEval = evaluateJourney(hrwInput, { month: 7 });
  const marCurve = calcWeeklyCurve(hrwInput, { month: 3 });
  const julCurve = calcWeeklyCurve(hrwInput, { month: 7 });

  assert.equal(marEval.options[0].daily, 12.0);
  assert.equal(julEval.options[0].daily, 9.3);
  assert.deepEqual(
    marCurve.series.find((s) => s.name === 'Direct Rail').values,
    [12.0, 24.0, 36.0, 48.0, 60.0]
  );
  assert.deepEqual(
    julCurve.series.find((s) => s.name === 'Direct Rail').values,
    [9.3, 18.6, 27.9, 37.2, 46.5]
  );
});

test('TICK-P02-02: MML/BML short-starts emit NRCoT 16.1/16.2 without MKC wording; WCML MKC keeps KM/MK guidance', () => {
  const offPeakBase = {
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  };

  // MML Zone short-start: Luton Airport Parkway -> TfL Zone 2 via Luton (PX)
  const ltnZ2 = evaluateJourney({ ...offPeakBase, from: 'Luton Airport Parkway', to: 'TfL Zone 2' });
  assert.equal(ltnZ2.winner.id, 'split');
  const ltnZ2R162 = ltnZ2.rules.find((r) => r.code === 'NRCoT 16.2');
  const ltnZ2R161 = ltnZ2.rules.find((r) => r.code === 'NRCoT 16.1');
  assert.ok(ltnZ2R162, 'Expected NRCoT 16.2 rule card on MML zone short-start');
  assert.ok(ltnZ2R161, 'Expected NRCoT 16.1 rule card on MML zone short-start');
  assert.match(ltnZ2R162.body, /TfL Zone 2–Luton/);
  assert.match(ltnZ2R162.body, /PX/);
  assert.doesNotMatch(ltnZ2R162.body, /MKC|KM\s*\/\s*MK/);
  assert.doesNotMatch(ltnZ2.practicalNote, /MKC|KM\s*\/\s*MK/);

  // MML Point-to-point short-start: Luton Airport Parkway -> London St Pancras via Luton (PX)
  const ltnStp = evaluateJourney({ ...offPeakBase, from: 'Luton Airport Parkway', to: 'London St Pancras' });
  assert.equal(ltnStp.winner.id, 'split');
  const ltnStpR162 = ltnStp.rules.find((r) => r.code === 'NRCoT 16.2');
  const ltnStpR161 = ltnStp.rules.find((r) => r.code === 'NRCoT 16.1');
  assert.ok(ltnStpR162, 'Expected NRCoT 16.2 rule card on MML short-start');
  assert.ok(ltnStpR161, 'Expected NRCoT 16.1 rule card on MML short-start');
  assert.match(ltnStpR162.body, /Luton–London St Pancras/);
  assert.match(ltnStpR162.body, /PX/);
  assert.doesNotMatch(ltnStpR162.body, /MKC|KM\s*\/\s*MK/);
  assert.match(ltnStp.practicalNote, /Luton–London St Pancras/);
  assert.match(ltnStp.practicalNote, /PX/);
  assert.doesNotMatch(ltnStp.practicalNote, /MKC|KM\s*\/\s*MK/);

  // BML Finish Short: Brighton -> Three Bridges on the cheaper Brighton–Gatwick Airport ticket
  const btnTbd = evaluateJourney({ ...offPeakBase, from: 'Brighton', to: 'Three Bridges', travelWindow: 'Weekday Peak' });
  assert.equal(btnTbd.winner.id, 'split');
  const btnTbdR162 = btnTbd.rules.find((r) => r.code === 'NRCoT 16.2');
  assert.ok(btnTbdR162);
  assert.ok(btnTbd.rules.find((r) => r.code === 'NRCoT 16.1'));
  assert.match(btnTbdR162.body, /Brighton–Gatwick Airport/);
  assert.doesNotMatch(btnTbdR162.body, /MKC|KM\s*\/\s*MK/);
  assert.doesNotMatch(btnTbd.practicalNote, /MKC|KM\s*\/\s*MK/);

  // WCML MKC short-start continues to include MKC OPR / KM / MK guidance
  const hmlEus = evaluateJourney({
    ...offPeakBase,
    from: 'Hemel Hempstead',
    to: 'London Euston',
    travelWindow: 'Weekday Super Off-Peak',
  });
  assert.equal(hmlEus.winner.id, 'split');
  const hmlR162 = hmlEus.rules.find((r) => r.code === 'NRCoT 16.2');
  const hmlR161 = hmlEus.rules.find((r) => r.code === 'NRCoT 16.1');
  assert.ok(hmlR162);
  assert.ok(hmlR161);
  assert.match(hmlR162.body, /MKC–EUS LNR Super Off-Peak \(OPR \/ KM \/ MK\)/);
  assert.match(hmlEus.practicalNote, /MKC LNR Super Off-Peak KM\/MK/);
});

test('TICK-P02-03: Luton Airport Parkway -> TfL Zone 2 Off-Peak Single uses explicit £21.70 SDS fare without half-return fallback', () => {
  const res = evaluateJourney({
    from: 'Luton Airport Parkway',
    to: 'TfL Zone 2',
    railcard: 'None',
    travelWindow: 'Weekday Off-Peak',
    londonZones: 'Zone 1-2 only',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  });
  assert.equal(res.options[0].daily, 21.7);
  assert.equal(res.options[0].fare.usesExplicitSingle, true);
  assert.equal(res.singleLegWarning, false);
});

test('TICK-P04-02: Monthly (3.84x) & Annual (40x) season equivalents and BML thameslinkOnly propagation', () => {
  for (const s of SEASON_FARES) {
    const terminus = ROUTE_META[s.route]?.defaultTerminal;
    assert.ok(terminus, `Missing defaultTerminal for ${s.route}`);
    const res = evaluateJourney({
      from: s.station,
      to: terminus,
      railcard: 'None',
      travelWindow: 'Weekday Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '5+ days',
      journeyType: 'Return (Same Day)',
    });
    const sc = res.seasonComparison;
    assert.ok(sc, `Expected seasonComparison for ${s.station}`);
    const expectedMonthlyPrice = round2(s.sevenDay * 3.84);
    const expectedMonthlyWeekly = round2((s.sevenDay * 3.84) / (52 / 12));
    const expectedAnnualPrice = round2(s.sevenDay * 40);
    const expectedAnnualWeekly = round2((s.sevenDay * 40) / 52);

    assert.equal(sc.monthly.price, expectedMonthlyPrice, `${s.crs} monthly.price`);
    assert.equal(sc.monthly.weeklyEquiv, expectedMonthlyWeekly, `${s.crs} monthly.weeklyEquiv`);
    assert.equal(sc.monthly.dailyEquiv, round2(expectedMonthlyWeekly / 5), `${s.crs} monthly.dailyEquiv`);
    assert.equal(sc.annual.price, expectedAnnualPrice, `${s.crs} annual.price`);
    assert.equal(sc.annual.weeklyEquiv, expectedAnnualWeekly, `${s.crs} annual.weeklyEquiv`);
    assert.equal(sc.annual.dailyEquiv, round2(expectedAnnualWeekly / 5), `${s.crs} annual.dailyEquiv`);
    assert.equal(sc.annual.goldCardEligible, true, `${s.crs} annual.goldCardEligible`);
  }

  // Spot check MKC 5+ days Peak (backward-compatible bestSeason + new monthly/annual)
  const mkc5d = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(mkc5d.seasonComparison.monthly.price, 656.26);
  assert.equal(mkc5d.seasonComparison.monthly.weeklyEquiv, 151.44);
  assert.equal(mkc5d.seasonComparison.monthly.dailyEquiv, 30.29);
  assert.equal(mkc5d.seasonComparison.annual.price, 6836.0);
  assert.equal(mkc5d.seasonComparison.annual.weeklyEquiv, 131.46);
  assert.equal(mkc5d.seasonComparison.annual.dailyEquiv, 26.29);
  assert.equal(mkc5d.seasonComparison.annual.goldCardEligible, true);
  assert.equal(mkc5d.seasonComparison.bestSeason.type, 'sevenDay');

  // BML thameslinkOnly propagation: Brighton -> London Bridge vs Brighton -> London Victoria
  const btnLbg = evaluateJourney({
    from: 'Brighton',
    to: 'London Bridge',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(btnLbg.seasonComparison.operator, 'Thameslink Only');
  assert.equal(btnLbg.seasonComparison.sevenDay.weekly, 130.1);
  assert.equal(btnLbg.seasonComparison.monthly.price, 499.58);
  assert.equal(btnLbg.seasonComparison.monthly.weeklyEquiv, 115.29);
  assert.equal(btnLbg.seasonComparison.monthly.dailyEquiv, 23.06);
  assert.equal(btnLbg.seasonComparison.monthly.label, 'Monthly Season (Thameslink Only)');
  assert.equal(btnLbg.seasonComparison.annual.price, 5204.0);
  assert.equal(btnLbg.seasonComparison.annual.weeklyEquiv, 100.08);
  assert.equal(btnLbg.seasonComparison.annual.dailyEquiv, 20.02);
  assert.equal(btnLbg.seasonComparison.annual.goldCardEligible, true);
  assert.equal(btnLbg.seasonComparison.annual.label, 'Annual Season (Thameslink Only)');

  const btnVic = evaluateJourney({
    from: 'Brighton',
    to: 'London Victoria',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(btnVic.seasonComparison.operator, 'Any Permitted');
  assert.equal(btnVic.seasonComparison.monthly.price, 545.28);
  assert.equal(btnVic.seasonComparison.monthly.weeklyEquiv, 125.83);
  assert.equal(btnVic.seasonComparison.annual.price, 5680.0);
  assert.equal(btnVic.seasonComparison.annual.weeklyEquiv, 109.23);
});

test('TICK-P04-02: Advance fare guidance link present on eligible long-distance flows and suppressed elsewhere', () => {
  const base = {
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Single (One-Way)',
  };

  for (const [from, to] of [
    ['Peterborough', "London King's Cross"],
    ['Milton Keynes Central', 'London Euston'],
    ['Brighton', 'London Victoria'],
    ['Basingstoke', 'London Waterloo'],
    ['Reading', 'London Waterloo'],
    ['Three Bridges', 'London Victoria'],
  ]) {
    const res = evaluateJourney({ ...base, from, to });
    assert.ok(res.links[0].url.startsWith('https://www.brfares.com/!fares'), `links[0] preserved for ${from}`);
    const advLink = res.links.find((l) => /Advance fare guidance/i.test(l.label));
    assert.ok(advLink, `Expected Advance fare guidance link for ${from} -> ${to}`);
    assert.equal(
      advLink.url,
      'https://www.nationalrail.co.uk/tickets-railcards-and-offers/ticket-types/advance-tickets/'
    );
  }

  // Non-fastTocStops contactless inner flow, pure Tube, walking egg, and mismatch should not include Advance guidance
  for (const [from, to] of [
    ['Hemel Hempstead', 'London Euston'],
    ['TfL Zone 1', 'London Euston'],
    ['London St Pancras', "London King's Cross"],
    ['Basingstoke', 'Guildford'],
  ]) {
    const res = evaluateJourney({ ...base, from, to });
    const advLink = res.links.find((l) => /Advance fare guidance/i.test(l.label));
    assert.equal(advLink, undefined, `Did not expect Advance fare guidance link for ${from} -> ${to}`);
  }
});

test('TICK-P04-02: renderSeasonCallout renders 7-Day, Flexi, Monthly, Annual, and Gold Card note', () => {
  const el = { hidden: true, innerHTML: '' };
  const mkc5d = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '5+ days',
    journeyType: 'Return (Same Day)',
  });
  renderSeasonCallout(el, mkc5d);
  assert.equal(el.hidden, false);
  assert.match(el.innerHTML, /7-Day Season/);
  assert.match(el.innerHTML, /Flexi Season \(8-in-28/);
  assert.match(el.innerHTML, /Monthly Season/);
  assert.match(el.innerHTML, /£656\.26/);
  assert.match(el.innerHTML, /Annual Season/);
  assert.match(el.innerHTML, /£6836\.00/);
  assert.match(el.innerHTML, /Gold Card/);

  const mkc1d = evaluateJourney({
    from: 'Milton Keynes Central',
    to: 'London Euston',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  renderSeasonCallout(el, mkc1d);
  assert.equal(el.hidden, true);
  assert.equal(el.innerHTML, '');
});

test('TICK-P04-01: Multi-corridor Zones 1-2 Tube/DLR (NLC 0790) fares carry explicit singles, valid codes, and paper fulfilment', () => {
  // All 31 appended U12 rows (IDs 394..424) use paper fulfilment and explicit singleFare; GWML/GEML/SEML rows follow them
  const appendedU12 = FARES_DB.slice(393, 424);
  assert.equal(appendedU12.length, 31);
  for (const fare of appendedU12) {
    assert.equal(fare.origin, 'TfL Zone 2');
    assert.equal(fare.ticketFulfilment, 'paper', `Expected paper fulfilment on ${fare.destination} ${fare.ticketType}`);
    assert.equal(fare.eticketAllowed, false, `Expected eticketAllowed=false on ${fare.destination} ${fare.ticketType}`);
    assert.ok(fare.singleFare != null && fare.singleFare > 0 && fare.singleFare <= fare.baseAdultFare, `Invalid singleFare on ${fare.destination}`);
    if (fare.travelWindow === 'Off-Peak') {
      assert.ok(['px', 'b1', 'c0', 'us'].includes(fare.validityCode), `Unexpected validityCode '${fare.validityCode}' on ${fare.destination}`);
    } else {
      assert.equal(fare.validityCode, '');
    }
  }

  // Targeted FARES_DB row spot checks across WCML, ECML, BML, SWML, WRL
  const expectedRows = [
    { route: 'WCML', dest: 'Watford Junction', win: 'Anytime', ret: 31.6, single: 17.3, code: '' },
    { route: 'WCML', dest: 'Hemel Hempstead', win: 'Off-Peak', ret: 27.0, single: 13.5, code: 'px' },
    { route: 'ECML', dest: 'Potters Bar', win: 'Off-Peak', ret: 19.7, single: 14.1, code: 'b1' },
    { route: 'ECML', dest: 'Stevenage', win: 'Off-Peak', ret: 27.1, single: 13.5, code: 'px' },
    { route: 'BML', dest: 'Redhill', win: 'Off-Peak', ret: 22.2, single: 16.9, code: 'c0' },
    { route: 'BML', dest: 'Gatwick Airport', win: 'Off-Peak', ret: 28.5, single: 24.8, code: 'c0' },
    { route: 'SWML', dest: 'Woking', win: 'Off-Peak', ret: 30.6, single: 18.7, code: 'us' },
    { route: 'WRL', dest: 'Staines', win: 'Off-Peak', ret: 20.6, single: 10.3, code: 'px' },
    { route: 'WRL', dest: 'Reading', win: 'Off-Peak', ret: 32.1, single: 26.6, code: 'us' },
  ];
  for (const exp of expectedRows) {
    const row = appendedU12.find((f) => f.route === exp.route && f.destination === exp.dest && f.travelWindow === exp.win);
    assert.ok(row, `Missing U12 row for ${exp.route} ${exp.dest} ${exp.win}`);
    assert.equal(row.baseAdultFare, exp.ret);
    assert.equal(row.singleFare, exp.single);
    assert.equal(row.validityCode, exp.code);
    assert.equal(row.ticketFulfilment, 'paper');
  }

  // End-to-end evaluateJourney checks across all 5 corridors (Return + Single)
  const baseInput = {
    to: 'TfL Zone 2',
    railcard: 'None',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
  };
  const evalCases = [
    { from: 'Watford Junction', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)', daily: 31.6, singleFare: 17.3, code: '', explicitSingle: false },
    { from: 'Watford Junction', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)', daily: 17.3, singleFare: 17.3, code: '', explicitSingle: true },
    { from: 'Hemel Hempstead', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)', daily: 35.0, singleFare: 17.5, code: '', explicitSingle: false },
    { from: 'Hemel Hempstead', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)', daily: 17.5, singleFare: 17.5, code: '', explicitSingle: true },
    { from: 'Potters Bar', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)', daily: 19.7, singleFare: 14.1, code: 'b1', explicitSingle: false },
    { from: 'Potters Bar', travelWindow: 'Weekday Off-Peak', journeyType: 'Single (One-Way)', daily: 14.1, singleFare: 14.1, code: 'b1', explicitSingle: true },
    { from: 'Stevenage', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)', daily: 27.1, singleFare: 13.5, code: 'px', explicitSingle: false },
    { from: 'Stevenage', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)', daily: 17.9, singleFare: 17.9, code: '', explicitSingle: true },
    { from: 'Redhill', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)', daily: 22.2, singleFare: 16.9, code: 'c0', explicitSingle: false },
    { from: 'Redhill', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)', daily: 16.9, singleFare: 16.9, code: '', explicitSingle: true },
    { from: 'Gatwick Airport', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)', daily: 28.5, singleFare: 24.8, code: 'c0', explicitSingle: false },
    { from: 'Gatwick Airport', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)', daily: 24.8, singleFare: 24.8, code: '', explicitSingle: true },
    { from: 'Woking', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)', daily: 30.6, singleFare: 18.7, code: 'us', explicitSingle: false },
    { from: 'Woking', travelWindow: 'Weekday Off-Peak', journeyType: 'Single (One-Way)', daily: 18.7, singleFare: 18.7, code: 'us', explicitSingle: true },
    { from: 'Staines', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)', daily: 20.6, singleFare: 10.3, code: 'px', explicitSingle: false },
    { from: 'Staines', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)', daily: 14.4, singleFare: 14.4, code: '', explicitSingle: true },
    { from: 'Reading', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)', daily: 32.1, singleFare: 26.6, code: 'us', explicitSingle: false },
    { from: 'Reading', travelWindow: 'Weekday Peak', journeyType: 'Single (One-Way)', daily: 26.6, singleFare: 26.6, code: '', explicitSingle: true },
  ];
  for (const c of evalCases) {
    const res = evaluateJourney({ ...baseInput, from: c.from, travelWindow: c.travelWindow, journeyType: c.journeyType });
    const direct = res.options[0];
    assert.equal(direct.daily, c.daily, `${c.from} ${c.travelWindow} ${c.journeyType} daily`);
    assert.equal(direct.fare.singleFare, c.singleFare, `${c.from} ${c.travelWindow} ${c.journeyType} singleFare`);
    assert.equal(direct.fare.validityCode, c.code, `${c.from} ${c.travelWindow} ${c.journeyType} validityCode`);
    assert.equal(direct.fare.ticketFulfilment, 'paper', `${c.from} ${c.travelWindow} ${c.journeyType} paper`);
    assert.equal(direct.fare.usesExplicitSingle, c.explicitSingle, `${c.from} ${c.travelWindow} ${c.journeyType} explicitSingle`);
  }
});


test('GWML / GEML / SEML / HS1: every non-terminus station has Anytime and off-peak fares to its London terminus and the right caps', () => {
  const corridors = [
    { routes: ['GWML'], terminals: ['London Paddington'], count: 8 },
    { routes: ['GEML'], terminals: ['London Liverpool Street'], count: 6 },
    { routes: ['SEML'], terminals: ['London Charing Cross', 'London Bridge'], count: 5 },
    { routes: ['HS1'], terminals: ['London St Pancras'], count: 2 },
  ];
  for (const { routes, terminals, count } of corridors) {
    const stns = STATIONS.filter((s) => s.order >= 2 && s.route !== 'CROSS' && routes.some((r) => [s.route, ...(s.alsoRoutes || [])].includes(r)));
    assert.equal(stns.length, count, `${routes[0]} station count`);
    for (const stn of stns) {
      const direct = FARES_DB.filter((f) => f.route === routes[0] && !f.includesTravelcard && (f.origin === stn.name || f.destination === stn.name) && f.lowOrder === 1);
      assert.ok(direct.some((f) => f.travelWindow === 'Anytime' && f.operator !== 'PAYG'), `Missing Anytime fare for ${stn.name}`);
      assert.ok(direct.some((f) => f.travelWindow === 'Off-Peak' || f.travelWindow === 'Super Off-Peak'), `Missing off-peak fare for ${stn.name}`);
      assert.ok(direct.every((f) => terminals.includes(f.destination)), `Unexpected London end for ${stn.name}`);
      if (stn.contactlessValid) assert.ok(stn.paygWeeklyCap > 0, `Missing PAYG cap for ${stn.name}`);
      else assert.equal(stn.paygWeeklyCap, null);
    }
  }
});

test('GWML: Reading resolves to GWML for Paddington and WRL for Waterloo; Paddington pairs with other lines as a Zone 1 trip', () => {
  const pad = evaluateJourney({ ...base, from: 'Reading', to: 'London Paddington' });
  assert.equal(pad.route, 'GWML');
  assert.equal(pad.options[0].daily, 29.4);
  assert.equal(pad.corridor.contactlessLastOrder, 9);
  assert.equal(pad.corridor.oysterLastOrder, 3);

  const wat = evaluateJourney({ ...base, from: 'Reading', to: 'London Waterloo' });
  assert.equal(wat.route, 'WRL');
  assert.equal(wat.options[0].daily, 25.1);

  const hml = evaluateJourney({ ...base, from: 'London Paddington', to: 'Hemel Hempstead' });
  assert.equal(hml.route, 'WCML');
  assert.equal(hml.fromStn.name, 'TfL Zone 1');

  assert.equal(normalizeStationId('NR:Paddington'), 'London Paddington');
  assert.equal(normalizeStationId('NR:Ealing Broadway'), 'Ealing Broadway');

  // Twyford: not via Reading beats via Reading; Slough peak PAYG info fares are 2 x £10.80
  const twy = evaluateJourney({ ...base, from: 'Twyford', to: 'London Paddington', travelWindow: 'Weekday Peak' });
  assert.equal(twy.options[0].daily, 36.2);
  assert.equal(twy.options[0].operator, 'Not via Reading');
  const slo = evaluateJourney({ ...base, from: 'Slough', to: 'London Paddington', travelWindow: 'Weekday Peak' });
  assert.equal(slo.options[0].daily, 21.5);
  assert.equal(slo.options[3].daily, 21.6);
  const oxf = evaluateJourney({ ...base, from: 'Oxford', to: 'London Paddington', daysLabel: '5+ days', travelWindow: 'Weekday Peak' });
  assert.equal(oxf.options[3].daily, null);
  assert.equal(oxf.seasonComparison.sevenDay.weekly, 171.1);
});

test('GEML: Shenfield has Oyster and contactless caps, Colchester has neither, and Liverpool Street falls back to Zone 1', () => {
  const snf = STATIONS.find((s) => s.name === 'Shenfield');
  assert.ok(snf.oysterValid && snf.contactlessValid);
  assert.equal(snf.paygWeeklyCap, 138.9);
  const col = STATIONS.find((s) => s.name === 'Colchester');
  assert.ok(!col.oysterValid && !col.contactlessValid);
  assert.equal(ROUTE_META.GEML.oysterLastOrder, 3);

  const res = evaluateJourney({ ...base, from: 'Colchester', to: 'London Liverpool Street', travelWindow: 'Weekday Peak' });
  assert.equal(res.route, 'GEML');
  assert.equal(res.options[0].daily, 70.3);
  assert.equal(res.options[3].daily, null);

  const hml = evaluateJourney({ ...base, from: 'London Liverpool Street', to: 'Hemel Hempstead' });
  assert.equal(hml.fromStn.name, 'TfL Zone 1');
  assert.equal(normalizeStationId('NR:Liverpool Street'), 'London Liverpool Street');
});

test('SEML / HS1: Not Valid on HS1 undercuts Plus High Speed, terminals are priced separately, and Charing Cross falls back to Zone 1', () => {
  const chx = evaluateJourney({ ...base, from: 'Ashford International', to: 'London Charing Cross', travelWindow: 'Weekday Peak' });
  assert.equal(chx.route, 'SEML');
  assert.equal(chx.options[0].daily, 75.6);
  assert.equal(chx.options[0].operator, 'Not Valid on HS1');

  const stp = evaluateJourney({ ...base, from: 'Ashford International', to: 'London St Pancras', travelWindow: 'Weekday Peak' });
  assert.equal(stp.route, 'HS1');
  const plus = FARES_DB.find((f) => f.route === 'HS1' && f.origin === 'Ashford International' && f.operator === 'Plus High Speed' && f.ticketType.startsWith('Anytime Day Return'));
  const classic = FARES_DB.find((f) => f.route === 'HS1' && f.origin === 'Ashford International' && f.operator === 'Not Valid on HS1' && f.ticketType.startsWith('Anytime Day Return'));
  assert.equal(plus.baseAdultFare, 90.5);
  assert.ok(classic.baseAdultFare < plus.baseAdultFare);

  const ebb = evaluateJourney({ ...base, from: 'Ebbsfleet International', to: 'London St Pancras', travelWindow: 'Weekday Peak' });
  assert.equal(ebb.route, 'HS1');
  assert.equal(ebb.options[0].daily, 44.2);

  // Sevenoaks: Charing Cross and London Bridge are priced separately; via Redhill only reaches London Bridge from Tonbridge
  const tonLbg = evaluateJourney({ ...base, from: 'Tonbridge', to: 'London Bridge' });
  assert.equal(tonLbg.options[0].operator, 'Via Redhill');
  const tonChx = evaluateJourney({ ...base, from: 'Tonbridge', to: 'London Charing Cross' });
  assert.equal(tonChx.options[0].operator, 'Not Valid on HS1');

  const sev = STATIONS.find((s) => s.name === 'Sevenoaks');
  assert.ok(sev.contactlessValid && !sev.oysterValid);
  const orp = STATIONS.find((s) => s.name === 'Orpington');
  assert.ok(orp.oysterValid && orp.contactlessValid);

  const hml = evaluateJourney({ ...base, from: 'London Charing Cross', to: 'Hemel Hempstead' });
  assert.equal(hml.fromStn.name, 'TfL Zone 1');
  assert.equal(normalizeStationId('NR:Charing Cross'), 'London Charing Cross');
});

test('Station-to-station fares: Kings Langley to Watford Junction prices the direct return, not the London cap', () => {
  const res = evaluateJourney({ ...base, from: 'Kings Langley', to: 'Watford Junction' });
  assert.equal(res.route, 'WCML');
  assert.equal(res.winner.id, 'direct');
  assert.equal(res.options[0].daily, 5.6);

  const single = evaluateJourney({ ...base, from: 'Kings Langley', to: 'Watford Junction', journeyType: 'Single (One-Way)' });
  assert.equal(single.options[0].daily, 2.8);
});

test('Station-to-station and through rows all carry a one-way price no dearer than the return', () => {
  // Rows 590-1592 are the station-to-station and through rows; the Lumo terminus rows follow them
  const added = FARES_DB.slice(589, 1592);
  assert.equal(added.length, 1003);
  for (const f of added) {
    assert.ok(f.lowOrder >= 2, `Fare #${f.id} touches a London terminus`);
    assert.ok(!f.includesTravelcard && f.operator !== 'PAYG');
    assert.ok(f.singleFare > 0 && f.singleFare <= f.baseAdultFare, `Bad single on fare #${f.id}`);
  }
});

test('XR: Elizabeth line through fares match on exact pairs and stop at the Elizabeth line ends', () => {
  const res = evaluateJourney({ ...base, from: 'Reading', to: 'Shenfield' });
  assert.equal(res.route, 'XR');
  assert.equal(res.options[0].daily, 40.4);
  assert.equal(res.options[1].daily, null);
  assert.equal(res.options[2].daily, null);
  assert.deepEqual(
    res.corridor.stations.map((s) => s.crs),
    ['RDG', 'TWY', 'MAI', 'SLO', 'HAY', 'EAL', 'PAD', 'LST', 'RMF', 'SNF']
  );

  const reverse = evaluateJourney({ ...base, from: 'Romford', to: 'Slough' });
  assert.equal(reverse.route, 'XR');
  assert.equal(reverse.options[0].daily, 19.5);
  assert.deepEqual(reverse.corridor.stations.map((s) => s.crs), ['RMF', 'LST', 'PAD', 'EAL', 'HAY', 'SLO']);

  // Didcot is not on the Elizabeth line
  assert.equal(evaluateJourney({ ...base, from: 'Didcot Parkway', to: 'Shenfield' }).route, 'MISMATCH');
});

test('TICK-P09-11: Northampton to Birmingham are in the calculator, priced from the fares feed', () => {
  const bhm = evaluateJourney({ ...base, from: 'Birmingham New Street', to: 'London Euston' });
  assert.equal(bhm.route, 'WCML');
  assert.equal(bhm.options[0].daily, 43.9); // LNR & WMR only Off-Peak Return (SVR)
  const nmp = evaluateJourney({ ...base, from: 'Northampton', to: 'Milton Keynes Central' });
  assert.ok(nmp.options[0].daily > 0);
  // The Network Railcard area ends at Long Buckby
  const rugNet = evaluateJourney({ ...base, from: 'Rugby', to: 'London Euston', railcard: 'Network Railcard' });
  assert.equal(rugNet.options[0].daily, 43.9);
  const nmpNet = evaluateJourney({ ...base, from: 'Northampton', to: 'London Euston', railcard: 'Network Railcard' });
  assert.ok(nmpNet.options[0].daily < 42.0);
});

test('TICK-P13-08: EAL -> LST resolves as XR with zone-estimate PAYG; RDG -> LST stays priced; STP -> NR:Farringdon stays Z1', async () => {
  await ensureTflZonesLoaded();

  const ealLstPeak = evaluateJourney({ ...base, from: 'Ealing Broadway', to: 'London Liverpool Street', travelWindow: 'Weekday Peak' });
  assert.equal(ealLstPeak.route, 'XR');
  assert.equal(ealLstPeak.winner?.id, 'contactless');
  assert.equal(ealLstPeak.options[3].daily, 7.8);
  assert.equal(ealLstPeak.provenance, 'zone-estimate');

  const ealLstOff = evaluateJourney({ ...base, from: 'Ealing Broadway', to: 'London Liverpool Street', travelWindow: 'Weekday Off-Peak' });
  assert.equal(ealLstOff.route, 'XR');
  assert.equal(ealLstOff.options[3].daily, 6.6);
  assert.equal(ealLstOff.provenance, 'zone-estimate');

  const rdgLst = evaluateJourney({ ...base, from: 'Reading', to: 'London Liverpool Street', travelWindow: 'Weekday Peak' });
  assert.ok(rdgLst.winner && rdgLst.winner.daily > 0);

  const stpZfd = evaluateJourney({ ...base, from: 'London St Pancras', to: 'NR:Farringdon', travelWindow: 'Weekday Peak' });
  assert.equal(stpZfd.winner?.daily, 6.2);
  assert.ok(stpZfd.intraLondonComparison);
  assert.equal(stpZfd.intraLondonComparison.single, 3.1);

  const lbgBfr = evaluateJourney({ ...base, from: 'London Bridge', to: 'NR:Blackfriars', travelWindow: 'Weekday Peak' });
  assert.equal(lbgBfr.winner?.daily, 6.2);

  // Victoria is not a Thameslink core station so VIC -> Luton must not resolve as TL
  const vicLut = evaluateJourney({ ...base, from: 'London Victoria', to: 'Luton', travelWindow: 'Weekday Peak' });
  assert.notEqual(vicLut.route, 'TL');
});

test('TICK-P13-08: Z4-6 pure NR null off-peak never coerces to 0/2.05 or crashes .toFixed()', async () => {
  await ensureTflZonesLoaded();

  const bmsZ1 = evaluateJourney({ ...base, from: 'NR:Bromley South', to: 'TfL Zone 1', travelWindow: 'Weekday Off-Peak' });
  assert.equal(bmsZ1.zonePayg, null);
  assert.equal(bmsZ1.options[3].daily, null);
  assert.equal(bmsZ1.provenance, 'check-contactless');
  assert.equal(bmsZ1.intraLondonComparison.single, null);
  assert.equal(bmsZ1.intraLondonComparison.provenance, 'check-contactless');
  assert.match(bmsZ1.verdict, /check contactless/i);

  const bmsWfj = evaluateJourney({ ...base, from: 'NR:Bromley South', to: 'Watford Junction', travelWindow: 'Weekday Off-Peak' });
  assert.equal(bmsWfj.zonePayg, null);
  assert.equal(bmsWfj.options[1].daily, null);
  assert.equal(bmsWfj.options[3].provenance, 'check-contactless');
  assert.doesNotMatch(bmsWfj.practicalNote, /£0\.00|£2\.05|NaN/);

  const bkgZ1 = evaluateJourney({ ...base, from: 'NR:Barking', to: 'TfL Zone 1', travelWindow: 'Weekday Off-Peak' });
  assert.equal(bkgZ1.zonePayg, 7.2);
  assert.equal(bkgZ1.provenance, 'zone-estimate');

  const rmdZ1 = evaluateJourney({ ...base, from: 'NR:Richmond', to: 'TfL Zone 1', travelWindow: 'Weekday Off-Peak' });
  assert.equal(rmdZ1.zonePayg, 7.2);
  assert.equal(rmdZ1.provenance, 'zone-estimate');

  assert.equal(calcZonePayg({ tubePeakSingle: 8.8, tubeOffPeakSingle: null, tubeYouthOffPeakSingle: null }, { railcard: '16-25 Railcard', travelWindow: 'Weekday Off-Peak', journeyType: 'Return (Same Day)' }), null);
  assert.equal(calcZonePayg({ tubePeakSingle: 8.8, tubeOffPeakSingle: null, tubeYouthOffPeakSingle: null }, { railcard: 'None', travelWindow: 'Weekday Peak', journeyType: 'Return (Same Day)' }), 17.6);
});

test('TICK-P13-08: Putney parity, includesLondonZones, brfares URL encoding, weekly cap copy, and nearbyTubeTip', async () => {
  await ensureTflZonesLoaded();

  // Non-Putney Z2/3 pure NR matches TfL Zone 2/3 +VIA LONDON symmetrically
  const putHml = evaluateJourney({ ...base, from: 'NR:Putney', to: 'Hemel Hempstead', travelWindow: 'Weekday Peak' });
  const ndlHml = evaluateJourney({ ...base, from: 'NR:North Dulwich', to: 'Hemel Hempstead', travelWindow: 'Weekday Peak' });
  assert.equal(putHml.options[0].daily, 36.0);
  assert.equal(ndlHml.options[0].daily, 36.0);
  assert.doesNotMatch(putHml.practicalNote, /\bNLC\b/);

  // includesLondonZones must be false for rail-only point-to-point seasons even when londonZones === None
  const mkcSeason = evaluateJourney({ ...base, from: 'Milton Keynes Central', to: 'London Euston', daysLabel: '5+ days', londonZones: 'None (Terminus only)' });
  assert.ok(mkcSeason.seasonComparison);
  assert.equal(mkcSeason.seasonComparison.includesLondonZones, false);

  // brfares.com encodes Z2/3 safely (no slash injection) and passes allowlist
  const z23 = evaluateJourney({ ...base, from: 'TfL Zone 2/3', to: 'Hemel Hempstead' });
  const brLink = z23.links.find((l) => l.url.includes('brfares.com/!fares'));
  assert.ok(brLink);
  assert.match(brLink.url, /^https:\/\/www\.brfares\.com\/!fares\?orig=0786&dest=HML/);
  for (const link of z23.links) {
    assert.match(link.url, /^https:\/\/www\.(brfares\.com|nationalrail\.co\.uk)\//);
  }
  const encodedSlash = evaluateJourney({ ...base, from: 'TfL Zone 2/3', to: 'TfL Zone 1' });
  assert.ok(encodedSlash.links.every((l) => l.url.startsWith('https://www.brfares.com/') || l.url.startsWith('https://www.nationalrail.co.uk/')));

  // Linked-Oyster weekly cap hit copy must not falsely claim "no Railcard discount" unqualified
  const z6YouthWeek = evaluateJourney({
    ...base,
    from: 'TfL Zone 6',
    to: 'TfL Zone 1',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
    daysLabel: '5+ days',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
  });
  const z2YouthWeek = evaluateJourney({
    ...base,
    from: 'TfL Zone 2',
    to: 'TfL Zone 1',
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
    daysLabel: '5+ days',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
  });
  const wfjOffWeek = evaluateJourney({
    ...base,
    from: 'TfL Zone 2/3',
    to: 'TfL Zone 1',
    fromTflName: 'East Putney',
    toTflName: "Earl's Court",
    railcard: '16-25 Railcard',
    travelWindow: 'Weekday Off-Peak',
    daysLabel: '6 days',
    londonZones: 'Heavy (3+ trips / Daily Cap)',
  });
  assert.equal(wfjOffWeek.options[3].hitsWeeklyCap, true);
  assert.match(wfjOffWeek.options[3].notes, /linked 16-25 Railcard Oyster/);
  assert.match(wfjOffWeek.options[3].notes, /weekly cap has no extra Railcard discount/);
  assert.ok(z6YouthWeek.intraLondonComparison.dayTravelcardZ16 > 0);
  assert.equal(z2YouthWeek.intraLondonComparison.weeklyCapExclZone1, 33.5);

  // nearbyTubeTip preserves dual-zone fromTflName/toTflName, honours explicit maxWalkMin, and sets provenance
  const putEpEc = evaluateJourney({ ...base, from: 'NR:Putney', to: 'TfL Zone 1', toTflName: "Earl's Court", travelWindow: 'Weekday Peak' });
  if (putEpEc.nearbyTubeTip) {
    assert.equal(putEpEc.nearbyTubeTip.fromTflName, 'East Putney');
    assert.equal(putEpEc.nearbyTubeTip.toTflName, "Earl's Court");
    assert.equal(putEpEc.nearbyTubeTip.provenance, 'zone-estimate');
  }
  const putZeroWalk = evaluateJourney({ ...base, from: 'NR:Putney', to: 'Stevenage', travelWindow: 'Weekday Peak' }, { maxWalkMin: 0 });
  assert.equal(putZeroWalk.nearbyTubeTip, null);
  const nshW10 = evaluateJourney({ ...base, from: 'NR:North Sheen', to: 'Stevenage', travelWindow: 'Weekday Peak' }, { maxWalkMin: 10 });
  assert.equal(nshW10.nearbyTubeTip, null); // Richmond is 16 min walk

  // Lazy async seams work cleanly without static boot imports
  const withNearby = await evaluateWithNearbyAsync({ ...base, from: 'NR:Putney', to: 'Stevenage', travelWindow: 'Weekday Peak', maxWalkMin: 10 });
  assert.ok(withNearby.nearbyAlternatives);
  const cc = composeCrossCorridorJourney('Reading', 'Chelmsford', { ...base, travelWindow: 'Weekday Off-Peak', maxWalkMin: 10 });
  assert.equal(cc.ok, true);
  assert.equal(cc.provenance, 'zone-estimate');

  // Pre-indexed FARES_DB speed check: 10-case batch well under 50 ms
  const batch = [
    { ...base, from: 'Milton Keynes Central', to: 'London Euston', railcard: 'Network Railcard', daysLabel: '3 days' },
    { ...base, from: 'Hemel Hempstead', to: 'London Euston', railcard: '16-25 Railcard', travelWindow: 'Weekday Peak', londonZones: 'Zone 1-2 only', daysLabel: '5+ days' },
    { ...base, from: 'NR:Putney', to: 'Stevenage', travelWindow: 'Weekday Peak' },
    { ...base, from: 'Brighton', to: 'St Albans City', railcard: 'Network Railcard' },
    { ...base, from: 'Reading', to: 'Shenfield' },
    { ...base, from: 'TfL Zone 2/3', to: 'TfL Zone 1', fromTflName: 'East Putney', toTflName: "Earl's Court", railcard: '16-25 Railcard', daysLabel: '5+ days' },
    { ...base, from: 'NR:Putney', to: 'Hemel Hempstead', travelWindow: 'Weekday Peak' },
    { ...base, from: 'Ashford International', to: 'London St Pancras', travelWindow: 'Weekday Peak', londonZones: 'Light (1-2 Tube/Bus trips)', daysLabel: '2 days' },
    { ...base, from: 'Colchester', to: 'London Liverpool Street', railcard: 'Two Together Railcard', travelWindow: 'Weekend', journeyType: 'Open Return (1 Month)' },
    { ...base, from: 'Guildford', to: 'London Waterloo', travelWindow: 'Weekday Peak', londonZones: 'Heavy (3+ trips / Daily Cap)', daysLabel: '5+ days' },
  ];
  for (const c of batch) evaluateJourney(c);
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) for (const c of batch) evaluateJourney(c);
  const avgBatchMs = (performance.now() - t0) / 5;
  assert.ok(avgBatchMs < 50, `Expected 10-case batch < 50 ms, got ${avgBatchMs.toFixed(2)} ms`);
});

test('WNR: Windsor & Eton Riverside to Waterloo prices Anytime, Off-Peak, Travelcards, Zones 1-2, Contactless caps, Railcards and Seasons', () => {
  const off = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'London Waterloo' });
  assert.equal(off.route, 'WNR');
  assert.equal(off.options[0].daily, 17.8);
  assert.equal(off.options[3].daily, 17.8);
  assert.equal(off.options[3].weeklyCap, 123.7);
  assert.equal(off.corridor.contactlessLastOrder, 7);
  assert.equal(off.corridor.oysterLastOrder, 2);

  const peak = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'London Waterloo', travelWindow: 'Weekday Peak' });
  assert.equal(peak.options[0].daily, 26.0);
  assert.equal(peak.options[3].daily, 26.0);

  const tcOff = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'London Waterloo', londonZones: 'Zones 1-6 Travelcard' });
  assert.equal(tcOff.options[2].daily, 26.8);
  const tcPeak = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'London Waterloo', travelWindow: 'Weekday Peak', londonZones: 'Zones 1-6 Travelcard' });
  assert.equal(tcPeak.options[2].daily, 37.8);

  const z2Off = evaluateJourney({ ...base, from: 'TfL Zone 2', to: 'Windsor & Eton Riverside' });
  assert.equal(z2Off.route, 'WNR');
  assert.equal(z2Off.options[0].daily, 23.6);
  const z2Peak = evaluateJourney({ ...base, from: 'TfL Zone 2', to: 'Windsor & Eton Riverside', travelWindow: 'Weekday Peak' });
  assert.equal(z2Peak.options[0].daily, 33.0);

  const netRc = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'London Waterloo', railcard: 'Network Railcard' });
  assert.equal(netRc.options[0].daily, 13.0); // Network Railcard £13.00 Mon-Fri minimum fare
  const y1625 = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'London Waterloo', railcard: '16-25 Railcard' });
  assert.equal(y1625.options[0].daily, 11.85);

  const weekly = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'London Waterloo', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(weekly.seasonComparison.sevenDay.weekly, 98.1);
  assert.equal(weekly.seasonComparison.flexi.bundle8, 182.5);

  // Shared Staines/Feltham inner stops still work alongside Windsor branch stations
  const wnrSns = evaluateJourney({ ...base, from: 'Windsor & Eton Riverside', to: 'Staines' });
  assert.equal(wnrSns.route, 'WNR');
  assert.equal(wnrSns.options[0].daily, 7.2);
});

test('TICK-P12-02: SHP, HMC, CSS, and HOU suburban SWR branches price PAYG, walk-up, U12, Travelcard and Season fares', () => {
  const shpOff = evaluateJourney({ ...base, from: 'Shepperton', to: 'London Waterloo' });
  assert.equal(shpOff.route, 'SHP');
  assert.equal(shpOff.options[0].daily, 15.6);
  assert.equal(shpOff.options[3].weeklyCap, 106.2);
  const shpWeek = evaluateJourney({ ...base, from: 'Shepperton', to: 'London Waterloo', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(shpWeek.seasonComparison.sevenDay.weekly, 85.0);
  assert.equal(shpWeek.seasonComparison.flexi.bundle8, 156.8);

  const kngOff = evaluateJourney({ ...base, from: 'Kingston', to: 'London Waterloo' });
  assert.equal(kngOff.route, 'SHP');
  assert.equal(kngOff.options[0].daily, 10.4); // Contactless PAYG Off-Peak beats SDR
  const kngTc = evaluateJourney({ ...base, from: 'Kingston', to: 'London Waterloo', londonZones: 'Zones 1-6 Travelcard' });
  assert.equal(kngTc.options[2].daily, 16.6); // Zone 1-6 ODT Travelcard

  const hmcPeak = evaluateJourney({ ...base, from: 'Hampton Court', to: 'London Waterloo', travelWindow: 'Weekday Peak' });
  assert.equal(hmcPeak.route, 'HMC');
  assert.equal(hmcPeak.options[0].daily, 17.0); // Contactless PAYG Peak beats £18.50 SDR
  const hmcTc = evaluateJourney({ ...base, from: 'Hampton Court', to: 'London Waterloo', londonZones: 'Zones 1-6 Travelcard' });
  assert.equal(hmcTc.options[2].daily, 16.6);

  const cssOff = evaluateJourney({ ...base, from: 'Chessington South', to: 'London Waterloo' });
  assert.equal(cssOff.route, 'CSS');
  assert.equal(cssOff.options[0].daily, 10.4);

  const houPeak = evaluateJourney({ ...base, from: 'Hounslow', to: 'London Waterloo', travelWindow: 'Weekday Peak' });
  assert.equal(houPeak.route, 'HOU');
  assert.equal(houPeak.options[0].daily, 13.2);
  assert.equal(houPeak.options[3].weeklyCap, 76.4);
});

test('TICK-P12-03: DKG, COB, CHY, and AON outer SWR branches price Epsom boundary, EVB, CDR, U12 and Season fares', () => {
  const epsStn = STATIONS.find((s) => s.name === 'Epsom');
  assert.ok(epsStn.oysterValid && epsStn.contactlessValid);
  assert.equal(epsStn.paygWeeklyCap, 92.6);

  const dkgOff = evaluateJourney({ ...base, from: 'Dorking', to: 'London Waterloo' });
  assert.equal(dkgOff.route, 'DKG');
  assert.equal(dkgOff.options[0].daily, 15.8);
  assert.equal(dkgOff.options[3].weeklyCap, 116.1);
  const dkgTc = evaluateJourney({ ...base, from: 'Dorking', to: 'London Waterloo', londonZones: 'Zones 1-6 Travelcard' });
  assert.equal(dkgTc.options[2].daily, 24.2);

  const cobEv = evaluateJourney({ ...base, from: "Cobham & Stoke d'Abernon", to: 'London Waterloo', travelWindow: 'Weekday Super Off-Peak' });
  assert.equal(cobEv.route, 'COB');
  assert.equal(cobEv.options[0].daily, 12.7);
  const cobOff = evaluateJourney({ ...base, from: "Cobham & Stoke d'Abernon", to: 'London Waterloo' });
  assert.equal(cobOff.options[0].daily, 17.6);

  const chyOff = evaluateJourney({ ...base, from: 'Chertsey', to: 'London Waterloo' });
  assert.equal(chyOff.route, 'CHY');
  assert.equal(chyOff.options[0].daily, 21.9);

  const ahtWeek = evaluateJourney({ ...base, from: 'Aldershot', to: 'London Waterloo', travelWindow: 'Weekday Peak', daysLabel: '5+ days' });
  assert.equal(ahtWeek.route, 'AON');
  assert.equal(ahtWeek.seasonComparison.sevenDay.weekly, 126.4);
  assert.equal(ahtWeek.seasonComparison.flexi.bundle8, 276.5);

  const aonOff = evaluateJourney({ ...base, from: 'Alton', to: 'London Waterloo' });
  assert.equal(aonOff.route, 'AON');
  assert.equal(aonOff.options[0].daily, 39.6);
});
