// Builds public/js/tfl-zones.js from official TfL detailed station data CSVs + London stations.csv
// Attribution: Powered by TfL Open Data (Open Government Licence v2).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { STATIONS } from '../public/js/data.js';
import { NR_CRS_MAP } from '../public/js/tfl-lookup.js';
import { PATTERN_STATION_NAMES } from '../public/js/line-patterns.js';
import { RDM_STATIONS } from '../public/js/rdm-stations.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const DEFAULT_SRC_DIR = path.resolve(ROOT_DIR, 'data/tfl-station-data');
const DEFAULT_OUT_FILE = path.resolve(ROOT_DIR, 'public/js/tfl-zones.js');

export const MAX_FIELD_LENGTHS = Object.freeze({
  id: 40,
  name: 80,
  qualifier: 64,
  zone: 32,
  linesText: 200,
  postcode: 16,
  crs: 3,
});

export const LONDON_Z16_BBOX = Object.freeze({ minLat: 51.2, maxLat: 51.8, minLon: -0.7, maxLon: 0.4 });
export const UK_OUTER_BBOX = Object.freeze({ minLat: 49.8, maxLat: 60.9, minLon: -8.7, maxLon: 1.8 });

export const VALID_STEP_FREE = new Set(['full', 'partial', 'none', 'unknown']);

export const LINE_LABELS = {
  bakerloo: 'Bakerloo',
  central: 'Central',
  circle: 'Circle',
  district: 'District',
  'hammersmith-city': 'Hammersmith & City',
  jubilee: 'Jubilee',
  metropolitan: 'Metropolitan',
  northern: 'Northern',
  piccadilly: 'Piccadilly',
  victoria: 'Victoria',
  'waterloo-city': 'Waterloo & City',
  elizabeth: 'Elizabeth line',
  dlr: 'DLR',
  liberty: 'Liberty',
  lioness: 'Lioness',
  mildmay: 'Mildmay',
  suffragette: 'Suffragette',
  weaver: 'Weaver',
  windrush: 'Windrush',
  thameslink: 'Thameslink',
  'national-rail': 'National Rail',
  tram: 'Tram',
  'london-cable-car': 'IFS Cloud Cable Car',
};

export const TUBE_LINES = new Set([
  'Bakerloo',
  'Central',
  'Circle',
  'District',
  'Hammersmith & City',
  'Jubilee',
  'Metropolitan',
  'Northern',
  'Piccadilly',
  'Victoria',
  'Waterloo & City',
]);

export const OVERGROUND_LINES = new Set([
  'Liberty',
  'Lioness',
  'Mildmay',
  'Suffragette',
  'Weaver',
  'Windrush',
]);

// TfL Stations.csv hubs with on-site National Rail services lacking a national-rail row in PlatformServices.csv
const EXTRA_NR_TFL_IDS = new Set(['HUBWAT', 'HUBLEW', '940GZZDLSIT']);

// WCML/ECML/MML/BML/SWML/PDL/WRL stations already modelled directly in public/js/data.js STATIONS
const MAIN_DATA_EXCLUDED_NORM = new Set([
  'euston',
  'kings cross st pancras',
  'moorgate',
  'finsbury park',
  'victoria',
  'london bridge',
  'waterloo',
]);

// London stations.csv names that duplicate an entry already in TfL Stations.csv under another name
const LONDON_CSV_ALIASES = new Map([
  ['crossharbour and london arena', 'crossharbour'],
  ['custom house', 'custom house for excel'],
  ['kings cross', 'kings cross st pancras'],
  ['kings cross st pancras', 'kings cross st pancras'],
  ['st pancras', 'kings cross st pancras'],
]);

// Official TfL names whose trailing "Station" is part of the actual station name
const PRESERVE_STATION_SUFFIX = new Set(['battersea power station']);

// Verified postcodes missing or mistyped in source CSVs (official TfL / Visit London / Royal Mail area records)
const VERIFIED_POSTCODE_FIXES = new Map([
  ['crossharbour', 'E14 9QD'],
  ['custom house for excel', 'E16 1DR'],
  ['george street', 'CR0 1LA'],
]);

// Official TfL pink card reader (route validator) stations list (tfl.gov.uk, checked 2026-12-20)
export const PINK_READER_NORMS = new Set([
  'blackhorse road',
  'canada water',
  'clapham junction',
  'ealing broadway',
  'gospel oak',
  'gunnersbury',
  'hackney central',
  'hackney downs',
  'highbury and islington',
  'kensington',
  'rayners lane',
  'richmond',
  'stratford',
  'surrey quays',
  'west brompton',
  'whitechapel',
  'willesden junction',
  'wimbledon',
]);

// Official TfL Unified API Line/thameslink/StopPoints matches (verified by proximity <= 600 m, snapshot 2026-12-20).
// Rainham (Kent, 910GRAINHMK) is intentionally excluded so c2c Rainham (Essex, Z6) is not falsely tagged.
export const VERIFIED_THAMESLINK_SNAPSHOT_DATE = '2026-12-20';
export const VERIFIED_THAMESLINK_NORMS = new Set([
  'abbey wood',
  'alexandra palace',
  'barnehurst',
  'beckenham hill',
  'beckenham junction',
  'bellingham',
  'bexleyheath',
  'bickley',
  'blackfriars',
  'blackheath',
  'brent cross west',
  'bromley south',
  'carshalton',
  'catford',
  'charlton',
  'city thameslink',
  'coulsdon south',
  'cricklewood',
  'crofton park',
  'cuffley',
  'dartford',
  'denmark hill',
  'deptford',
  'east croydon',
  'elephant and castle',
  'elstree and borehamwood',
  'eltham',
  'enfield chase',
  'farringdon',
  'finsbury park',
  'gordon hill',
  'greenwich',
  'hackbridge',
  'hadley wood',
  'harringay',
  'haydons road',
  'hendon',
  'herne hill',
  'kentish town',
  'kings cross st pancras',
  'lewisham',
  'london bridge',
  'loughborough junction',
  'maze hill',
  'mill hill broadway',
  'mitcham eastfields',
  'mitcham junction',
  'morden south',
  'new barnet',
  'new southgate',
  'norwood junction',
  'nunhead',
  'oakleigh park',
  'orpington',
  'palmers green',
  'peckham rye',
  'petts wood',
  'plumstead',
  'purley',
  'ravensbourne',
  'riddlesdown',
  'sanderstead',
  'shortlands',
  'slade green',
  'south croydon',
  'south merton',
  'st helier',
  'st mary cray',
  'streatham',
  'sutton',
  'sutton common',
  'swanley',
  'tooting',
  'tulse hill',
  'upper warlingham',
  'victoria',
  'west hampstead thameslink',
  'west sutton',
  'westcombe park',
  'whyteleafe',
  'wimbledon',
  'wimbledon chase',
  'winchmore hill',
  'woolwich arsenal',
]);

// Official TfL child NaPTAN records for split-gateline hubs that Stations.csv merges under a HUB* ID.
// Coords & lines sourced directly from https://api.tfl.gov.uk/StopPoint/{HUB*} (snapshot 2026-12-20).
export const SPLIT_GATELINE_HUBS = Object.freeze({
  HUBHMS: [
    {
      id: '940GZZLUHSD',
      name: 'Hammersmith',
      qualifier: 'District & Piccadilly',
      zone: '2',
      lines: ['District', 'Piccadilly'],
      postcode: 'W6 9YA',
      isNr: false,
      isTube: true,
      lat: 51.4923,
      lon: -0.22362,
      platformMatch: (pLines) => pLines.some((l) => l === 'district' || l === 'piccadilly'),
    },
    {
      id: '940GZZLUHSC',
      name: 'Hammersmith',
      qualifier: 'Circle & Hammersmith & City',
      zone: '2',
      lines: ['Circle', 'Hammersmith & City'],
      postcode: 'W6 9YA',
      isNr: false,
      isTube: true,
      lat: 51.49339,
      lon: -0.22503,
      platformMatch: (pLines) => pLines.some((l) => l === 'circle' || l === 'hammersmith-city'),
    },
  ],
  HUBSPB: [
    {
      id: '940GZZLUSBC',
      name: "Shepherd's Bush",
      qualifier: 'Central',
      zone: '2',
      lines: ['Central'],
      postcode: 'W12 8LH',
      isNr: false,
      isTube: true,
      lat: 51.50438,
      lon: -0.21881,
      platformMatch: (pLines) => pLines.includes('central'),
    },
    {
      id: '910GSHPDSB',
      name: "Shepherd's Bush",
      qualifier: 'Overground & National Rail',
      zone: '2',
      lines: ['Mildmay', 'National Rail'],
      postcode: 'W12 8LH',
      isNr: true,
      isTube: false,
      crs: 'SPB',
      lat: 51.50529,
      lon: -0.21765,
      platformMatch: (pLines) => pLines.some((l) => l === 'mildmay' || l === 'national-rail'),
    },
  ],
  HUBPAD: [
    {
      id: '940GZZLUPAC',
      name: 'Paddington',
      qualifier: 'Bakerloo, Circle & District',
      zone: '1',
      lines: ['Bakerloo', 'Circle', 'District'],
      postcode: 'W2 1RH',
      isNr: false,
      isTube: true,
      lat: 51.51658,
      lon: -0.17569,
      platformMatch: (pLines) => pLines.some((l) => l === 'bakerloo' || l === 'district'),
    },
    {
      id: '940GZZLUPAH',
      name: 'Paddington',
      qualifier: 'Circle & Hammersmith & City',
      zone: '1',
      lines: ['Circle', 'Hammersmith & City'],
      postcode: 'W2 1RH',
      isNr: false,
      isTube: true,
      lat: 51.51819,
      lon: -0.17831,
      platformMatch: (pLines) => pLines.includes('hammersmith-city'),
    },
    {
      id: '910GPADTON',
      name: 'Paddington',
      qualifier: 'Elizabeth line & National Rail',
      zone: '1',
      lines: ['Elizabeth line', 'National Rail'],
      postcode: 'W2 1RH',
      isNr: true,
      isTube: false,
      crs: 'PAD',
      lat: 51.516,
      lon: -0.17617,
      platformMatch: (pLines) => pLines.some((l) => l === 'elizabeth' || l === 'national-rail'),
    },
  ],
});

// Qualifiers for stations that already have distinct rows in Stations.csv / London stations.csv
const EXPLICIT_QUALIFIERS_BY_ID = new Map([
  ['940GZZLUERB', 'Bakerloo'],
  ['940GZZLUERC', 'Circle, District & Hammersmith & City'],
  ['940GZZLUBLG', 'Central'],
  ['910GBTHNLGR', 'Weaver'],
  ['940GZZLUWHP', 'Jubilee'],
  ['910GWHMDSTD', 'Mildmay'],
  ['910GWHMPSTM', 'Thameslink'],
]);

const EXPLICIT_QUALIFIERS_BY_NORM = new Map([
  ['bethnal green rail', 'National Rail'],
  ['west hampstead thameslink', 'Thameslink'],
]);

// --- Security & validation helpers ---

export function stripControlChars(value) {
  return String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, '');
}

export function sanitizeString(value, maxLen, fieldName = 'field') {
  const cleaned = stripControlChars(value).trim();
  if (cleaned.length > maxLen) {
    throw new Error(`Invalid ${fieldName}: length ${cleaned.length} exceeds maximum ${maxLen}`);
  }
  return cleaned;
}

export function validateFeedDate(raw) {
  if (typeof raw !== 'string') {
    throw new Error('Invalid FeedStartDate: expected a string');
  }
  if (/[\u0000-\u001F\u007F]/.test(raw) || /\/\/|\/\*|\*\//.test(raw)) {
    throw new Error(`Invalid FeedStartDate: disallowed control or comment characters in "${stripControlChars(raw).slice(0, 40)}"`);
  }
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/);
  if (!match) {
    throw new Error(`Invalid FeedStartDate format: "${trimmed.slice(0, 40)}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    throw new Error(`Invalid FeedStartDate calendar date: "${trimmed.slice(0, 10)}"`);
  }
  return { feedDate: trimmed.slice(0, 10), feedTimestamp: trimmed };
}

export function isZone1to6(zone) {
  return /^(1|1\/2|2|2\/3|3|3\/4|3\/Trams fare zone|4|4\/5|4\/Trams fare zone|5|5\/6|5\/Trams fare zone|6|6\/7)$/.test(
    String(zone || '')
  );
}

export function isZone1to3(zone) {
  return /^(1|1\/2|2|2\/3|3|3\/4|3\/Trams fare zone)$/.test(String(zone || ''));
}

export function validateStationCoords(lat, lon, zone, name = '') {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(`Invalid coordinates for "${name}": lat=${lat}, lon=${lon}`);
  }
  const box = isZone1to6(zone) ? LONDON_Z16_BBOX : UK_OUTER_BBOX;
  if (lat < box.minLat || lat > box.maxLat || lon < box.minLon || lon > box.maxLon) {
    throw new Error(
      `Coordinates out of bounds for "${name}" (zone "${zone}"): (${lat}, ${lon}) outside [${box.minLat}..${box.maxLat}, ${box.minLon}..${box.maxLon}]`
    );
  }
  return [+lat.toFixed(5), +lon.toFixed(5)];
}

export function validateCrs(crs, name = '') {
  const cleaned = sanitizeString(crs || '', MAX_FIELD_LENGTHS.crs, `crs(${name})`).toUpperCase();
  if (cleaned && !/^[A-Z]{3}$/.test(cleaned)) {
    throw new Error(`Invalid CRS code "${cleaned}" for "${name}"`);
  }
  return cleaned;
}

export function stripStationSuffix(rawName) {
  const cleaned = sanitizeString(rawName, MAX_FIELD_LENGTHS.name, 'station name');
  if (PRESERVE_STATION_SUFFIX.has(cleaned.toLowerCase())) {
    return cleaned;
  }
  return cleaned.replace(/\s+Station$/i, '').trim();
}

export function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\./g, '')
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\bstation\b/g, '')
    .replace(/\bunderground\b/g, '')
    .replace(/\bdlr\b/g, '')
    .replace(/\btram stop\b/g, '')
    .replace(/[&]/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugifyId(name) {
  return normName(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function normalizeZoneString(raw) {
  if (!raw) return '';
  if (/outside/i.test(raw)) return 'Outside';
  const parts = raw
    .split(/[|,/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const uniq = [...new Set(parts)].sort((a, b) => Number(a) - Number(b));
  return uniq.join('/');
}

export function isTflRailServed(station) {
  if (!station) return false;
  if (station.isTube) return true;
  const lines = station.lines || [];
  return lines.some((l) => l === 'DLR' || l === 'Elizabeth line' || OVERGROUND_LINES.has(l));
}

export function getPrimaryRailMode(station) {
  if (!station) return '';
  const lines = station.lines || [];
  if (station.isTube) return 'Tube';
  if (lines.includes('Elizabeth line')) return 'Elizabeth line';
  if (lines.includes('DLR')) return 'DLR';
  if (lines.some((l) => OVERGROUND_LINES.has(l))) return 'Overground';
  if (lines.includes('Tram')) return 'Tram';
  if (station.isNr) return 'National Rail';
  return '';
}

export function haversineMetres(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseCsv(text) {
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
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (r[idx] ?? '').trim();
    });
    return obj;
  });
}

function readOptionalCsv(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return parseCsv(fs.readFileSync(filePath, 'utf8'));
}

function buildCommittedCrsLookup() {
  const byExactName = new Map();
  const byNorm = new Map();
  const add = (name, crs) => {
    if (!name || !/^[A-Z]{3}$/.test(crs)) return;
    if (!byExactName.has(name.toLowerCase())) byExactName.set(name.toLowerCase(), crs);
    const k = normName(name.replace(/^london\s+/i, ''));
    if (k && !byNorm.has(k)) byNorm.set(k, crs);
  };
  for (const [name, v] of Object.entries(NR_CRS_MAP)) add(name, v.crs);
  for (const s of STATIONS) if (s.route !== 'CROSS') add(s.name, s.crs);
  for (const r of Object.values(RDM_STATIONS)) add(r.name, r.crs);
  for (const [crs, name] of Object.entries(PATTERN_STATION_NAMES)) add(name, crs);
  // Explicit disambiguations where committed modules share a normalized base name
  byExactName.set("king's cross st pancras", 'KGX');
  byExactName.set('west hampstead thameslink', 'WHP');
  return { byExactName, byNorm };
}

function lookupCommittedCrs(station, crsLookup) {
  // Never attach a NR CRS code to a non-NR Tube-only split-gateline sibling (e.g. Bethnal Green Central, West Hampstead Jubilee)
  if (!station.isNr && !station.lines.includes('Elizabeth line') && !station.lines.some((l) => OVERGROUND_LINES.has(l))) {
    return '';
  }
  if (station.name === 'Bethnal Green Rail') return '';
  if (station.name === 'Bethnal Green' && !station.lines.includes('Weaver')) return '';
  if (station.name === 'West Hampstead' && !station.lines.includes('Mildmay')) return '';
  if (station.name === "Shepherd's Bush" && !station.isNr) return '';
  if (station.name === 'Paddington' && !station.isNr) return '';
  if (station.name === 'Rainham') return ''; // Exclude Kent/Essex ambiguity unless sourced directly from RDM/NaPTAN

  const exact = crsLookup.byExactName.get(station.name.toLowerCase());
  if (exact) return exact;
  return crsLookup.byNorm.get(normName(station.name)) || '';
}

function buildStepFreeGraph(sameLevelPaths, rampRoutes, lifts) {
  const adj = new Map();
  const addEdge = (a, b) => {
    if (!a || !b) return;
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a).add(b);
    adj.get(b).add(a);
  };
  for (const e of sameLevelPaths) addEdge(e.From, e.To);
  for (const e of rampRoutes) addEdge(e.From, e.To);
  for (const l of lifts) {
    const nodes = [l.FromAreas, l.IntermediateAreas, l.IntermediateAreas2, l.ToAreas]
      .flatMap((s) => String(s || '').split('|').map((x) => x.trim()).filter(Boolean));
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        addEdge(nodes[i], nodes[j]);
      }
    }
  }
  return adj;
}

export function classifyStepFreeForPlatforms(outsideNodeId, platformIds, adj) {
  if (!outsideNodeId || !platformIds.length || !adj || !adj.has(outsideNodeId)) return 'unknown';
  const visited = new Set([outsideNodeId]);
  const queue = [outsideNodeId];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const nexts = adj.get(cur);
    if (!nexts) continue;
    for (const nxt of nexts) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  const reached = platformIds.filter((pid) => visited.has(pid)).length;
  if (reached === platformIds.length) return 'full';
  if (reached > 0) return 'partial';
  return 'none';
}

export function computeNearestRail(stations) {
  // Candidates: Tube, DLR, Overground (6 lines), and Elizabeth line.
  // Thames/rail barrier filtering is handled downstream by walk-barriers.js (TICK-P13-07).
  const railCandidates = stations.filter((s) => isTflRailServed(s) && s.lat != null && s.lon != null);
  for (const s of stations) {
    if (!s.isNr || !isZone1to6(s.zone) || s.lat == null || s.lon == null) {
      s.nearestTube = null;
      continue;
    }
    if (isTflRailServed(s)) {
      s.nearestTube = [s.name, s.zone, 0, 0, getPrimaryRailMode(s)];
      continue;
    }
    let best = null;
    for (const c of railCandidates) {
      const d = haversineMetres(s.lat, s.lon, c.lat, c.lon);
      if (!best || d < best.d) best = { c, d };
    }
    if (best) {
      const distM = Math.round(best.d);
      const walkMin = Math.max(1, Math.round((distM * 1.25) / 80));
      s.nearestTube = [best.c.name, best.c.zone, distM, walkMin, getPrimaryRailMode(best.c)];
    } else {
      s.nearestTube = null;
    }
  }
  return stations;
}

function loadThameslinkSetFromJson(jsonPath, stations) {
  if (!jsonPath) return { norms: VERIFIED_THAMESLINK_NORMS, snapshotDate: VERIFIED_THAMESLINK_SNAPSHOT_DATE, matchedIds: null };
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const stops = Array.isArray(raw) ? raw : raw.stopPoints || [];
  const matchedIds = new Set();
  for (const tlStop of stops) {
    const lat = Number(tlStop.lat);
    const lon = Number(tlStop.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    let best = null;
    for (const st of stations) {
      if (!st.isNr || st.lat == null || st.lon == null) continue;
      const d = haversineMetres(lat, lon, st.lat, st.lon);
      if (d <= 600 && (!best || d < best.d)) best = { st, d };
    }
    if (best) matchedIds.add(best.st.id);
  }
  return { norms: null, snapshotDate: VERIFIED_THAMESLINK_SNAPSHOT_DATE, matchedIds };
}

export function buildTflZonesModule(merged, meta = {}) {
  const { feedDate, feedTimestamp } = validateFeedDate(meta.feedTimestamp || meta.feedDate || '2026-10-20');
  const tlDate = validateFeedDate(meta.thameslinkSnapshotDate || VERIFIED_THAMESLINK_SNAPSHOT_DATE).feedDate;
  const seenIds = new Set();

  const compact = merged.map((raw) => {
    const id = sanitizeString(raw.id || '', MAX_FIELD_LENGTHS.id, 'id');
    if (!id) throw new Error(`Missing stable station id for "${raw.name}"`);
    if (seenIds.has(id)) throw new Error(`Duplicate stable station id detected: "${id}"`);
    seenIds.add(id);

    const name = stripStationSuffix(raw.name);
    const qualifier = sanitizeString(raw.qualifier || '', MAX_FIELD_LENGTHS.qualifier, `qualifier(${id})`);
    const zone = sanitizeString(raw.zone, MAX_FIELD_LENGTHS.zone, `zone(${id})`);
    const linesArr = (raw.lines || []).map((l) => sanitizeString(l, 40, `line(${id})`)).filter(Boolean);
    const linesText = sanitizeString(linesArr.join(' · '), MAX_FIELD_LENGTHS.linesText, `linesText(${id})`);
    const postcode = sanitizeString(raw.postcode || '', MAX_FIELD_LENGTHS.postcode, `postcode(${id})`);
    const crs = validateCrs(raw.crs || '', name);
    const stepFree = VALID_STEP_FREE.has(raw.stepFree) ? raw.stepFree : 'unknown';
    const [lat, lon] = validateStationCoords(raw.lat, raw.lon, zone, name);

    let nt = null;
    if (raw.nearestTube) {
      nt = [
        stripStationSuffix(raw.nearestTube[0]),
        sanitizeString(raw.nearestTube[1], MAX_FIELD_LENGTHS.zone, `nearestTube.zone(${id})`),
        Math.round(Number(raw.nearestTube[2])),
        Math.round(Number(raw.nearestTube[3])),
        sanitizeString(raw.nearestTube[4] || '', 24, `nearestTube.mode(${id})`),
      ];
      if (!Number.isFinite(nt[2]) || nt[2] < 0 || !Number.isFinite(nt[3]) || nt[3] < 0) {
        throw new Error(`Invalid nearestTube distance/walkMin for "${name}"`);
      }
    }

    const flags = (raw.isNr ? 1 : 0) | (raw.isTube ? 2 : 0) | (raw.pinkReader ? 4 : 0);
    return [name, zone, linesText, postcode, flags, lat, lon, nt, id, qualifier, crs, stepFree];
  });

  const outMeta = {
    feedDate,
    feedTimestamp,
    thameslinkSnapshotDate: tlDate,
    source: sanitizeString(meta.source || 'TfL Station Data Detailed CSV + London stations directory', 120, 'source'),
    attribution: 'Powered by TfL Open Data',
    licence: 'Open Government Licence v2 (TfL Open Data)',
    stationCount: compact.length,
  };

  return `// Auto-generated from official TfL station data (Feed: ${feedTimestamp}) + London stations directory
// Attribution: Powered by TfL Open Data (Open Government Licence v2). Thameslink snapshot: ${tlDate}.
// Total stations: ${compact.length}
export const TFL_FEED_DATE = ${JSON.stringify(feedDate)};

export const TFL_STATIONS_META = ${JSON.stringify(outMeta)};

// Tuple format: [name, zone, lines, postcode, flags, lat, lon, nearestTube, id, qualifier, crs, stepFree]
// flags: bit 1 = isNr, bit 2 = isTube, bit 4 = pinkReader
// nearestTube = [name, zone, distM, walkMin, mode] | null
const RAW_TFL_STATIONS = ${JSON.stringify(compact)};

export const TFL_STATIONS = RAW_TFL_STATIONS.map(([name, zone, lines, postcode, flags, lat, lon, nt, id, qualifier, crs, stepFree]) => ({
  id,
  name,
  qualifier: qualifier || '',
  zone,
  lines: lines ? lines.split(' · ') : [],
  linesText: lines,
  postcode,
  isNr: Boolean(flags & 1),
  isTube: Boolean(flags & 2),
  pinkReader: Boolean(flags & 4),
  crs: crs || '',
  stepFree: stepFree || 'unknown',
  lat,
  lon,
  nearestTube: nt ? { name: nt[0], zone: nt[1], distM: nt[2], walkMin: nt[3], mode: nt[4] || '' } : null,
}));
`;
}

function parseCliArgs(argv) {
  let input = null;
  let output = null;
  let base = null;
  let thameslinkJson = null;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--input' || arg === '-i') input = argv[++i];
    else if (arg.startsWith('--input=')) input = arg.slice('--input='.length);
    else if (arg === '--output' || arg === '-o') output = argv[++i];
    else if (arg.startsWith('--output=')) output = arg.slice('--output='.length);
    else if (arg === '--base') base = argv[++i];
    else if (arg.startsWith('--base=')) base = arg.slice('--base='.length);
    else if (arg === '--thameslink-json') thameslinkJson = argv[++i];
    else if (arg.startsWith('--thameslink-json=')) thameslinkJson = arg.slice('--thameslink-json='.length);
    else if (!arg.startsWith('-') && !input) input = arg;
  }
  return { input, output, base, thameslinkJson, help };
}

async function runCli() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    console.log('Usage: node scripts/build-tfl-zones.mjs [--input <dir>] [--output <file>] [--base <tfl-zones.js>] [--thameslink-json <file>]');
    console.log('Env vars: TFL_DATA_DIR, TFL_ZONES_OUT');
    console.log(`Defaults: --input ${DEFAULT_SRC_DIR} --output ${DEFAULT_OUT_FILE}`);
    console.log('Audit committed snapshot without raw CSVs: node scripts/audit-zone-coverage.mjs');
    process.exit(0);
  }

  const SRC_DIR = path.resolve(cli.input || process.env.TFL_DATA_DIR || DEFAULT_SRC_DIR);
  const OUT_FILE = path.resolve(cli.output || process.env.TFL_ZONES_OUT || DEFAULT_OUT_FILE);

  if (!fs.existsSync(SRC_DIR)) {
    console.error(`TfL station data directory not found: ${SRC_DIR}`);
    console.error('Pass --input <dir> or set TFL_DATA_DIR to the directory containing Platforms.csv, PlatformServices.csv, StationPoints.csv, Stations.csv, FeedInfo.csv, and London stations.csv.');
    console.error('To inspect the committed snapshot offline without raw CSVs, run: node scripts/audit-zone-coverage.mjs');
    process.exit(1);
  }

  const londonCsvPath = path.join(SRC_DIR, 'London stations.csv');
  const hasLondonCsv = fs.existsSync(londonCsvPath);
  let baseStations = [];
  if (!hasLondonCsv) {
    if (!cli.base) {
      console.error(`London stations.csv not found in ${SRC_DIR}.`);
      console.error('Provide London stations.csv or pass --base public/js/tfl-zones.js to preserve suburban National Rail & Tram rows.');
      process.exit(1);
    }
    const baseMod = await import(pathToFileURL(path.resolve(cli.base)).href);
    baseStations = baseMod.TFL_STATIONS || [];
  }

  const platforms = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'Platforms.csv'), 'utf8'));
  const platToStation = new Map();
  const platsByStation = new Map();
  for (const p of platforms) {
    if (p.UniqueId && p.StationUniqueId) {
      platToStation.set(p.UniqueId, p.StationUniqueId);
      if (!platsByStation.has(p.StationUniqueId)) platsByStation.set(p.StationUniqueId, []);
      platsByStation.get(p.StationUniqueId).push(p.UniqueId);
    }
  }

  const services = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'PlatformServices.csv'), 'utf8'));
  const stationLines = new Map();
  const platLinesRaw = new Map();
  for (const sv of services) {
    const stId = platToStation.get(sv.PlatformUniqueId);
    if (!stId || !sv.Line) continue;
    if (!stationLines.has(stId)) stationLines.set(stId, new Set());
    stationLines.get(stId).add(LINE_LABELS[sv.Line] || sv.Line);
    if (!platLinesRaw.has(sv.PlatformUniqueId)) platLinesRaw.set(sv.PlatformUniqueId, []);
    platLinesRaw.get(sv.PlatformUniqueId).push(sv.Line);
  }

  const points = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'StationPoints.csv'), 'utf8'));
  const stationPointBuckets = new Map();
  for (const pt of points) {
    const lat = parseFloat(pt.Lat);
    const lon = parseFloat(pt.Lon);
    if (!pt.StationUniqueId || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (!stationPointBuckets.has(pt.StationUniqueId)) {
      stationPointBuckets.set(pt.StationUniqueId, { rail: [], all: [] });
    }
    const bucket = stationPointBuckets.get(pt.StationUniqueId);
    bucket.all.push([lat, lon]);
    if (!/^Bus\b/i.test(pt.AreaName || '')) bucket.rail.push([lat, lon]);
  }
  const stationCoords = new Map();
  for (const [id, bucket] of stationPointBuckets.entries()) {
    const pts = bucket.rail.length ? bucket.rail : bucket.all;
    const lat = +(pts.reduce((s, p) => s + p[0], 0) / pts.length).toFixed(5);
    const lon = +(pts.reduce((s, p) => s + p[1], 0) / pts.length).toFixed(5);
    stationCoords.set(id, [lat, lon]);
  }

  // Optional step-free graph from official TfL detailed CSVs
  const slp = readOptionalCsv(path.join(SRC_DIR, 'SameLevelPaths.csv'));
  const ramps = readOptionalCsv(path.join(SRC_DIR, 'RampRoutes.csv'));
  const lifts = readOptionalCsv(path.join(SRC_DIR, 'Lifts.csv'));
  const stepFreeAdj = slp.length || ramps.length || lifts.length ? buildStepFreeGraph(slp, ramps, lifts) : null;

  const londonRows = hasLondonCsv ? parseCsv(fs.readFileSync(londonCsvPath, 'utf8')) : [];
  const londonByNorm = new Map();
  for (const r of londonRows) {
    const k = normName(r.Station);
    if (!londonByNorm.has(k)) londonByNorm.set(k, r);
  }
  const baseByNorm = new Map();
  for (const b of baseStations) {
    const k = normName(b.name);
    if (!baseByNorm.has(k)) baseByNorm.set(k, b);
  }

  const tflRows = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'Stations.csv'), 'utf8'));
  const feedInfo = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'FeedInfo.csv'), 'utf8'))[0] || {};
  const { feedDate, feedTimestamp } = validateFeedDate(feedInfo.FeedStartDate || '2026-10-20');

  const merged = [];
  const seenNorm = new Set();

  for (const r of tflRows) {
    const zone = normalizeZoneString(r.FareZones);
    if (!r.Name || !zone) continue;
    const cleanName = stripStationSuffix(r.Name);
    const key = normName(cleanName);
    seenNorm.add(key);

    const extra = londonByNorm.get(key);
    const baseMatch = baseByNorm.get(key);
    const postcodeRaw = extra?.Postcode || baseMatch?.postcode || '';
    const postcode = VERIFIED_POSTCODE_FIXES.get(key) || postcodeRaw;

    // Split merged HUB* stations into their distinct physical gatelines where defined
    if (Object.hasOwn(SPLIT_GATELINE_HUBS, r.UniqueId)) {
      const hubPlats = platsByStation.get(r.UniqueId) || [];
      for (const child of SPLIT_GATELINE_HUBS[r.UniqueId]) {
        const matchedPlats = hubPlats.filter((pid) => child.platformMatch(platLinesRaw.get(pid) || []));
        const stepFree = stepFreeAdj
          ? classifyStepFreeForPlatforms(r.OutsideStationUniqueId, matchedPlats, stepFreeAdj)
          : 'unknown';
        merged.push({
          id: child.id,
          name: child.name,
          qualifier: child.qualifier,
          zone: child.zone,
          lines: [...child.lines].sort(),
          postcode: VERIFIED_POSTCODE_FIXES.get(key) || postcode || child.postcode,
          source: 'tfl',
          isNr: child.isNr,
          isTube: child.isTube,
          crs: child.crs || '',
          stepFree,
          pinkReader: PINK_READER_NORMS.has(key),
          lat: child.lat,
          lon: child.lon,
          normKey: key,
        });
      }
      continue;
    }

    const lineSet = new Set(stationLines.get(r.UniqueId) || []);
    if (EXTRA_NR_TFL_IDS.has(r.UniqueId)) lineSet.add('National Rail');
    const lines = [...lineSet].sort();
    const isTube = lines.some((l) => TUBE_LINES.has(l));
    const isNr = lines.includes('National Rail') || lines.includes('Thameslink');
    const coord = stationCoords.get(r.UniqueId);
    const lat = coord
      ? coord[0]
      : extra?.Latitude
        ? +parseFloat(extra.Latitude).toFixed(5)
        : baseMatch?.lat ?? null;
    const lon = coord
      ? coord[1]
      : extra?.Longitude
        ? +parseFloat(extra.Longitude).toFixed(5)
        : baseMatch?.lon ?? null;

    const stationPlats = platsByStation.get(r.UniqueId) || [];
    const stepFree = stepFreeAdj
      ? classifyStepFreeForPlatforms(r.OutsideStationUniqueId, stationPlats, stepFreeAdj)
      : 'unknown';

    merged.push({
      id: r.UniqueId,
      name: cleanName,
      qualifier: EXPLICIT_QUALIFIERS_BY_ID.get(r.UniqueId) || EXPLICIT_QUALIFIERS_BY_NORM.get(key) || '',
      zone,
      lines,
      postcode,
      source: 'tfl',
      isNr,
      isTube,
      crs: '',
      stepFree,
      pinkReader: PINK_READER_NORMS.has(key),
      lat,
      lon,
      normKey: key,
    });
  }

  // Append London stations.csv rows (or preserved --base rows when London stations.csv is absent)
  if (hasLondonCsv) {
    for (const r of londonRows) {
      const rawKey = normName(r.Station);
      const key = LONDON_CSV_ALIASES.get(rawKey) || rawKey;
      if (seenNorm.has(key)) continue;
      const zone = normalizeZoneString(r.Zone);
      if (!r.Station || !zone) continue;
      seenNorm.add(key);
      const isTram = zone === '3/4/5/6';
      const cleanName = stripStationSuffix(r.Station);
      const lat = r.Latitude ? +parseFloat(r.Latitude).toFixed(5) : null;
      const lon = r.Longitude ? +parseFloat(r.Longitude).toFixed(5) : null;
      merged.push({
        id: `${isTram ? 'TRAM' : 'LDN'}:${slugifyId(cleanName)}`,
        name: cleanName,
        qualifier: EXPLICIT_QUALIFIERS_BY_NORM.get(key) || '',
        zone,
        lines: isTram ? ['Tram'] : ['National Rail'],
        postcode: VERIFIED_POSTCODE_FIXES.get(key) || r.Postcode || '',
        source: 'london',
        isNr: !isTram,
        isTube: false,
        crs: '',
        stepFree: 'unknown',
        pinkReader: PINK_READER_NORMS.has(key),
        lat,
        lon,
        normKey: key,
      });
    }
  } else {
    for (const b of baseStations) {
      const rawKey = normName(b.name);
      const key = LONDON_CSV_ALIASES.get(rawKey) || rawKey;
      if (seenNorm.has(key)) continue;
      seenNorm.add(key);
      const cleanName = stripStationSuffix(b.name);
      const isTram = b.lines.includes('Tram') && !b.isNr;
      merged.push({
        id: `${isTram ? 'TRAM' : 'LDN'}:${slugifyId(cleanName)}`,
        name: cleanName,
        qualifier: EXPLICIT_QUALIFIERS_BY_NORM.get(key) || '',
        zone: b.zone,
        lines: [...b.lines],
        postcode: VERIFIED_POSTCODE_FIXES.get(key) || b.postcode || '',
        source: 'london',
        isNr: Boolean(b.isNr),
        isTube: Boolean(b.isTube),
        crs: '',
        stepFree: 'unknown',
        pinkReader: PINK_READER_NORMS.has(key),
        lat: b.lat,
        lon: b.lon,
        normKey: key,
      });
    }
  }

  // Tag Thameslink services strictly from verified TfL Unified API snapshot (or --thameslink-json)
  const tlInfo = loadThameslinkSetFromJson(cli.thameslinkJson, merged);
  for (const s of merged) {
    if (!s.isNr) continue;
    const isTl = tlInfo.matchedIds ? tlInfo.matchedIds.has(s.id) : tlInfo.norms.has(s.normKey);
    if (isTl && !s.lines.includes('Thameslink')) {
      s.lines.push('Thameslink');
      s.lines.sort();
    }
  }

  // Attach verified CRS codes from committed repo modules & fill stepFree from RDM only where TfL graph is unknown
  const crsLookup = buildCommittedCrsLookup();
  for (const s of merged) {
    if (!s.crs) s.crs = lookupCommittedCrs(s, crsLookup);
    if (s.stepFree === 'unknown' && s.crs && Object.hasOwn(RDM_STATIONS, s.crs)) {
      const rdmSf = RDM_STATIONS[s.crs].stepFree;
      if (VALID_STEP_FREE.has(rdmSf) && rdmSf !== 'unknown') s.stepFree = rdmSf;
    }
    // Use CRS as stable ID prefix for non-TfL London stations? Keep deterministic LDN:/TRAM: IDs so IDs stay stable even as CRS coverage grows.
  }

  // Compute nearest Tube / DLR / Overground / Elizabeth line station for every Zone 1-6 National Rail station
  computeNearestRail(merged);

  merged.sort(
    (a, b) =>
      a.name.localeCompare(b.name, 'en-GB') ||
      a.qualifier.localeCompare(b.qualifier, 'en-GB') ||
      a.id.localeCompare(b.id, 'en-GB')
  );

  const output = buildTflZonesModule(merged, {
    feedDate,
    feedTimestamp,
    thameslinkSnapshotDate: tlInfo.snapshotDate,
    source: hasLondonCsv
      ? 'TfL Station Data Detailed CSV + London stations.csv + TfL Unified API (Thameslink)'
      : 'TfL Station Data Detailed CSV + preserved London stations snapshot + TfL Unified API (Thameslink)',
  });

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, output, 'utf8');

  const z16 = merged.filter((s) => isZone1to6(s.zone));
  const z16Nr = z16.filter((s) => s.isNr);
  const tlZ16 = z16.filter((s) => s.lines.includes('Thameslink'));
  const sfCounts = { full: 0, partial: 0, none: 0, unknown: 0 };
  for (const s of merged) sfCounts[s.stepFree] = (sfCounts[s.stepFree] || 0) + 1;

  console.log(`Merged ${merged.length} stations (${tflRows.length} from TfL Stations.csv, feed ${feedDate})`);
  console.log(`Z1-6: ${z16.length} | Z1-6 NR: ${z16Nr.length} (missing nearestTube: ${z16Nr.filter((s) => !s.nearestTube).length})`);
  console.log(`Z1-6 Thameslink: ${tlZ16.length} | Z1-6 NR with CRS: ${z16Nr.filter((s) => s.crs).length} | Pink readers: ${merged.filter((s) => s.pinkReader).length}`);
  console.log(`Step-free counts:`, sfCounts);
  console.log(`Wrote ${OUT_FILE} (${(output.length / 1024).toFixed(1)} KiB)`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isDirectRun) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
