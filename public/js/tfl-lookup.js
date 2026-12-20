import {
  STATIONS,
  STATION_BY_NAME,
  NR_MIXED_TARIFFS,
  FARE_PROVENANCE,
  TFL_PAYG_ZONAL_FARES,
  TFL_DAILY_CAPS_BY_ZONE,
  TFL_WEEKLY_CAPS_BY_ZONE,
} from './data.js';

export const MAX_TFL_NAME_LENGTH = 80;
const MAX_QUERY_LENGTH = 120;
const DEFAULT_SEARCH_LIMIT = 12;
const MAX_SEARCH_LIMIT = 1000;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

/**
 * Folds a station name or user query for apostrophe-, punctuation-, hyphen-, and case-insensitive matching.
 * Uses pure linear string operations (no user-controlled RegExp, length-bounded).
 */
export function foldStationQuery(str) {
  if (typeof str !== 'string') return '';
  const bounded = str.length > MAX_QUERY_LENGTH ? str.slice(0, MAX_QUERY_LENGTH) : str;
  return bounded
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[.\-\u2013\u2014_/()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesFoldedTokens(nameTokens, qTokens) {
  if (qTokens.length < 2 || qTokens.length > nameTokens.length) return -1;
  for (let start = 0; start <= nameTokens.length - qTokens.length; start++) {
    let ok = true;
    for (let j = 0; j < qTokens.length; j++) {
      if (!nameTokens[start + j].startsWith(qTokens[j])) {
        ok = false;
        break;
      }
    }
    if (ok) return start;
  }
  return -1;
}

// Shared state across module specifier variants (e.g. ?v=5 vs bare specifier in Node tests)
const TFL_STATE_KEY = Symbol.for('ticket-tapper.tflZonesState');
const tflState = (globalThis[TFL_STATE_KEY] ||= {
  stations: [],
  feedDate: '',
  byId: new Map(),
  byNameList: new Map(),
  byCrs: new Map(),
  searchIndex: [],
  loaded: false,
  loadPromise: null,
});

function pushMap(map, key, val) {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push(val);
}

function getCrsEntry(stn) {
  if (!stn) return null;
  if (typeof stn.crs === 'string' && /^[A-Z]{3}$/.test(stn.crs)) {
    return { crs: stn.crs, brFaresCode: stn.crs };
  }
  return NR_CRS_LOOKUP.get(stn.name) || null;
}

function buildLookupIndexes(stations) {
  const byId = new Map();
  const byNameList = new Map();
  const byCrs = new Map();
  const searchIndex = [];

  for (const s of stations) {
    if (s.id) byId.set(s.id, s);
    pushMap(byNameList, s.name.toLowerCase(), s);

    const crsEntry = getCrsEntry(s);
    const crs = crsEntry ? crsEntry.crs : '';
    const crsL = crs.toLowerCase();
    if (crsL) pushMap(byCrs, crsL, s);

    const nameF = foldStationQuery(s.name);
    const pcF = foldStationQuery(s.postcode || '');
    searchIndex.push({
      s,
      nameF,
      nameTokens: nameF ? nameF.split(' ') : [],
      qualF: foldStationQuery(s.qualifier || ''),
      pcF,
      pcCompact: pcF.replace(/\s+/g, ''),
      linesF: foldStationQuery(s.linesText || ''),
      zoneF: foldStationQuery(`tfl zone ${s.zone}`),
      crs,
      crsL,
    });
  }

  tflState.byId = byId;
  tflState.byNameList = byNameList;
  tflState.byCrs = byCrs;
  tflState.searchIndex = searchIndex;
}

function ensureIndexes() {
  if (
    tflState.loaded &&
    (!(tflState.byId instanceof Map) ||
      !(tflState.byCrs instanceof Map) ||
      !Array.isArray(tflState.searchIndex) ||
      (tflState.stations.length > 0 && tflState.byId.size === 0))
  ) {
    buildLookupIndexes(tflState.stations);
  }
}

/** Lazily loads the 663-station TfL zones dataset once and builds lookup indexes. */
export async function ensureTflZonesLoaded() {
  if (tflState.loaded) {
    return { stations: tflState.stations, feedDate: tflState.feedDate };
  }
  if (!tflState.loadPromise) {
    tflState.loadPromise = import('./tfl-zones.js')
      .then((mod) => {
        tflState.stations = mod.TFL_STATIONS || [];
        tflState.feedDate = mod.TFL_FEED_DATE || '';
        buildLookupIndexes(tflState.stations);
        tflState.loaded = true;
        return { stations: tflState.stations, feedDate: tflState.feedDate };
      })
      .catch((err) => {
        tflState.loadPromise = null;
        throw err;
      });
  }
  return tflState.loadPromise;
}

export function isTflZonesLoaded() {
  return tflState.loaded;
}

export function getTflStations() {
  return tflState.stations;
}

export function getTflFeedDate() {
  return tflState.feedDate;
}

const fmtGbp = (v) => (typeof v === 'number' && Number.isFinite(v) ? `£${v.toFixed(2)}` : null);

// TfL March 2026 reference Tube/PAYG fares to Zone 1 and daily/weekly caps (derived from data.js SSOT)
export const TFL_ZONE_TARIFFS = Object.freeze(
  Object.fromEntries(
    ['1', '2', '3', '4', '5', '6'].map((z) => {
      const fare = TFL_PAYG_ZONAL_FARES.via1[z];
      const daily = TFL_DAILY_CAPS_BY_ZONE[z];
      const weekly = TFL_WEEKLY_CAPS_BY_ZONE[z];
      return [
        z,
        Object.freeze({
          peak: fmtGbp(fare.peak),
          offPeak: fmtGbp(fare.offPeak),
          dailyCap: fmtGbp(daily.peak),
          weeklyCap: fmtGbp(weekly),
        }),
      ];
    })
  )
);
const TFL_ZONE_TARIFF_MAP = new Map(Object.entries(TFL_ZONE_TARIFFS));

const MAIN_STATION_LOOKUP = new Map(
  STATIONS.filter((s) => s.route !== 'CROSS').map((s) => [s.name.toLowerCase(), s.name])
);
const MAIN_STATION_FOLDED = new Map(
  STATIONS.filter((s) => s.route !== 'CROSS').map((s) => [foldStationQuery(s.name), s.name])
);

// Also map common TfL names to our main-line station names (e.g. "Euston" -> "London Euston")
const ALIAS_TO_MAIN = new Map([
  ['euston', 'London Euston'],
  ["king's cross st. pancras", "London King's Cross"],
  ["king's cross st pancras", "London King's Cross"],
  ["king's cross", "London King's Cross"],
  ['st pancras international', 'London St Pancras'],
  ['victoria', 'London Victoria'],
  ['london victoria', 'London Victoria'],
  ['london bridge', 'London Bridge'],
  ['waterloo', 'London Waterloo'],
  ['paddington', 'London Paddington'],
  ['liverpool street', 'London Liverpool Street'],
  ['charing cross', 'London Charing Cross'],
  ['london waterloo', 'London Waterloo'],
  ['east croydon', 'East Croydon'],
  ['moorgate', 'London Moorgate'],
  ['finsbury park', 'Finsbury Park'],
  ['harrow & wealdstone', 'Harrow & Wealdstone'],
  ['watford junction', 'Watford Junction'],
  ['bushey', 'Bushey'],
  ['potters bar', 'Potters Bar'],
]);

const ALIAS_TO_MAIN_FOLDED = new Map(
  [...ALIAS_TO_MAIN.entries()].map(([k, v]) => [foldStationQuery(k), v])
);

const NR_Z1_6_ZONES = new Set([
  '1',
  '1/2',
  '2',
  '2/3',
  '3',
  '3/4',
  '4',
  '4/5',
  '5',
  '5/6',
  '6',
  '6/7',
  '3/Trams fare zone',
  '4/Trams fare zone',
  '5/Trams fare zone',
]);
const TFL_RAIL_LINES = new Set([
  'Elizabeth line',
  'Liberty',
  'Lioness',
  'Mildmay',
  'Suffragette',
  'Weaver',
  'Windrush',
  'DLR',
]);

export const NR_CRS_MAP = {
  Putney: { crs: 'PUT', brFaresCode: 'PUT' },
  'Clapham Junction': { crs: 'CLJ', brFaresCode: 'CLJ' },
  Wimbledon: { crs: 'WIM', brFaresCode: 'WIM' },
  Vauxhall: { crs: 'VXH', brFaresCode: 'VXH' },
  Stratford: { crs: 'SRA', brFaresCode: 'SRA' },
  Waterloo: { crs: 'WAT', brFaresCode: 'WAT' },
  'Waterloo East': { crs: 'WAE', brFaresCode: 'WAE' },
  Victoria: { crs: 'VIC', brFaresCode: 'VIC' },
  'London Bridge': { crs: 'LBG', brFaresCode: 'LBG' },
  'Liverpool Street': { crs: 'LST', brFaresCode: 'LST' },
  Paddington: { crs: 'PAD', brFaresCode: 'PAD' },
  Marylebone: { crs: 'MYB', brFaresCode: 'MYB' },
  'Charing Cross': { crs: 'CHX', brFaresCode: 'CHX' },
  'Cannon Street': { crs: 'CST', brFaresCode: 'CST' },
  'Fenchurch Street': { crs: 'FST', brFaresCode: 'FST' },
  Blackfriars: { crs: 'BFR', brFaresCode: 'BFR' },
  'City Thameslink': { crs: 'CTK', brFaresCode: 'CTK' },
  Farringdon: { crs: 'ZFD', brFaresCode: 'ZFD' },
  Balham: { crs: 'BAL', brFaresCode: 'BAL' },
  Brixton: { crs: 'BRX', brFaresCode: 'BRX' },
  Lewisham: { crs: 'LEW', brFaresCode: 'LEW' },
  'Ealing Broadway': { crs: 'EAL', brFaresCode: 'EAL' },
  'Tottenham Hale': { crs: 'TOM', brFaresCode: 'TOM' },
  'Highbury & Islington': { crs: 'HHY', brFaresCode: 'HHY' },
  'West Ham': { crs: 'WEH', brFaresCode: 'WEH' },
  'Stratford International': { crs: 'SFA', brFaresCode: 'SFA' },
  Earlsfield: { crs: 'EAD', brFaresCode: 'EAD' },
  'Herne Hill': { crs: 'HNH', brFaresCode: 'HNH' },
  'Peckham Rye': { crs: 'PMR', brFaresCode: 'PMR' },
  'Denmark Hill': { crs: 'DMK', brFaresCode: 'DMK' },
  'Elephant & Castle': { crs: 'EPH', brFaresCode: 'EPH' },
  'Kentish Town': { crs: 'KTN', brFaresCode: 'KTN' },
  'West Hampstead Thameslink': { crs: 'WHP', brFaresCode: 'WHP' },
  'Seven Sisters': { crs: 'SVS', brFaresCode: 'SVS' },
  "Shepherd's Bush": { crs: 'SPB', brFaresCode: 'SPB' },
  'Kensington (Olympia)': { crs: 'KPA', brFaresCode: 'KPA' },
  'Old Street': { crs: 'OLD', brFaresCode: 'OLD' },
  "Queen's Park": { crs: 'QPW', brFaresCode: 'QPW' },
  'West Brompton': { crs: 'WBP', brFaresCode: 'WBP' },
  Greenwich: { crs: 'GNW', brFaresCode: 'GNW' },
  Limehouse: { crs: 'LHS', brFaresCode: 'LHS' },
};
const NR_CRS_LOOKUP = new Map(Object.entries(NR_CRS_MAP));

export const LEGACY_STATION_ALIASES = new Map([
  ['Zone 1', 'TfL Zone 1'],
  ['Zone 2', 'TfL Zone 2'],
  ['Zone 2/3', 'TfL Zone 2/3'],
  ['Zone 3', 'TfL Zone 3'],
  ['Zone 4', 'TfL Zone 4'],
  ['Zone 5', 'TfL Zone 5'],
  ['Zone 6', 'TfL Zone 6'],
  // Victoria & London Bridge became BML main-line stations (Dec 2026); keep old saved routes / shared URLs working
  ['NR:Victoria', 'London Victoria'],
  ['NR:London Bridge', 'London Bridge'],
  // Waterloo became the SWML/PDL/WRL main-line terminus (Dec 2026)
  ['NR:Waterloo', 'London Waterloo'],
  // Paddington, Liverpool Street and Charing Cross became GWML / GEML / SEML main-line termini; Ealing Broadway joined GWML (Dec 2026)
  ['NR:Paddington', 'London Paddington'],
  ['NR:Liverpool Street', 'London Liverpool Street'],
  ['NR:Charing Cross', 'London Charing Cross'],
  ['NR:Ealing Broadway', 'Ealing Broadway'],
]);

/** Maps legacy Zone 1–6 station IDs (from saved routes / shared URLs) to TfL Zone 1–6 names. */
export function normalizeStationId(id) {
  if (typeof id !== 'string') return id;
  return LEGACY_STATION_ALIASES.get(id) || id;
}

export function mapZoneToCalcZone(zoneStr) {
  if (zoneStr === '1' || zoneStr === '1/2') return 'TfL Zone 1';
  if (zoneStr === '2') return 'TfL Zone 2';
  if (zoneStr === '2/3') return 'TfL Zone 2/3';
  if (zoneStr === '3' || zoneStr === '3/4' || zoneStr === '3/Trams fare zone') return 'TfL Zone 3';
  if (zoneStr === '4' || zoneStr === '4/5' || zoneStr === '4/Trams fare zone') return 'TfL Zone 4';
  if (zoneStr === '5' || zoneStr === '5/6' || zoneStr === '5/Trams fare zone') return 'TfL Zone 5';
  if (zoneStr === '6' || zoneStr === '6/7') return 'TfL Zone 6';
  return null;
}

/**
 * Fare zones a TfL zone string covers, e.g. "2/3" -> [2, 3], "1" -> [1], "3/Trams fare zone" -> [3].
 * A boundary (dual-zone) station is charged as whichever of its zones gives the cheapest fare for the journey.
 */
export function tflZoneCandidates(zoneStr) {
  if (!zoneStr) return [];
  return String(zoneStr)
    .split('/')
    .map((p) => p.trim())
    .filter((p) => /^\d+$/.test(p))
    .map(Number);
}

export function isDualZone(zoneStr) {
  return tflZoneCandidates(zoneStr).length > 1;
}

function cleanLookupInput(val) {
  if (!tflState.loaded || typeof val !== 'string' || val.length === 0 || val.length > MAX_TFL_NAME_LENGTH || CONTROL_CHAR_RE.test(val)) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  ensureIndexes();
  return trimmed;
}

/**
 * Validates a candidate TfL station name (e.g. URL fn/tn or recent-search metadata) against loaded TFL_STATIONS.
 * Rejects non-strings, control characters, inputs > 80 chars, and unknown names. Returns canonical name or null.
 */
export function validateTflName(name) {
  const trimmed = cleanLookupInput(name);
  const list = trimmed ? tflState.byNameList.get(trimmed.toLowerCase()) : null;
  return list && list.length > 0 ? list[0].name : null;
}

export const isKnownTflStationName = (name) => validateTflName(name) !== null;
export const isValidTflStationName = isKnownTflStationName;

/** Looks up a loaded TfL station record by unique stable ID (null until ensureTflZonesLoaded() has run). */
export function getTflStationById(id) {
  const trimmed = cleanLookupInput(id);
  return trimmed ? tflState.byId.get(trimmed) || null : null;
}

/** Returns all loaded TfL station records sharing a display name (preserving split-gateline hubs). */
export function getTflStationsByName(name) {
  const trimmed = cleanLookupInput(name);
  const list = trimmed ? tflState.byNameList.get(trimmed.toLowerCase()) : null;
  return list ? list.slice() : [];
}

/** Looks up a loaded TfL station record by display name (null until ensureTflZonesLoaded() has run). */
export function getTflStationByName(name) {
  const trimmed = cleanLookupInput(name);
  const list = trimmed ? tflState.byNameList.get(trimmed.toLowerCase()) : null;
  return list && list.length > 0 ? list[0] : null;
}

/**
 * Picker label zone for a TfL station picked onto a calculator zone (e.g. Earl's Court -> "TfL Zone 1/2"),
 * so boundary stations show both zones rather than the zone they are mapped onto. Null when unknown.
 */
export function tflPickZoneLabel(calcStation, tflName) {
  const stn = getTflStationByName(tflName);
  if (!stn || mapZoneToCalcZone(stn.zone) !== calcStation) return null;
  return /tram|outside/i.test(stn.zone) ? stn.zone : `TfL Zone ${stn.zone}`;
}

export function isTflRailServed(stn) {
  return Boolean(stn?.isTube || (stn?.lines && stn.lines.some((l) => TFL_RAIL_LINES.has(l))));
}

export function isSelectableNrStation(stn) {
  if (!stn || !stn.isNr || !NR_Z1_6_ZONES.has(stn.zone)) return false;
  const mapped = mapTflStationToCalculator(stn);
  if (mapped && mapped.kind === 'main') return false;
  return true;
}

function lookupNrMixedTariff(zoneStr) {
  if (typeof zoneStr !== 'string' || !zoneStr) return null;
  if (Object.hasOwn(NR_MIXED_TARIFFS, zoneStr)) return NR_MIXED_TARIFFS[zoneStr];
  const stripped = zoneStr.replace(/\/Trams fare zone$/i, '');
  if (Object.hasOwn(NR_MIXED_TARIFFS, stripped)) return NR_MIXED_TARIFFS[stripped];
  const inner = primaryInnerZone(zoneStr);
  if (inner && Object.hasOwn(NR_MIXED_TARIFFS, inner)) return NR_MIXED_TARIFFS[inner];
  return null;
}

/** Returns the closest inner zone number (e.g. "2/3" -> "2", "1/2" -> "1") for Zone 1 pricing */
export function primaryInnerZone(zoneStr) {
  if (!zoneStr) return null;
  const m = String(zoneStr).match(/\d+/);
  return m ? m[0] : null;
}

export function getZoneTariff(zoneStr) {
  if (typeof zoneStr !== 'string' || !zoneStr) {
    return { summary: 'Zone unknown', cap: 'Check TfL cap' };
  }
  if (/tram/i.test(zoneStr)) {
    return { summary: '£1.75 Hopper flat', cap: '£5.25/day cap' };
  }
  if (/outside/i.test(zoneStr)) {
    return { summary: 'Outside London Zones', cap: 'Point-to-point PAYG' };
  }
  const inner = primaryInnerZone(zoneStr);
  const t = inner ? TFL_ZONE_TARIFF_MAP.get(inner) : null;
  if (t) {
    return { summary: `${t.peak} pk · ${t.offPeak} off-pk`, cap: `${t.dailyCap}/d · ${t.weeklyCap}/wk` };
  }
  return { summary: `Zone ${zoneStr} outer PAYG`, cap: 'Check TfL cap' };
}

/** Maps a TfL station record to a direct Calculator station option when supported (WCML/ECML/MML/BML/SWML/PDL/WRL/GWML/GEML/SEML/HS1 or Zones 1–6) */
export function mapTflStationToCalculator(stn) {
  if (!stn || !stn.name) return null;
  const lower = stn.name.toLowerCase();
  const folded = foldStationQuery(stn.name);
  const directMain =
    MAIN_STATION_LOOKUP.get(lower) ||
    ALIAS_TO_MAIN.get(lower) ||
    MAIN_STATION_FOLDED.get(folded) ||
    ALIAS_TO_MAIN_FOLDED.get(folded);
  if (directMain) {
    return { calcStation: directMain, actionLabel: 'Use station', kind: 'main' };
  }
  const calcZone = mapZoneToCalcZone(stn.zone);
  if (calcZone) {
    return { calcStation: calcZone, actionLabel: `Use ${calcZone}`, kind: 'zone' };
  }
  return null;
}

export function matchesZoneGroup(zoneStr, group) {
  if (group === 'ALL') return true;
  if (group === '1') return zoneStr === '1' || zoneStr === '1/2';
  if (group === '2') return zoneStr === '2' || zoneStr === '1/2';
  if (group === '2/3') return zoneStr === '2/3';
  if (group === '3') return zoneStr === '3' || zoneStr === '2/3' || zoneStr === '3/4' || zoneStr === '3/Trams fare zone';
  if (group === '4-6') return /^(4|5|6|3\/4|4\/5|5\/6|6\/7|3\/4\/5\/6|4\/Trams fare zone|5\/Trams fare zone)$/.test(zoneStr);
  if (group === '7+') return /^(7|8|9|6\/7|7\/8|8\/9|Outside|Trams fare zone)$/i.test(zoneStr);
  return zoneStr === group;
}

export function searchTflStations({ query = '', zoneGroup = 'ALL', line = 'ALL' } = {}) {
  if (!tflState.loaded) return [];
  ensureIndexes();
  const qF = foldStationQuery(query);
  const qCompact = qF.replace(/\s+/g, '');
  const qTokens = qF ? qF.split(' ') : [];

  const matched = [];
  for (const entry of tflState.searchIndex) {
    const s = entry.s;
    if (!matchesZoneGroup(s.zone, zoneGroup)) continue;
    if (line !== 'ALL' && !s.lines.includes(line)) continue;
    if (!qF) {
      matched.push({ s, score: 0 });
      continue;
    }
    let score = null;
    if (entry.nameF === qF || (entry.crsL && entry.crsL === qF)) score = 0;
    else if (entry.nameF.startsWith(qF) || (entry.crsL && entry.crsL.startsWith(qF))) score = 1;
    else if (entry.nameF.includes(qF)) score = 2;
    else if (matchesFoldedTokens(entry.nameTokens, qTokens) >= 0) score = 2;
    else if (
      entry.qualF.includes(qF) ||
      entry.pcF.includes(qF) ||
      (qCompact.length >= 2 && entry.pcCompact.includes(qCompact)) ||
      entry.linesF.includes(qF) ||
      entry.zoneF.includes(qF)
    ) {
      score = 3;
    }
    if (score !== null) matched.push({ s, score });
  }

  if (qF) {
    matched.sort(
      (a, b) =>
        a.score - b.score ||
        a.s.name.localeCompare(b.s.name, 'en-GB') ||
        (a.s.qualifier || '').localeCompare(b.s.qualifier || '', 'en-GB') ||
        (a.s.id || '').localeCompare(b.s.id || '')
    );
  }

  return matched.map((m) => m.s);
}

export function getAllTflLines() {
  if (!tflState.loaded) return [];
  const set = new Set();
  for (const s of tflState.stations) {
    for (const l of s.lines) set.add(l);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'en-GB'));
}

export function getZoneChartCounts() {
  const buckets = [
    { key: '1', label: 'Z1', count: 0 },
    { key: '2', label: 'Z2', count: 0 },
    { key: '2/3', label: 'Z2/3', count: 0 },
    { key: '3', label: 'Z3', count: 0 },
    { key: '4', label: 'Z4', count: 0 },
    { key: '5', label: 'Z5', count: 0 },
    { key: '6', label: 'Z6', count: 0 },
    { key: '7+', label: 'Z7–9/Other', count: 0 },
  ];
  if (!tflState.loaded) return buckets;
  const map = new Map(buckets.map((b) => [b.key, b]));
  for (const s of tflState.stations) {
    if (s.zone === '1' || s.zone === '1/2') map.get('1').count++;
    else if (s.zone === '2') map.get('2').count++;
    else if (s.zone === '2/3') map.get('2/3').count++;
    else if (s.zone === '3' || s.zone === '3/4' || s.zone === '3/Trams fare zone') map.get('3').count++;
    else if (s.zone === '4' || s.zone === '4/5' || s.zone === '4/Trams fare zone') map.get('4').count++;
    else if (s.zone === '5' || s.zone === '5/6' || s.zone === '5/Trams fare zone') map.get('5').count++;
    else if (s.zone === '6' || s.zone === '6/7') map.get('6').count++;
    else map.get('7+').count++;
  }
  return buckets;
}

/** Resolves core STATIONS names (including legacy "Zone 1"–"Zone 6" aliases) and "NR:<id|Name>" Zone 1–6 National Rail virtual stations. */
export function resolveStation(id) {
  if (!id || typeof id !== 'string') return null;
  if (id.length > MAX_TFL_NAME_LENGTH + 3 || CONTROL_CHAR_RE.test(id)) return null;
  const normalized = normalizeStationId(id);
  if (STATION_BY_NAME.has(normalized)) return STATION_BY_NAME.get(normalized);
  if (!normalized.startsWith('NR:') || !tflState.loaded) return null;

  ensureIndexes();
  const raw = normalized.slice(3).trim();
  if (!raw) return null;

  let stn = null;
  const byIdHit = tflState.byId.get(raw);
  if (byIdHit && isSelectableNrStation(byIdHit)) {
    stn = byIdHit;
  } else {
    const candidates = tflState.byNameList.get(raw.toLowerCase()) || [];
    stn =
      candidates.find((s) => s.name === raw && isSelectableNrStation(s)) ||
      candidates.find((s) => isSelectableNrStation(s)) ||
      null;
  }
  if (!stn || !isSelectableNrStation(stn)) return null;

  const inner = primaryInnerZone(stn.zone);
  const calcZone = mapZoneToCalcZone(stn.zone);
  const zoneTemplate = calcZone ? STATION_BY_NAME.get(calcZone) : null;
  const nrTariff = lookupNrMixedTariff(stn.zone);
  const tflRail = isTflRailServed(stn);
  if (tflRail ? !zoneTemplate : !nrTariff) return null;

  const crsEntry = getCrsEntry(stn);
  const crs = crsEntry ? crsEntry.crs : `U${inner}`;
  const brFaresCode = crsEntry ? crsEntry.brFaresCode : (zoneTemplate?.brFaresCode || '0786');
  const offPeakSingle = tflRail ? zoneTemplate.tubeOffPeakSingle : nrTariff.offPeakSingle;
  const youthOffPeakSingle = tflRail ? zoneTemplate.tubeYouthOffPeakSingle : nrTariff.youthOffPeakSingle;
  const provenance = tflRail
    ? FARE_PROVENANCE.ZONE_ESTIMATE
    : (nrTariff.offPeakProvenance || (offPeakSingle == null ? FARE_PROVENANCE.CHECK_CONTACTLESS : FARE_PROVENANCE.ZONE_ESTIMATE));

  return {
    id: `NR:${stn.name}`,
    tflId: stn.id,
    name: stn.name,
    qualifier: stn.qualifier || '',
    route: 'CROSS',
    order: 0,
    oysterValid: true,
    contactlessValid: true,
    networkRcArea: true,
    fastTocStops: false,
    crs,
    brFaresCode,
    zone: stn.zone,
    calcZone,
    isNr: true,
    isTube: Boolean(stn.isTube),
    isTflRail: tflRail,
    stepFree: stn.stepFree || 'unknown',
    pinkReader: Boolean(stn.pinkReader),
    lines: stn.lines,
    linesText: stn.linesText,
    postcode: stn.postcode,
    nearestTube: stn.nearestTube,
    tubePeakSingle: tflRail ? zoneTemplate.tubePeakSingle : nrTariff.peakSingle,
    tubeOffPeakSingle: offPeakSingle,
    tubeYouthOffPeakSingle: youthOffPeakSingle,
    paygDailyPeakCap: tflRail ? zoneTemplate.paygDailyPeakCap : nrTariff.dailyPeakCap,
    paygDailyOffPeakCap: tflRail ? zoneTemplate.paygDailyOffPeakCap : nrTariff.dailyOffPeakCap,
    paygYouthOffPeakDailyCap: tflRail
      ? (zoneTemplate.paygYouthOffPeakDailyCap ?? nrTariff?.youthOffPeakDailyCap ?? null)
      : nrTariff.youthOffPeakDailyCap,
    paygWeeklyCap: tflRail ? zoneTemplate.paygWeeklyCap : nrTariff.weeklyCap,
    provenance,
    offPeakProvenance: provenance,
  };
}

const MAIN_SEARCH_INDEX = STATIONS.map((s) => {
  const nameF = foldStationQuery(s.name);
  const shortZoneF = s.route === 'CROSS' ? nameF.replace(/^tfl\s+/, '') : '';
  return {
    s,
    nameF,
    nameTokens: nameF ? nameF.split(' ') : [],
    shortZoneF,
    crsL: (s.crs || '').toLowerCase(),
    routeF: (s.route || '').toLowerCase(),
    zone: s.route === 'CROSS' ? s.name.replace(/^TfL Zone\s+/, '') : '',
    lines: s.route === 'CROSS' ? [] : [s.route, ...(s.alsoRoutes || [])],
    id: s.route === 'CROSS' ? `ZONE:${s.crs}` : `MAIN:${s.crs}`,
  };
});

function buildMainResultItem(entry, rank) {
  const s = entry.s;
  let stepFree = 'unknown';
  let pinkReader = false;
  let zone = entry.zone;
  if (tflState.loaded && s.route !== 'CROSS' && entry.crsL) {
    ensureIndexes();
    const hits = tflState.byCrs.get(entry.crsL);
    if (hits && hits.length === 1) {
      stepFree = hits[0].stepFree || 'unknown';
      pinkReader = Boolean(hits[0].pinkReader);
      zone = hits[0].zone || zone;
    }
  }
  return {
    id: entry.id,
    name: s.name,
    qualifier: '',
    zone,
    crs: s.crs || '',
    lines: entry.lines,
    stepFree,
    pinkReader,
    meta: s.route === 'CROSS' ? 'TfL Zone · Tube / DLR / Overground / Elizabeth' : `${s.route} · ${s.crs}`,
    badge: s.route === 'CROSS' ? `TfL · ${s.crs}` : s.route,
    badgeTone: 'pos',
    calcStation: s.name,
    rank,
  };
}

function buildTflResultItem(s, crs, mapped, rank, forceZoneBadge = false) {
  const base = {
    id: s.id,
    name: s.name,
    qualifier: s.qualifier || '',
    zone: s.zone,
    crs: crs || '',
    lines: Array.isArray(s.lines) ? s.lines : [],
    stepFree: s.stepFree || 'unknown',
    pinkReader: Boolean(s.pinkReader),
    rank,
  };
  if (isSelectableNrStation(s)) {
    const shortZone = s.zone.replace(/\/Trams fare zone$/i, '');
    const detailParts = [s.qualifier, crs, s.linesText, s.postcode].filter(Boolean);
    return {
      ...base,
      meta: detailParts.join(' · '),
      badge: `NR · Z${shortZone}`,
      badgeTone: 'pos',
      calcStation: `NR:${s.name}`,
    };
  }
  const zoneLabel = /tram|outside/i.test(s.zone) ? s.zone : `TfL Zone ${s.zone}`;
  const detailParts = [s.qualifier, s.linesText, s.postcode].filter(Boolean);
  if (mapped && mapped.kind === 'zone') {
    detailParts.push(
      isDualZone(s.zone) ? `Charged as cheapest of Zones ${s.zone.replace(/\/Trams fare zone$/i, '')}` : `Sets ${mapped.calcStation}`
    );
    if (!s.isNr) detailParts.push('No NR ticket printing');
  } else if (mapped && mapped.kind === 'main' && forceZoneBadge) {
    detailParts.push(`Routes as ${mapped.calcStation}`);
  } else if (!mapped) {
    detailParts.push('Outside Z1–6');
  }
  return {
    ...base,
    meta: detailParts.join(' · '),
    badge: zoneLabel,
    badgeTone: mapped ? 'pos' : '',
    calcStation: mapped ? mapped.calcStation : null,
  };
}

function parseSearchOptions(limitOrOpts) {
  if (limitOrOpts && typeof limitOrOpts === 'object') {
    const rawLimit = limitOrOpts.limit;
    const rawOffset = limitOrOpts.offset;
    const limitN = rawLimit === undefined || rawLimit === null || rawLimit === '' ? DEFAULT_SEARCH_LIMIT : Number(rawLimit);
    const offsetN = rawOffset === undefined || rawOffset === null || rawOffset === '' ? 0 : Number(rawOffset);
    return {
      limit: Number.isFinite(limitN) && typeof rawLimit !== 'boolean' ? Math.max(0, Math.min(MAX_SEARCH_LIMIT, Math.trunc(limitN))) : DEFAULT_SEARCH_LIMIT,
      offset: Number.isFinite(offsetN) && typeof rawOffset !== 'boolean' ? Math.max(0, Math.trunc(offsetN)) : 0,
    };
  }
  const n = Number(limitOrOpts);
  const limit = Number.isFinite(n) && limitOrOpts !== '' && limitOrOpts != null && typeof limitOrOpts !== 'boolean'
    ? Math.max(0, Math.min(MAX_SEARCH_LIMIT, Math.trunc(n)))
    : DEFAULT_SEARCH_LIMIT;
  return { limit, offset: 0 };
}

function annotateSearchResults(sliced, total, offset, limit) {
  Object.defineProperties(sliced, {
    results: { value: sliced, enumerable: false, writable: false, configurable: false },
    total: { value: total, enumerable: false, writable: false, configurable: false },
    offset: { value: offset, enumerable: false, writable: false, configurable: false },
    limit: { value: limit, enumerable: false, writable: false, configurable: false },
    hasMore: { value: offset + sliced.length < total, enumerable: false, writable: false, configurable: false },
  });
  return sliced;
}

const POPULAR_HUB_KEYS = Object.freeze([
  'London Euston',
  "London King's Cross",
  'London St Pancras',
  'London Paddington',
  'London Waterloo',
  'London Victoria',
  'London Bridge',
  'London Liverpool Street',
  'NR:Clapham Junction',
  'NR:Stratford',
  'NR:Farringdon',
  'Canary Wharf',
  'Ealing Broadway',
  'East Croydon',
  'NR:Richmond',
  'NR:Wimbledon',
]);

/** Zero-query suggestions for popular London termini and interchange hubs in the same shape as searchUnifiedStations. */
export function getPopularStationSuggestions(limit = DEFAULT_SEARCH_LIMIT) {
  const { limit: safeLimit } = parseSearchOptions(limit);
  const mainByName = new Map(MAIN_SEARCH_INDEX.map((e) => [e.s.name, e]));
  const items = [];
  for (const key of POPULAR_HUB_KEYS) {
    if (items.length >= safeLimit) break;
    if (mainByName.has(key)) {
      items.push(buildMainResultItem(mainByName.get(key), items.length));
      continue;
    }
    if (!tflState.loaded) continue;
    ensureIndexes();
    const tflKey = key.startsWith('NR:') ? key.slice(3) : key;
    const hit = getTflStationByName(tflKey);
    if (!hit) continue;
    const crsEntry = getCrsEntry(hit);
    items.push(buildTflResultItem(hit, crsEntry?.crs || '', mapTflStationToCalculator(hit), items.length));
  }
  return annotateSearchResults(items, items.length, 0, safeLimit);
}

/**
 * Unified search across all WCML, ECML, MML, BML, SWML, PDL, WRL, GWML, GEML, SEML, HS1, London Zone (1–6) calculator stations
 * AND (once loaded) all 663 TfL stations (by name, CRS code, line, qualifier, corridor, or postcode).
 * Returns an Array annotated with non-enumerable `{ results, total, offset, limit, hasMore }` for backward compatibility.
 */
export function searchUnifiedStations(query = '', limitOrOpts = DEFAULT_SEARCH_LIMIT) {
  const { limit, offset } = parseSearchOptions(limitOrOpts);
  const qF = foldStationQuery(query);
  const qCompact = qF.replace(/\s+/g, '');
  const qTokens = qF ? qF.split(' ') : [];
  if (!qF) return annotateSearchResults([], 0, offset, limit);

  const results = [];
  const seenCalcMain = new Set();

  // 1. Search all calculator stations (main corridors and TfL Zones 1–6)
  for (const entry of MAIN_SEARCH_INDEX) {
    const s = entry.s;
    let rank = null;
    if (entry.crsL === qF || entry.nameF === qF || (entry.shortZoneF && entry.shortZoneF === qF)) rank = 0;
    else if (entry.nameF.startsWith(qF) || entry.crsL.startsWith(qF) || (entry.shortZoneF && entry.shortZoneF.startsWith(qF))) rank = 1;
    // "waterloo" / "victoria" / "paddington" should list the London terminus ahead of secondary/Tube entries
    else if (s.route !== 'CROSS' && entry.nameF.startsWith('london ') && entry.nameF.slice(7).startsWith(qF)) rank = 1;
    else if (entry.nameF.includes(qF) || entry.routeF === qF || (entry.routeF === 'cross' && 'london underground tfl zone'.includes(qF))) rank = 3;
    else if (matchesFoldedTokens(entry.nameTokens, qTokens) >= 0) rank = 3;

    if (rank != null) {
      if (s.route !== 'CROSS') seenCalcMain.add(s.name);
      results.push(buildMainResultItem(entry, rank));
    }
  }

  // 2. Search loaded TfL stations (preserve distinct split-gateline hubs; skip NR duplicate of already-matched main station)
  if (tflState.loaded) {
    ensureIndexes();
    for (const entry of tflState.searchIndex) {
      const s = entry.s;
      const mapped = mapTflStationToCalculator(s);
      const shadowedMain = Boolean(mapped && mapped.kind === 'main' && seenCalcMain.has(mapped.calcStation));
      if (shadowedMain && (!s.qualifier || s.isNr)) {
        continue;
      }

      let rank = null;
      if (entry.crsL && entry.crsL === qF) rank = 0;
      else if (entry.nameF === qF) rank = shadowedMain ? 2 : 1;
      else if (entry.nameF.startsWith(qF) || (entry.crsL && entry.crsL.startsWith(qF))) rank = 2;
      else if (entry.nameF.includes(qF)) rank = 4;
      else if (matchesFoldedTokens(entry.nameTokens, qTokens) >= 0) rank = 3;
      else if (
        entry.qualF.includes(qF) ||
        entry.pcF.includes(qF) ||
        (qCompact.length >= 2 && entry.pcCompact.includes(qCompact)) ||
        entry.linesF.includes(qF) ||
        entry.zoneF.includes(qF)
      ) {
        rank = 5;
      }

      if (rank != null) {
        results.push(buildTflResultItem(s, entry.crs, mapped, rank, shadowedMain));
      }
    }
  }

  results.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.name.localeCompare(b.name, 'en-GB') ||
      (a.qualifier || '').localeCompare(b.qualifier || '', 'en-GB') ||
      (a.id || '').localeCompare(b.id || '')
  );

  const total = results.length;
  const sliced = results.slice(offset, offset + limit);
  return annotateSearchResults(sliced, total, offset, limit);
}
