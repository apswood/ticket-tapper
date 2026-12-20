import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { TFL_STATIONS, TFL_FEED_DATE, TFL_STATIONS_META } from '../public/js/tfl-zones.js';
import { RDM_STATIONS, RDM_STATIONS_META, getRdmStationInfo } from '../public/js/rdm-stations.js';
import {
  sanitizeString,
  validateFeedDate,
  validateStationCoords,
  validateCrs,
  stripStationSuffix,
  isZone1to6,
} from '../scripts/build-tfl-zones.mjs';
import { validateRdmEndpoint } from '../scripts/sync-rdm-knowledgebase.mjs';
import { runAudit } from '../scripts/audit-zone-coverage.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('tfl-zones dataset metadata, counts, coords, and line completeness', () => {
  assert.match(TFL_FEED_DATE, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(TFL_STATIONS_META.attribution, 'Powered by TfL Open Data');
  assert.ok(TFL_STATIONS.length >= 663);

  const z16 = TFL_STATIONS.filter((s) => isZone1to6(s.zone));
  assert.ok(z16.length >= 597);
  assert.equal(z16.filter((s) => s.lat == null || s.lon == null).length, 0);
  assert.equal(z16.filter((s) => !s.lines.length).length, 0);
  assert.equal(z16.filter((s) => !s.postcode).length, 0);

  for (const s of TFL_STATIONS) {
    assert.ok(s.id && typeof s.id === 'string', `Missing stable id for ${s.name}`);
    assert.match(s.crs, /^([A-Z]{3})?$/, `Bad CRS "${s.crs}" on ${s.name}`);
    assert.ok(['full', 'partial', 'none', 'unknown'].includes(s.stepFree), `Bad stepFree on ${s.name}`);
    assert.equal(typeof s.pinkReader, 'boolean');
    if (s.postcode) {
      assert.match(s.postcode, /^[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2}$/i, `Bad postcode "${s.postcode}" on ${s.name}`);
    }
    if (isZone1to6(s.zone)) {
      assert.ok(s.lat >= 51.2 && s.lat <= 51.8, `Lat out of London bbox for ${s.name}: ${s.lat}`);
      assert.ok(s.lon >= -0.7 && s.lon <= 0.4, `Lon out of London bbox for ${s.name}: ${s.lon}`);
    }
  }
});

test('Battersea Power Station name is preserved and postcodes are fixed', () => {
  const bps = TFL_STATIONS.find((s) => s.name === 'Battersea Power Station');
  assert.ok(bps, 'Missing Battersea Power Station');
  assert.equal(bps.id, '940GZZBPSUST');
  assert.equal(bps.zone, '1');

  const corrupted = TFL_STATIONS.filter(
    (s) => /^battersea power$/i.test(s.name) || /^battersea power$/i.test(s.nearestTube?.name || '')
  );
  assert.deepEqual(corrupted, []);

  assert.equal(TFL_STATIONS.find((s) => s.name === 'Battersea Park')?.nearestTube?.name, 'Battersea Power Station');
  assert.equal(TFL_STATIONS.find((s) => s.name === 'Queenstown Road')?.nearestTube?.name, 'Battersea Power Station');
  assert.equal(TFL_STATIONS.find((s) => s.name === 'Crossharbour')?.postcode, 'E14 9QD');
  assert.equal(TFL_STATIONS.find((s) => s.name === 'Custom House for ExCel')?.postcode, 'E16 1DR');
  assert.equal(TFL_STATIONS.find((s) => s.name === 'George Street')?.postcode, 'CR0 1LA');
});

test('Thameslink tagging covers core and suburban branches without false Rainham (Essex) match', () => {
  const z16Tl = TFL_STATIONS.filter((s) => isZone1to6(s.zone) && s.lines.includes('Thameslink'));
  assert.ok(z16Tl.length >= 70, `Expected >= 70 Z1-6 Thameslink stops, got ${z16Tl.length}`);

  for (const name of [
    "King's Cross St Pancras",
    'Farringdon',
    'City Thameslink',
    'Blackfriars',
    'Elephant & Castle',
    'London Bridge',
    'West Hampstead Thameslink',
    'Mill Hill Broadway',
    'East Croydon',
    'Wimbledon',
    'Sutton',
    'Orpington',
    'Abbey Wood',
    'Woolwich Arsenal',
  ]) {
    const st = TFL_STATIONS.find((s) => s.name === name && s.isNr);
    assert.ok(st, `Missing NR station ${name}`);
    assert.ok(st.lines.includes('Thameslink'), `${name} should be tagged Thameslink`);
  }

  const rainhamEssex = TFL_STATIONS.find((s) => s.name === 'Rainham');
  assert.ok(rainhamEssex);
  assert.equal(rainhamEssex.lines.includes('Thameslink'), false, 'c2c Rainham (Essex) must not be tagged Thameslink');
});

test('nearestTube covers all Zone 1-6 NR stations including DLR, Overground, and Elizabeth line with mode tags', () => {
  const z16Nr = TFL_STATIONS.filter((s) => s.isNr && isZone1to6(s.zone));
  assert.equal(z16Nr.length, 266);
  assert.equal(z16Nr.filter((s) => !s.nearestTube).length, 0);
  assert.equal(z16Nr.filter((s) => !s.nearestTube.mode).length, 0);

  const limehouse = TFL_STATIONS.find((s) => s.name === 'Limehouse');
  assert.equal(limehouse.nearestTube.distM, 0);
  assert.equal(limehouse.nearestTube.mode, 'DLR');

  const greenwich = TFL_STATIONS.find((s) => s.name === 'Greenwich');
  assert.equal(greenwich.nearestTube.distM, 0);
  assert.equal(greenwich.nearestTube.mode, 'DLR');

  const clj = TFL_STATIONS.find((s) => s.name === 'Clapham Junction');
  assert.equal(clj.nearestTube.distM, 0);
  assert.equal(clj.nearestTube.mode, 'Overground');

  const abw = TFL_STATIONS.find((s) => s.name === 'Abbey Wood');
  assert.equal(abw.nearestTube.distM, 0);
  assert.equal(abw.nearestTube.mode, 'Elizabeth line');

  const put = TFL_STATIONS.find((s) => s.name === 'Putney');
  assert.equal(put.nearestTube.name, 'East Putney');
  assert.equal(put.nearestTube.distM, 444);
  assert.equal(put.nearestTube.mode, 'Tube');

  const wandsworth = TFL_STATIONS.find((s) => s.name === 'Wandsworth Town');
  assert.ok(wandsworth.nearestTube.distM > 1200);
});

test('split-gateline hubs keep distinct stable IDs and unique qualifiers', () => {
  const ids = TFL_STATIONS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'Every station id must be unique');

  const expectedCounts = {
    'Edgware Road': 2,
    'Bethnal Green': 2,
    'West Hampstead': 2,
    Hammersmith: 2,
    "Shepherd's Bush": 2,
    Paddington: 3,
  };
  for (const [name, count] of Object.entries(expectedCounts)) {
    const entries = TFL_STATIONS.filter((s) => s.name === name);
    assert.equal(entries.length, count, `${name} should have ${count} distinct entries`);
    const quals = entries.map((e) => e.qualifier);
    assert.ok(quals.every(Boolean), `${name} entries must carry non-empty qualifiers`);
    assert.equal(new Set(quals).size, quals.length, `${name} qualifiers must be unique`);
  }

  assert.equal(TFL_STATIONS.filter((s) => s.pinkReader).length, 18);
});

test('build-tfl-zones security validators reject injection, bad coords, and overlong strings', () => {
  assert.deepEqual(validateFeedDate('2026-10-20'), { feedDate: '2026-10-20', feedTimestamp: '2026-10-20' });
  assert.deepEqual(validateFeedDate('2026-10-20T13:56+00:00'), {
    feedDate: '2026-10-20',
    feedTimestamp: '2026-10-20T13:56+00:00',
  });
  assert.throws(() => validateFeedDate('2026-10-20\nconsole.log(1)'), /control|comment/i);
  assert.throws(() => validateFeedDate('2026-10-20 */ pwn'), /comment/i);
  assert.throws(() => validateFeedDate('2026-13-45'), /calendar|format/i);
  assert.throws(() => validateFeedDate('oct 2026'), /format/i);

  assert.deepEqual(validateStationCoords(51.5, -0.1, '1', 'Test'), [51.5, -0.1]);
  assert.throws(() => validateStationCoords(NaN, -0.1, '1', 'Test'), /Invalid coordinates/);
  assert.throws(() => validateStationCoords(52.5, -0.1, '1', 'Test'), /out of bounds/);
  assert.throws(() => validateStationCoords(51.5, -2.0, '4', 'Test'), /out of bounds/);
  assert.throws(() => validateStationCoords(40.0, -0.1, 'Outside', 'Test'), /out of bounds/);

  assert.equal(sanitizeString('Hello\x00\x07World', 20, 'test'), 'HelloWorld');
  assert.throws(() => sanitizeString('x'.repeat(81), 80, 'name'), /exceeds maximum/);
  assert.equal(validateCrs('put', 'Putney'), 'PUT');
  assert.throws(() => validateCrs('INVALID', 'Bad'), /exceeds maximum/);
  assert.throws(() => validateCrs('12A', 'Bad'), /Invalid CRS/);

  assert.equal(stripStationSuffix('Battersea Power Station'), 'Battersea Power Station');
  assert.equal(stripStationSuffix('Brent Cross West Station'), 'Brent Cross West');
});

test('sync-rdm-knowledgebase endpoint validator and enriched RDM snapshot', () => {
  assert.equal(
    validateRdmEndpoint('https://api1.raildata.org.uk/1010-knowlegebase-stations-xml-feed1_1/4.0/stations.json'),
    'https://api1.raildata.org.uk/1010-knowlegebase-stations-xml-feed1_1/4.0/stations.json'
  );
  assert.throws(() => validateRdmEndpoint('http://api1.raildata.org.uk/feed'), /https:/);
  assert.throws(() => validateRdmEndpoint('https://evil.example/feed'), /host/);
  assert.throws(() => validateRdmEndpoint('https://api1.raildata.org.uk.evil.example/feed'), /host/);
  assert.throws(() => validateRdmEndpoint('https://user:pass@api1.raildata.org.uk/feed'), /credentials/);
  assert.throws(() => validateRdmEndpoint('https://api1.raildata.org.uk:8443/feed'), /port/);

  assert.equal(RDM_STATIONS_META.publisher, 'Rail Delivery Group');
  assert.equal(RDM_STATIONS_META.attribution, 'National Rail');
  assert.match(RDM_STATIONS_META.nonEndorsement, /endorses/i);
  assert.match(RDM_STATIONS_META.disclaimer, /as is/i);
  assert.equal(Object.keys(RDM_STATIONS).length, 67);
  assert.equal(getRdmStationInfo('EAL').pinkReader, true);
  assert.ok(getRdmStationInfo('EAL').lat != null && getRdmStationInfo('EAL').zone === '3');
  assert.ok(getRdmStationInfo('PUT').lat != null && getRdmStationInfo('PUT').zone === '2/3');
});

test('audit-zone-coverage runs cleanly with zero failures', () => {
  const report = runAudit();
  assert.deepEqual(report.failures, []);
  assert.equal(report.totals.allStations, TFL_STATIONS.length);
  assert.equal(report.totals.zone1to6NrMissingNearest, 0);
  assert.ok(report.modesZone1to6.thameslink >= 70);

  const out = execFileSync(process.execPath, [path.join(ROOT_DIR, 'scripts/audit-zone-coverage.mjs'), '--json'], {
    encoding: 'utf8',
  });
  const parsed = JSON.parse(out);
  assert.deepEqual(parsed.failures, []);
});
