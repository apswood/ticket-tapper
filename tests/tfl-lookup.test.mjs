import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FARE_PROVENANCE, NR_MIXED_TARIFFS, TFL_PAYG_ZONAL_FARES, TFL_WEEKLY_CAPS_BY_ZONE, STATIONS } from '../public/js/data.js';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  getTflStations,
  getTflStationById,
  getTflStationByName,
  getTflStationsByName,
  isSelectableNrStation,
  resolveStation,
  searchTflStations,
  searchUnifiedStations,
  getPopularStationSuggestions,
  foldStationQuery,
  validateTflName,
  isKnownTflStationName,
  isValidTflStationName,
  normalizeStationId,
  getZoneTariff,
  TFL_ZONE_TARIFFS,
  MAX_TFL_NAME_LENGTH,
  mapTflStationToCalculator,
} from '../public/js/tfl-lookup.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const Z1_6_RE = /^([1-6](\/([1-7]|Trams fare zone))?|3\/4\/5\/6)$/;

test('tfl-lookup keeps tfl-zones strictly lazy and fails closed before load', async () => {
  const src = readFileSync(path.join(ROOT_DIR, 'public/js/tfl-lookup.js'), 'utf8');
  assert.doesNotMatch(src, /import\s+[^;]*from\s+['"]\.\/tfl-zones\.js['"]/);
  assert.match(src, /import\(['"]\.\/tfl-zones\.js['"]\)/);
  assert.doesNotMatch(src, /new\s+RegExp\s*\(/);
  assert.doesNotMatch(src, /pickPreferredStation/);

  if (!isTflZonesLoaded()) {
    assert.equal(isKnownTflStationName('Putney'), false);
    assert.equal(isValidTflStationName('Putney'), false);
    assert.equal(validateTflName('Putney'), null);
    assert.equal(getTflStationById('HUBBKG'), null);
    assert.deepEqual(getTflStationsByName('Edgware Road'), []);
    assert.equal(resolveStation('NR:Barking'), null);
    assert.equal(getPopularStationSuggestions(8).length, 8);
  }

  const loaded = await ensureTflZonesLoaded();
  assert.equal(isTflZonesLoaded(), true);
  assert.equal(loaded.stations.length, 663);
  assert.equal(getTflStations().length, 663);
});

test('TFL_ZONE_TARIFFS derives from data.js SSOT without stale literals', () => {
  for (const z of ['1', '2', '3', '4', '5', '6']) {
    const t = TFL_ZONE_TARIFFS[z];
    assert.equal(t.peak, `£${TFL_PAYG_ZONAL_FARES.via1[z].peak.toFixed(2)}`);
    assert.equal(t.offPeak, `£${TFL_PAYG_ZONAL_FARES.via1[z].offPeak.toFixed(2)}`);
    assert.equal(t.weeklyCap, `£${TFL_WEEKLY_CAPS_BY_ZONE[z].toFixed(2)}`);
  }
  assert.equal(getZoneTariff('4').summary, '£4.80 pk · £3.60 off-pk');
  assert.equal(getZoneTariff('__proto__').cap, 'Check TfL cap');
  assert.equal(getZoneTariff('Outside').summary, 'Outside London Zones');
  assert.equal(getZoneTariff(null).summary, 'Zone unknown');
});

test('all 266 Zone 1-6 NR stations are accounted for (main-line or selectable NR:) with zero crashes', async () => {
  await ensureTflZonesLoaded();
  const z16Nr = getTflStations().filter((s) => s.isNr && Z1_6_RE.test(s.zone));
  assert.equal(z16Nr.length, 266);

  let mainCount = 0;
  let selectableCount = 0;
  for (const s of z16Nr) {
    const mapped = mapTflStationToCalculator(s);
    if (mapped && mapped.kind === 'main') {
      mainCount++;
      assert.equal(isSelectableNrStation(s), false);
      assert.ok(resolveStation(mapped.calcStation), `Main station should resolve for ${s.name}`);
      continue;
    }
    selectableCount++;
    assert.equal(isSelectableNrStation(s), true, `${s.name} (Z${s.zone}) should be selectable`);

    const byName = resolveStation(`NR:${s.name}`);
    const byId = resolveStation(`NR:${s.id}`);
    assert.ok(byName, `resolveStation("NR:${s.name}") returned null`);
    assert.ok(byId, `resolveStation("NR:${s.id}") returned null`);
    assert.equal(byId.tflId, s.id);
    assert.equal(byName.tflId, s.id);
    assert.match(byName.crs, /^([A-Z]{3}|U[1-6])$/);
    assert.ok(['full', 'partial', 'none', 'unknown'].includes(byName.stepFree));
    assert.equal(typeof byName.pinkReader, 'boolean');
    assert.ok(
      [FARE_PROVENANCE.VERIFIED, FARE_PROVENANCE.ZONE_ESTIMATE, FARE_PROVENANCE.CHECK_CONTACTLESS].includes(byName.provenance)
    );
    assert.ok(Number.isFinite(byName.tubePeakSingle) && byName.tubePeakSingle > 0);
    if (byName.tubeOffPeakSingle !== null) {
      assert.ok(Number.isFinite(byName.tubeOffPeakSingle) && byName.tubeOffPeakSingle > 0);
    }
    if (byName.tubeYouthOffPeakSingle !== null) {
      assert.ok(Number.isFinite(byName.tubeYouthOffPeakSingle) && byName.tubeYouthOffPeakSingle > 0);
    }
    if (s.nearestTube) {
      assert.ok('mode' in byName.nearestTube);
    }
  }
  assert.equal(mainCount + selectableCount, 266);
  assert.ok(selectableCount >= 230, `Expected >= 230 selectable Z1-6 NR stops, got ${selectableCount}`);
});

test('Zone 4-6 NR resolution, dual-zone handling, and honest null off-peak provenance', async () => {
  await ensureTflZonesLoaded();

  // TfL-served Z4 NR stations
  const barking = resolveStation('NR:Barking');
  assert.ok(barking);
  assert.equal(barking.tflId, 'HUBBKG');
  assert.equal(barking.zone, '4');
  assert.equal(barking.isTflRail, true);
  assert.equal(barking.stepFree, 'full');
  assert.equal(barking.pinkReader, false);
  assert.equal(barking.tubePeakSingle, 4.8);
  assert.equal(barking.tubeOffPeakSingle, 3.6);
  assert.equal(barking.tubeYouthOffPeakSingle, 2.35);
  assert.equal(barking.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);
  assert.equal(barking.offPeakProvenance, FARE_PROVENANCE.ZONE_ESTIMATE);

  const richmond = resolveStation('NR:Richmond');
  assert.ok(richmond);
  assert.equal(richmond.tflId, 'HUBRMD');
  assert.equal(richmond.zone, '4');
  assert.equal(richmond.crs, 'RMD');
  assert.equal(richmond.pinkReader, true);
  assert.equal(richmond.stepFree, 'full');
  assert.equal(richmond.isTflRail, true);
  assert.equal(richmond.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);

  // Pure NR Z4-6 stations: NEVER coerce null off-peak to 0 or peak
  const bromleySouth = resolveStation('NR:Bromley South');
  assert.ok(bromleySouth);
  assert.equal(bromleySouth.zone, '5');
  assert.equal(bromleySouth.isTflRail, false);
  assert.equal(bromleySouth.tubePeakSingle, NR_MIXED_TARIFFS['5'].peakSingle);
  assert.strictEqual(bromleySouth.tubeOffPeakSingle, null);
  assert.strictEqual(bromleySouth.tubeYouthOffPeakSingle, null);
  assert.equal(bromleySouth.paygDailyPeakCap, 15.3);
  assert.equal(bromleySouth.paygWeeklyCap, 76.4);
  assert.equal(bromleySouth.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);
  assert.equal(bromleySouth.offPeakProvenance, FARE_PROVENANCE.CHECK_CONTACTLESS);

  const berrylands = resolveStation('NR:Berrylands');
  assert.ok(berrylands);
  assert.equal(berrylands.crs, 'BRS');
  assert.strictEqual(berrylands.tubeOffPeakSingle, null);
  assert.strictEqual(berrylands.tubeYouthOffPeakSingle, null);
  assert.equal(berrylands.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);

  const banstead = resolveStation('NR:Banstead');
  assert.ok(banstead);
  assert.equal(banstead.zone, '6');
  assert.equal(banstead.tubePeakSingle, 10.4);
  assert.strictEqual(banstead.tubeOffPeakSingle, null);
  assert.equal(banstead.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);

  // Tram-combo dual-zone NR stations
  const beckenhamJct = resolveStation('NR:Beckenham Junction');
  assert.ok(beckenhamJct);
  assert.equal(beckenhamJct.zone, '4/Trams fare zone');
  assert.equal(beckenhamJct.isTflRail, false);
  assert.equal(beckenhamJct.tubePeakSingle, 7.3);
  assert.strictEqual(beckenhamJct.tubeOffPeakSingle, null);
  assert.equal(beckenhamJct.provenance, FARE_PROVENANCE.CHECK_CONTACTLESS);

  const westCroydon = resolveStation('NR:West Croydon');
  assert.ok(westCroydon);
  assert.equal(westCroydon.zone, '5/Trams fare zone');
  assert.equal(westCroydon.isTflRail, true);
  assert.equal(westCroydon.tubePeakSingle, 5.3);
  assert.equal(westCroydon.tubeOffPeakSingle, 3.8);
  assert.equal(westCroydon.provenance, FARE_PROVENANCE.ZONE_ESTIMATE);

  // Main-line Z6 stations stay main-line (not duplicated as NR:)
  for (const name of ['Romford', 'Surbiton', 'Orpington']) {
    const main = resolveStation(name);
    assert.ok(main, `${name} should resolve as main-line station`);
    assert.equal(resolveStation(`NR:${name}`), null, `${name} should not duplicate as NR:`);
  }

  // Unknown / out-of-zone stations return null cleanly with zero TypeError
  assert.equal(resolveStation('NR:Dartford'), null);
  assert.equal(resolveStation('NR:Epsom'), null);
  assert.equal(resolveStation('NR:Broxbourne'), null);
  assert.equal(resolveStation('NR:NonExistentStation'), null);
  assert.equal(resolveStation('NR:__proto__'), null);
  assert.equal(isSelectableNrStation({ isNr: true, name: 'Test', zone: '99' }), false);
  assert.equal(isSelectableNrStation({ isNr: true, name: 'Test', zone: '__proto__' }), false);
  assert.equal(isSelectableNrStation(null), false);

  // Legacy aliases stay intact
  assert.equal(normalizeStationId('Zone 4'), 'TfL Zone 4');
  assert.equal(normalizeStationId('NR:Paddington'), 'London Paddington');
  assert.equal(resolveStation('NR:Paddington')?.crs, 'PAD');
});

test('all 6 duplicate-name hubs stay distinct with qualifiers and stable IDs', async () => {
  await ensureTflZonesLoaded();

  const expected = {
    'Edgware Road': 2,
    'Bethnal Green': 2,
    'West Hampstead': 2,
    Hammersmith: 2,
    "Shepherd's Bush": 2,
    Paddington: 3,
  };

  for (const [name, count] of Object.entries(expected)) {
    const records = getTflStationsByName(name);
    assert.equal(records.length, count, `${name} should keep all ${count} records`);
    const ids = new Set(records.map((r) => r.id));
    const quals = new Set(records.map((r) => r.qualifier));
    assert.equal(ids.size, count);
    assert.equal(quals.size, count);
    assert.ok([...quals].every(Boolean));

    for (const r of records) {
      assert.equal(getTflStationById(r.id)?.qualifier, r.qualifier);
    }

    // Bare name lookup remains backward compatible (returns a valid record for that name)
    assert.equal(getTflStationByName(name)?.name, name);

    // Search keeps all distinct records
    const unified = searchUnifiedStations(name, { limit: 20 });
    for (const r of records) {
      if (name === 'Paddington' && r.isNr) {
        assert.ok(unified.some((u) => u.calcStation === 'London Paddington'), 'Paddington NR should appear as London Paddington');
      } else {
        assert.ok(
          unified.some((u) => u.id === r.id && u.qualifier === r.qualifier),
          `searchUnifiedStations("${name}") dropped ${r.id} (${r.qualifier})`
        );
      }
    }
  }

  // NR:Shepherd's Bush resolves specifically to the NR/Overground entry (SPB), not Central line
  const spb = resolveStation("NR:Shepherd's Bush");
  assert.ok(spb);
  assert.equal(spb.tflId, '910GSHPDSB');
  assert.equal(spb.crs, 'SPB');
  assert.equal(resolveStation('NR:910GSHPDSB')?.tflId, '910GSHPDSB');
  assert.equal(resolveStation('NR:940GZZLUSBC'), null); // Tube-only entry is not selectable as NR
});

test('foldStationQuery and search handle apostrophes, dots, hyphens, abbreviations, CRS, and postcodes', async () => {
  await ensureTflZonesLoaded();

  assert.equal(foldStationQuery("King's Cross St. Pancras"), 'kings cross st pancras');
  assert.equal(foldStationQuery('Earl’s Court'), 'earls court');
  assert.equal(foldStationQuery("Shepherd's Bush"), 'shepherds bush');
  assert.equal(foldStationQuery('Harrow-on-the-Hill'), 'harrow on the hill');
  assert.equal(foldStationQuery('Harrow & Wealdstone'), 'harrow and wealdstone');

  const kx = searchUnifiedStations('kings cross');
  assert.equal(kx[0].calcStation, "London King's Cross");

  const ect = searchUnifiedStations('earls court');
  assert.equal(ect[0].name, "Earl's Court");
  assert.equal(ect[0].calcStation, 'TfL Zone 1');
  assert.equal(ect[0].zone, '1/2');
  assert.equal(ect[0].stepFree, 'full');
  assert.ok(Array.isArray(ect[0].lines) && ect[0].lines.includes('District'));

  const sb = searchUnifiedStations('shepherds bush');
  assert.ok(sb.some((r) => r.id === '940GZZLUSBC' && r.qualifier === 'Central'));
  assert.ok(sb.some((r) => r.id === '910GSHPDSB' && r.crs === 'SPB'));

  const stp = searchUnifiedStations('st pancras');
  assert.equal(stp[0].calcStation, 'London St Pancras');

  const wHam = searchUnifiedStations('w ham');
  assert.equal(wHam[0].name, 'West Ham');
  assert.ok(searchTflStations({ query: 'w ham' }).some((s) => s.name === 'West Ham'));

  const kgx = searchUnifiedStations('kgx');
  assert.equal(kgx[0].crs, 'KGX');
  assert.equal(kgx[0].calcStation, "London King's Cross");

  const pad = searchUnifiedStations('pad');
  assert.equal(pad[0].crs, 'PAD');
  assert.equal(pad[0].calcStation, 'London Paddington');

  const pc = searchUnifiedStations('e149qd');
  assert.ok(pc.some((r) => r.name === 'Crossharbour'));

  const pcSpaced = searchUnifiedStations('SW15 6SN');
  assert.ok(pcSpaced.some((r) => r.name === 'East Putney'));

  // Regex metacharacters in user input stay harmless linear matches
  const regexBomb = searchUnifiedStations('([a-z]+)+$');
  assert.equal(regexBomb.length, 0);
  assert.equal(regexBomb.total, 0);
});

test('searchUnifiedStations exposes pagination metadata, total count, default limit 12, and zero-query helper', async () => {
  await ensureTflZonesLoaded();

  const actonAll = searchUnifiedStations('Acton', { limit: 100 });
  const claphamAll = searchUnifiedStations('Clapham', { limit: 100 });
  assert.ok(actonAll.length >= 6);
  assert.ok(claphamAll.length >= 5);

  // Broad query exceeding default cap 12 shows accurate total + hasMore + destructuring support
  const zone2Default = searchUnifiedStations('Zone 2');
  assert.equal(Array.isArray(zone2Default), true);
  assert.equal(zone2Default.length, 12);
  assert.ok(zone2Default.total > 12);
  assert.equal(zone2Default.hasMore, true);
  assert.equal(zone2Default.limit, 12);
  assert.equal(zone2Default.offset, 0);

  const { results, total, offset, limit, hasMore } = searchUnifiedStations('Zone 2', { limit: 5, offset: 5 });
  assert.equal(results.length, 5);
  assert.equal(total, zone2Default.total);
  assert.equal(offset, 5);
  assert.equal(limit, 5);
  assert.equal(hasMore, true);
  assert.notDeepEqual(
    results.map((r) => r.id),
    zone2Default.slice(0, 5).map((r) => r.id)
  );

  // Backward-compatible numeric limit arg
  const legacy8 = searchUnifiedStations('Zone 2', 8);
  assert.equal(legacy8.length, 8);
  assert.equal(legacy8.total, zone2Default.total);

  // Empty query returns empty annotated array; popular hubs helper returns populated suggestions
  const empty = searchUnifiedStations('   ');
  assert.equal(empty.length, 0);
  assert.equal(empty.total, 0);
  assert.equal(empty.hasMore, false);

  const popular = getPopularStationSuggestions();
  assert.equal(popular.length, 12);
  assert.equal(popular.total, 12);
  assert.ok(popular.every((item) => item.id && item.name && Array.isArray(item.lines) && item.stepFree));
});

test('isKnownTflStationName / isValidTflStationName / validateTflName block spoofing, control chars, and 100 KB inputs', async () => {
  await ensureTflZonesLoaded();

  assert.equal(validateTflName('Putney'), 'Putney');
  assert.equal(validateTflName('putney'), 'Putney');
  assert.equal(validateTflName("King's Cross St Pancras"), "King's Cross St Pancras");
  assert.equal(isKnownTflStationName('Battersea Power Station'), true);
  assert.equal(isValidTflStationName('Edgware Road'), true);

  const badInputs = [
    '',
    '   ',
    'Fake Station',
    'Battersea Power', // corrupted old suffix must not match
    '<script>alert(1)</script>',
    'Putney<img src=x onerror=alert(1)>',
    'Putney\x00',
    'Putney\nX-Injected: 1',
    'Putney\r\n',
    '__proto__',
    'constructor',
    'toString',
    'hasOwnProperty',
    'x'.repeat(MAX_TFL_NAME_LENGTH + 1),
    'A'.repeat(100_000),
    ' '.repeat(81) + 'Putney',
    null,
    undefined,
    123,
    { name: 'Putney' },
    ['Putney'],
  ];

  for (const bad of badInputs) {
    assert.equal(validateTflName(bad), null, `Expected null for ${String(bad).slice(0, 40)}`);
    assert.equal(isKnownTflStationName(bad), false, `Expected false for ${String(bad).slice(0, 40)}`);
    assert.equal(isValidTflStationName(bad), false, `Expected false for ${String(bad).slice(0, 40)}`);
  }

  // Huge query strings stay fast and bounded
  const start = performance.now();
  const huge = searchUnifiedStations('a'.repeat(100_000));
  const elapsed = performance.now() - start;
  assert.equal(huge.length, 0);
  assert.ok(elapsed < 100, `Expected bounded search latency < 100 ms, got ${elapsed.toFixed(1)} ms`);
  assert.equal(resolveStation('NR:' + 'A'.repeat(100_000)), null);
  assert.equal(getTflStationById('A'.repeat(100_000)), null);
});

test('STATIONS core search items carry structured id, lines, stepFree, pinkReader, and zone fields', async () => {
  await ensureTflZonesLoaded();
  const eal = searchUnifiedStations('Ealing Broadway')[0];
  assert.equal(eal.calcStation, 'Ealing Broadway');
  assert.equal(eal.id, 'MAIN:EAL');
  assert.equal(eal.zone, '3');
  assert.equal(eal.stepFree, 'full');
  assert.equal(eal.pinkReader, true);
  assert.ok(Array.isArray(eal.lines) && eal.lines.includes('GWML'));
  assert.ok(STATIONS.some((s) => s.name === 'Ealing Broadway'));
});
