import test from 'node:test';
import assert from 'node:assert/strict';
import { STATIONS, FARES_DB, NR_MIXED_TARIFFS, HUB_PAYG_FARES, MKC_BASELINES, MKC_COMPARISONS } from '../public/js/data.js';
import { floorTo5p, evaluateJourney, calcWeeklyCurve } from '../public/js/engine.js';
import {
  TFL_STATIONS,
  searchTflStations,
  searchUnifiedStations,
  resolveStation,
  mapTflStationToCalculator,
  getZoneTariff,
  getZoneChartCounts,
} from '../public/js/tfl-lookup.js';

test('Dataset integrity: exact counts and valid station references', () => {
  assert.equal(STATIONS.length, 31);
  assert.equal(FARES_DB.length, 69);
  assert.equal(Object.keys(NR_MIXED_TARIFFS).length, 4);
  assert.equal(HUB_PAYG_FARES.length, 9);
  assert.equal(MKC_BASELINES.length, 5);
  assert.equal(MKC_COMPARISONS.length, 10);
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

test('Mobile sheet live snapshot: Zone 2/3 -> Hemel Hempstead, Network RC, Weekday Peak, 2 days', () => {
  const res = evaluateJourney({
    from: 'Zone 2/3',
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

  // 1. Direct Rail: £36.00/d, £72.00/wk
  assert.equal(res.options[0].daily, 36.0);
  assert.equal(res.options[0].weekly, 72.0);
  // 2. Split: PAYG + Rail: £7.20 + £28.00 = £35.20/d, £70.40/wk
  assert.equal(res.options[1].daily, 35.2);
  assert.equal(res.options[1].weekly, 70.4);
  // 3. Day Travelcard: unavailable for Peak HML
  assert.equal(res.options[2].daily, null);
  // 4. Contactless: £35.00/d, £70.00/wk
  assert.equal(res.options[3].daily, 35.0);
  assert.equal(res.options[3].weekly, 70.0);

  assert.equal(res.winner.id, 'contactless');
  assert.equal(res.savingsVsDirect, 2.0);
});

test('Zone 1, Zone 2, and Zone 3 Tube PAYG split and caps calculate accurately', () => {
  // Zone 1 -> Hemel Hempstead, Weekday Peak, 1 day, Return: Zone 1 Tube PAYG = 2 * £3.10 = £6.20 + £28.00 = £34.20
  const z1 = evaluateJourney({
    from: 'Zone 1',
    to: 'Hemel Hempstead',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z1.zonePayg, 6.2);
  assert.equal(z1.options[1].daily, 34.2);

  // Zone 2 -> Hemel Hempstead shares Zones 1-2 tariff (£3.60 peak single -> £7.20 return)
  const z2 = evaluateJourney({
    from: 'Zone 2',
    to: 'Hemel Hempstead',
    railcard: 'Network Railcard',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '2 days',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(z2.zonePayg, 7.2);
  assert.equal(z2.options[0].daily, 36.0);
  assert.equal(z2.options[3].daily, 35.0);

  // Zone 3 -> Hemel Hempstead, Weekday Peak, 1 day, Return: Zone 3 Tube PAYG = 2 * £3.90 = £7.80 + £28.00 = £35.80
  const z3 = evaluateJourney({
    from: 'Zone 3',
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

  // Pure Tube: Zone 3 -> London Euston, Weekday Off-Peak, 1 day, Return: 2 * £3.30 = £6.60, weekly cap £52.50
  const z3Tube = evaluateJourney({
    from: 'Zone 3',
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

test('MKC-EUS Start/Finish Short: Hemel -> Euston Super Off-Peak across all railcards', () => {
  // No Railcard: Direct £20.00 vs MKC OPR £18.90 -> saves £1.10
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
  assert.equal(noRc.options[1].daily, 18.9);
  assert.equal(noRc.winner.id, 'split');
  assert.equal(noRc.savingsVsDirect, 1.1);

  // Network RC Weekday Super Off-Peak: Direct £13.30 vs MKC OPR clamped to £13.00 -> saves £0.30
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
  assert.equal(netWk.options[1].daily, 13.0);
  assert.equal(netWk.winner.id, 'split');
  assert.equal(netWk.savingsVsDirect, 0.3);

  // Network RC Weekend: Direct £13.30 vs MKC OPR £12.55 (no min fare on weekends) -> saves £0.75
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
  assert.equal(netWe.options[1].daily, 12.55);
  assert.equal(netWe.winner.id, 'split');
  assert.equal(netWe.savingsVsDirect, 0.75);

  // 16-25 RC Weekday Super Off-Peak: Direct £13.30 vs MKC OPR £12.55 -> saves £0.75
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
  assert.equal(y1625.options[1].daily, 12.55);
  assert.equal(y1625.winner.id, 'split');
  assert.equal(y1625.savingsVsDirect, 0.75);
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
  // Direct = floor(14.80 * 0.666, 0.05) = £9.85 + £5.90 Heavy Z1-6 = £15.75
  assert.equal(res.options[0].daily, 15.75);
  // Travelcard = floor(21.00 * 0.666, 0.05) = £13.95
  assert.equal(res.options[2].daily, 13.95);
  assert.equal(res.winner.id, 'travelcard');
  assert.equal(res.savingsVsDirect, 1.8);
});

test('Walking Easter eggs trigger for St Pancras / King\'s Cross / Euston', () => {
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

test('TfL Zone Lookup: search by station name, postcode, line, and calculator zone mapping', () => {
  assert.equal(TFL_STATIONS.length, 659);

  // East Putney -> Zone 2/3 -> District -> Use Zone 2/3
  const ep = searchTflStations({ query: 'East Putney' })[0];
  assert.equal(ep.name, 'East Putney');
  assert.equal(ep.zone, '2/3');
  assert.ok(ep.lines.includes('District'));
  assert.equal(mapTflStationToCalculator(ep)?.calcStation, 'Zone 2/3');

  // Boundary Zone 1/2 (e.g. Vauxhall) maps to inner Zone 1 for Central London travel
  const vaux = searchTflStations({ query: 'Vauxhall' })[0];
  assert.equal(vaux.zone, '1/2');
  assert.equal(mapTflStationToCalculator(vaux)?.calcStation, 'Zone 1');

  // Authoritative Oct 2026 TfL Stations.csv zone (Acton Central = Zone 3, Mildmay Overground)
  const acton = searchTflStations({ query: 'Acton Central' })[0];
  assert.equal(acton.zone, '3');
  assert.ok(acton.lines.includes('Mildmay'));
  assert.equal(mapTflStationToCalculator(acton)?.calcStation, 'Zone 3');
  assert.equal(getZoneTariff(acton.zone).summary, '£3.90 pk · £3.30 off-pk');

  // Postcode search (SW15 returns Putney / East Putney stations)
  const sw15 = searchTflStations({ query: 'SW15' });
  assert.ok(sw15.some((s) => s.name === 'East Putney'));

  // Main WCML/ECML station maps directly to station name
  const wfj = searchTflStations({ query: 'Watford Junction' })[0];
  assert.equal(mapTflStationToCalculator(wfj)?.calcStation, 'Watford Junction');

  // Zone distribution sums cleanly to total stations
  const totalCharted = getZoneChartCounts().reduce((sum, b) => sum + b.count, 0);
  assert.equal(totalCharted, TFL_STATIONS.length);
});

test('Unified picker search includes WCML, ECML, CRS codes, and TfL stations without duplicates', () => {
  // WCML by CRS code
  const hml = searchUnifiedStations('HML');
  assert.equal(hml[0].calcStation, 'Hemel Hempstead');
  assert.equal(hml[0].badge, 'WCML');

  // ECML by name
  const wgc = searchUnifiedStations('Welwyn Garden');
  assert.equal(wgc[0].calcStation, 'Welwyn Garden City');
  assert.equal(wgc[0].badge, 'ECML');

  // TfL station maps cleanly to Zone 2/3
  const ep = searchUnifiedStations('East Putney');
  assert.equal(ep[0].name, 'East Putney');
  assert.equal(ep[0].calcStation, 'Zone 2/3');
  assert.equal(ep[0].badge, 'Zone 2/3');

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

test('resolveStation handles NR:<Name> pure TOC vs TfL-served NR tariffs and CRS codes', () => {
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
  assert.equal(wand.crs, 'U2');
  assert.equal(wand.isTflRail, false);
  assert.equal(wand.tubePeakSingle, 5.9);
});

test('NR+Tube mixed-mode pricing, verified hub fares, and fallback behaviour', () => {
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

test('nearbyTubeTip triggers <= 1.2km when cheaper and suppresses > 1.2km, 0m, and Zone 4+', () => {
  // NR:Putney (444m from East Putney Z2/3) -> Stevenage (Peak, 1d): £40.60 -> £36.00 saves £4.60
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
  assert.equal(putSvg.nearbyTubeTip.calcZone, 'Zone 2/3');
  assert.equal(putSvg.nearbyTubeTip.distM, 444);
  assert.equal(putSvg.nearbyTubeTip.saving, 4.6);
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

  // Nearest Tube in Zone 4+ (North Sheen -> Richmond Zone 4, 1055m): suppressed
  const nshSvg = evaluateJourney({
    from: 'NR:North Sheen',
    to: 'Stevenage',
    railcard: 'None',
    travelWindow: 'Weekday Peak',
    londonZones: 'None (Terminus only)',
    daysLabel: '1 day',
    journeyType: 'Return (Same Day)',
  });
  assert.equal(nshSvg.nearbyTubeTip, null);
});
