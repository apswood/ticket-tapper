#!/usr/bin/env node
/**
 * Deterministic coverage audit for public/js/tfl-zones.js and public/js/rdm-stations.js (TICK-P13-01).
 *
 * Usage:
 *   node scripts/audit-zone-coverage.mjs [--reference <dir>] [--json]
 *
 * Works fully offline against committed snapshots. When --reference <dir> contains
 * TfL Stations.csv (from tfl-stationdata-detailed.zip), also diffs UniqueIds and names.
 */
import fs from 'node:fs';
import path from 'node:path';
import { TFL_STATIONS, TFL_FEED_DATE, TFL_STATIONS_META } from '../public/js/tfl-zones.js';
import { RDM_STATIONS, RDM_STATIONS_META } from '../public/js/rdm-stations.js';
import {
  LONDON_Z16_BBOX,
  UK_OUTER_BBOX,
  OVERGROUND_LINES,
  VALID_STEP_FREE,
  isZone1to6,
  isZone1to3,
  normName,
} from './build-tfl-zones.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const DEFAULT_TFL_DIR = path.resolve(ROOT_DIR, 'data/tfl-station-data');
const POSTCODE_RE = /^[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2}$/i;
const CRS_RE = /^[A-Z]{3}$/;
const SPLIT_HUB_NAMES = ['Bethnal Green', 'Edgware Road', 'Hammersmith', 'Paddington', "Shepherd's Bush", 'West Hampstead'];

function parseCsvSimple(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((v) => v.length > 0)) rows.push(row);
  }
  if (!rows.length) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}

function parseCliArgs(argv) {
  let reference = null;
  let json = false;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') help = true;
    else if (a === '--json') json = true;
    else if (a === '--reference' || a === '-r') reference = argv[++i];
    else if (a.startsWith('--reference=')) reference = a.slice('--reference='.length);
  }
  return { reference, json, help };
}

export function runAudit({ referenceDir = null } = {}) {
  const byZone = {};
  for (const s of TFL_STATIONS) byZone[s.zone] = (byZone[s.zone] || 0) + 1;
  const sortedZones = Object.fromEntries(Object.entries(byZone).sort(([a], [b]) => a.localeCompare(b, 'en-GB')));

  const z16 = TFL_STATIONS.filter((s) => isZone1to6(s.zone));
  const z16Nr = z16.filter((s) => s.isNr);
  const z13Nr = z16Nr.filter((s) => isZone1to3(s.zone));
  const z46Nr = z16Nr.filter((s) => !isZone1to3(s.zone));

  const countModes = (list) => {
    const overgroundByLine = {};
    for (const line of [...OVERGROUND_LINES].sort()) {
      overgroundByLine[line] = list.filter((s) => s.lines.includes(line)).length;
    }
    return {
      tube: list.filter((s) => s.isTube).length,
      dlr: list.filter((s) => s.lines.includes('DLR')).length,
      overground: list.filter((s) => s.lines.some((l) => OVERGROUND_LINES.has(l))).length,
      overgroundByLine,
      elizabethLine: list.filter((s) => s.lines.includes('Elizabeth line')).length,
      tram: list.filter((s) => s.lines.includes('Tram')).length,
      nationalRail: list.filter((s) => s.isNr).length,
      thameslink: list.filter((s) => s.lines.includes('Thameslink')).length,
    };
  };

  // Data integrity checks
  const seenIds = new Set();
  const duplicateIds = [];
  const missingCoords = [];
  const outOfBboxCoords = [];
  const emptyLines = [];
  const invalidPostcodes = [];
  const invalidCrs = [];
  const invalidStepFree = [];
  const byName = new Map();

  for (const s of TFL_STATIONS) {
    if (!s.id || seenIds.has(s.id)) duplicateIds.push(s.id || `<missing:${s.name}>`);
    seenIds.add(s.id);

    if (s.lat == null || s.lon == null || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) {
      missingCoords.push(s.name);
    } else {
      const box = isZone1to6(s.zone) ? LONDON_Z16_BBOX : UK_OUTER_BBOX;
      if (s.lat < box.minLat || s.lat > box.maxLat || s.lon < box.minLon || s.lon > box.maxLon) {
        outOfBboxCoords.push(`${s.name} (${s.lat}, ${s.lon})`);
      }
    }
    if (!s.lines?.length) emptyLines.push(s.name);
    if (s.postcode && !POSTCODE_RE.test(s.postcode)) invalidPostcodes.push(`${s.name}: "${s.postcode}"`);
    if (s.crs && !CRS_RE.test(s.crs)) invalidCrs.push(`${s.name}: "${s.crs}"`);
    if (!VALID_STEP_FREE.has(s.stepFree)) invalidStepFree.push(`${s.name}: "${s.stepFree}"`);
    if (!byName.has(s.name)) byName.set(s.name, []);
    byName.get(s.name).push(s);
  }

  const missingPostcodesZ16 = z16.filter((s) => !s.postcode).map((s) => s.name);
  const missingPostcodesOther = TFL_STATIONS.filter((s) => !isZone1to6(s.zone) && !s.postcode).map((s) => `${s.name} (${s.zone})`);
  const corruptedBattersea = TFL_STATIONS.filter(
    (s) => /^battersea power$/i.test(s.name) || /^battersea power$/i.test(s.nearestTube?.name || '')
  ).map((s) => s.name);

  const duplicateNames = {};
  const unqualifiedDuplicates = [];
  for (const [name, list] of byName.entries()) {
    if (list.length > 1) {
      const quals = list.map((s) => s.qualifier || '');
      duplicateNames[name] = list.map((s) => ({ id: s.id, qualifier: s.qualifier }));
      if (quals.some((q) => !q) || new Set(quals).size !== quals.length) {
        unqualifiedDuplicates.push(name);
      }
    }
  }

  const splitHubStatus = SPLIT_HUB_NAMES.map((name) => {
    const entries = byName.get(name) || [];
    return { name, count: entries.length, ids: entries.map((e) => e.id), qualifiers: entries.map((e) => e.qualifier) };
  });

  const stepFreeCounts = { full: 0, partial: 0, none: 0, unknown: 0 };
  for (const s of TFL_STATIONS) stepFreeCounts[s.stepFree] = (stepFreeCounts[s.stepFree] || 0) + 1;

  const z16NrMissingNearest = z16Nr.filter((s) => !s.nearestTube).map((s) => s.name);
  const z16NrMissingMode = z16Nr.filter((s) => s.nearestTube && !s.nearestTube.mode).map((s) => s.name);
  const z16NrWithCrs = z16Nr.filter((s) => Boolean(s.crs)).length;
  const z16NrMissingCrs = z16Nr.length - z16NrWithCrs;

  // RDM summary
  const rdmEntries = Object.values(RDM_STATIONS);
  const rdmWithCoords = rdmEntries.filter((r) => r.lat != null && r.lon != null).length;
  const rdmWithZone = rdmEntries.filter((r) => Boolean(r.zone)).length;
  const rdmPinkReaders = rdmEntries.filter((r) => r.pinkReader).length;

  // Optional --reference diff against TfL Stations.csv
  let referenceDiff = null;
  if (referenceDir) {
    const resolvedRef = path.resolve(referenceDir);
    const stationsCsv = path.join(resolvedRef, 'Stations.csv');
    if (fs.existsSync(stationsCsv)) {
      const refRows = parseCsvSimple(fs.readFileSync(stationsCsv, 'utf8'));
      const tflNorms = new Set(TFL_STATIONS.map((s) => normName(s.name)));
      const tflIds = new Set(TFL_STATIONS.map((s) => s.id));
      const missingFromBundle = refRows
        .filter((r) => r.Name && r.FareZones && !tflIds.has(r.UniqueId) && !tflNorms.has(normName(r.Name)))
        .map((r) => `${r.UniqueId}: ${r.Name}`);
      referenceDiff = {
        referenceDir: resolvedRef,
        stationsCsvRows: refRows.length,
        missingFromBundle,
      };
    } else {
      referenceDiff = {
        referenceDir: resolvedRef,
        error: `Stations.csv not found in ${resolvedRef}`,
      };
    }
  }

  const localRawDirPresent = fs.existsSync(DEFAULT_TFL_DIR);
  const externalFeedGaps = [
    ...(localRawDirPresent
      ? []
      : ['data/tfl-station-data/ is absent locally (Stations.csv / Platforms.csv / London stations.csv needed for clean-room npm run build:zones rebuild).']),
    ...(z16NrMissingCrs > 0
      ? [`${z16NrMissingCrs} of ${z16Nr.length} Zone 1–6 National Rail stations lack canonical CRS codes pending official RDM / NaPTAN CRS mapping CSV.`]
      : []),
    ...(stepFreeCounts.unknown > 0
      ? [`${stepFreeCounts.unknown} of ${TFL_STATIONS.length} stations report stepFree="unknown" (omitted from TfL step-free graph CSVs and RDM baseline; never guessed).`]
      : []),
    ...(missingPostcodesOther.length > 0
      ? [`${missingPostcodesOther.length} non-Z1–6 stop(s) lack postcodes: ${missingPostcodesOther.join(', ')}.`]
      : []),
    'RDM_STATIONS stays at 50 hubs matching MULTI_TERMINUS_GROUPS in public/js/journey-planner.js (enforced by tests/journey-planner.test.mjs).',
  ];

  const failures = [];
  if (duplicateIds.length) failures.push(`Duplicate/missing IDs: ${duplicateIds.join(', ')}`);
  if (missingCoords.length) failures.push(`Missing coordinates: ${missingCoords.join(', ')}`);
  if (outOfBboxCoords.length) failures.push(`Out-of-bbox coordinates: ${outOfBboxCoords.join(', ')}`);
  if (emptyLines.length) failures.push(`Empty lines: ${emptyLines.join(', ')}`);
  if (missingPostcodesZ16.length) failures.push(`Missing Z1-6 postcodes: ${missingPostcodesZ16.join(', ')}`);
  if (invalidPostcodes.length) failures.push(`Invalid postcodes: ${invalidPostcodes.join(', ')}`);
  if (invalidCrs.length) failures.push(`Invalid CRS codes: ${invalidCrs.join(', ')}`);
  if (invalidStepFree.length) failures.push(`Invalid stepFree values: ${invalidStepFree.join(', ')}`);
  if (corruptedBattersea.length) failures.push(`Corrupted "Battersea Power" references: ${corruptedBattersea.join(', ')}`);
  if (unqualifiedDuplicates.length) failures.push(`Duplicate names missing unique qualifiers: ${unqualifiedDuplicates.join(', ')}`);
  if (z16NrMissingNearest.length) failures.push(`Z1-6 NR missing nearestTube: ${z16NrMissingNearest.length}`);
  if (z16NrMissingMode.length) failures.push(`Z1-6 NR nearestTube missing mode tag: ${z16NrMissingMode.length}`);
  if (!TFL_STATIONS.some((s) => s.name === 'Battersea Power Station')) {
    failures.push('Missing "Battersea Power Station" verbatim entry');
  }

  return {
    meta: TFL_STATIONS_META || { feedDate: TFL_FEED_DATE },
    totals: {
      allStations: TFL_STATIONS.length,
      zone1to6: z16.length,
      zone1to6Nr: z16Nr.length,
      zone1to3Nr: z13Nr.length,
      zone4to6Nr: z46Nr.length,
      zone1to6NrMissingNearest: z16NrMissingNearest.length,
      zone1to6NrWithCrs: z16NrWithCrs,
      zone1to6NrMissingCrs: z16NrMissingCrs,
      pinkReaders: TFL_STATIONS.filter((s) => s.pinkReader).length,
      missingPostcodesZ16: missingPostcodesZ16.length,
      invalidPostcodes: invalidPostcodes.length,
      missingCoords: missingCoords.length,
      emptyLines: emptyLines.length,
    },
    byZone: sortedZones,
    modesZone1to6: countModes(z16),
    modesAll: countModes(TFL_STATIONS),
    stepFree: stepFreeCounts,
    splitHubStatus,
    duplicateNames,
    rdm: {
      stationCount: rdmEntries.length,
      withCoords: rdmWithCoords,
      withZone: rdmWithZone,
      pinkReaders: rdmPinkReaders,
      source: RDM_STATIONS_META.source,
    },
    referenceDiff,
    externalFeedGaps,
    failures,
  };
}

function formatTextReport(report) {
  const lines = [
    `Zone 1-6 Station Coverage Audit (TfL feed: ${report.meta.feedDate}, Thameslink snapshot: ${report.meta.thameslinkSnapshotDate || 'n/a'})`,
    `Total stations: ${report.totals.allStations} | Zones 1-6: ${report.totals.zone1to6}`,
    `Z1-6 NR: ${report.totals.zone1to6Nr} (Z1-3: ${report.totals.zone1to3Nr}, Z4-6: ${report.totals.zone4to6Nr}) | Missing nearestTube: ${report.totals.zone1to6NrMissingNearest}`,
    `Z1-6 NR with CRS: ${report.totals.zone1to6NrWithCrs}/${report.totals.zone1to6Nr} (missing: ${report.totals.zone1to6NrMissingCrs})`,
    `Missing coords: ${report.totals.missingCoords} | Empty lines: ${report.totals.emptyLines} | Missing Z1-6 postcodes: ${report.totals.missingPostcodesZ16} | Invalid postcodes: ${report.totals.invalidPostcodes}`,
    `Pink card readers: ${report.totals.pinkReaders} | Step-free: full=${report.stepFree.full}, partial=${report.stepFree.partial}, none=${report.stepFree.none}, unknown=${report.stepFree.unknown}`,
    '',
    'Counts by zone:',
    ...Object.entries(report.byZone).map(([z, c]) => `  ${z}: ${c}`),
    '',
    'Modes (Zone 1-6 / All):',
    `  Tube: ${report.modesZone1to6.tube} / ${report.modesAll.tube}`,
    `  DLR: ${report.modesZone1to6.dlr} / ${report.modesAll.dlr}`,
    `  Overground: ${report.modesZone1to6.overground} / ${report.modesAll.overground}`,
    ...Object.entries(report.modesZone1to6.overgroundByLine).map(([l, c]) => `    - ${l}: ${c} / ${report.modesAll.overgroundByLine[l]}`),
    `  Elizabeth line: ${report.modesZone1to6.elizabethLine} / ${report.modesAll.elizabethLine}`,
    `  Tram: ${report.modesZone1to6.tram} / ${report.modesAll.tram}`,
    `  National Rail: ${report.modesZone1to6.nationalRail} / ${report.modesAll.nationalRail}`,
    `  Thameslink: ${report.modesZone1to6.thameslink} / ${report.modesAll.thameslink}`,
    '',
    'Split-gateline hubs:',
    ...report.splitHubStatus.map((h) => `  ${h.name} (${h.count}): ${h.ids.map((id, i) => `${id} [${h.qualifiers[i]}]`).join(', ')}`),
    '',
    `RDM stations: ${report.rdm.stationCount} (${report.rdm.withCoords} with verified coords, ${report.rdm.withZone} with zone, ${report.rdm.pinkReaders} pink readers, source=${report.rdm.source})`,
  ];
  if (report.referenceDiff) {
    lines.push('');
    if (report.referenceDiff.error) {
      lines.push(`Reference diff: ${report.referenceDiff.error}`);
    } else {
      lines.push(
        `Reference diff (${report.referenceDiff.referenceDir}): ${report.referenceDiff.stationsCsvRows} Stations.csv rows, ${report.referenceDiff.missingFromBundle.length} missing from bundle`
      );
      for (const m of report.referenceDiff.missingFromBundle) lines.push(`  - ${m}`);
    }
  }
  lines.push('', 'External-feed gaps & notes:', ...report.externalFeedGaps.map((g) => `  - ${g}`));
  if (report.failures.length) {
    lines.push('', 'AUDIT FAILURES:', ...report.failures.map((f) => `  ! ${f}`));
  } else {
    lines.push('', 'Integrity checks: PASS');
  }
  return lines.join('\n');
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isDirectRun) {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    console.log('Usage: node scripts/audit-zone-coverage.mjs [--reference <dir>] [--json]');
    process.exit(0);
  }
  const report = runAudit({ referenceDir: cli.reference });
  console.log(cli.json ? JSON.stringify(report, null, 2) : formatTextReport(report));
  if (report.failures.length > 0) process.exit(1);
}
