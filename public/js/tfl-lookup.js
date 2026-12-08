import { STATIONS, STATION_BY_NAME, NR_MIXED_TARIFFS } from './data.js?v=6';

// Shared state across module specifier variants (e.g. ?v=5 vs bare specifier in Node tests)
const TFL_STATE_KEY = Symbol.for('ticket-tapper.tflZonesState');
const tflState = (globalThis[TFL_STATE_KEY] ||= {
  stations: [],
  feedDate: '',
  byName: new Map(),
  byNameList: new Map(),
  loaded: false,
  loadPromise: null,
});

function pickPreferredStation(a, b) {
  // Prefer Underground (isTube) over non-Tube when two TfL entries share a name (e.g. Bethnal Green, West Hampstead);
  // if both are Tube (e.g. Edgware Road), prefer the entry serving more lines.
  if (Boolean(a.isTube) !== Boolean(b.isTube)) return a.isTube ? a : b;
  return (a.lines?.length || 0) >= (b.lines?.length || 0) ? a : b;
}

function buildLookupIndexes(stations) {
  const byName = new Map();
  const byNameList = new Map();
  for (const s of stations) {
    const key = s.name.toLowerCase();
    if (!byNameList.has(key)) byNameList.set(key, []);
    byNameList.get(key).push(s);
    if (!byName.has(key)) {
      byName.set(key, s);
    } else {
      byName.set(key, pickPreferredStation(byName.get(key), s));
    }
  }
  tflState.byName = byName;
  tflState.byNameList = byNameList;
}

/** Lazily loads the 659-station TfL zones dataset once and builds lookup indexes. */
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

// TfL March 2026 reference Tube/PAYG fares to Zone 1 and daily/weekly caps
export const TFL_ZONE_TARIFFS = {
  '1': { peak: '£3.10', offPeak: '£3.00', dailyCap: '£8.90', weeklyCap: '£44.70' },
  '2': { peak: '£3.60', offPeak: '£3.10', dailyCap: '£8.90', weeklyCap: '£44.70' },
  '3': { peak: '£3.90', offPeak: '£3.30', dailyCap: '£10.50', weeklyCap: '£52.50' },
  '4': { peak: '£4.80', offPeak: '£3.60', dailyCap: '£12.80', weeklyCap: '£64.20' },
  '5': { peak: '£5.30', offPeak: '£3.80', dailyCap: '£15.30', weeklyCap: '£76.40' },
  '6': { peak: '£5.90', offPeak: '£4.00', dailyCap: '£16.30', weeklyCap: '£81.60' },
};

const MAIN_STATION_LOOKUP = new Map(
  STATIONS.filter((s) => s.route !== 'CROSS').map((s) => [s.name.toLowerCase(), s.name])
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

const NR_Z1_3_ZONES = new Set(['1', '1/2', '2', '2/3', '3', '3/4', '3/Trams fare zone']);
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

/** Looks up a loaded TfL station record by display name (null until ensureTflZonesLoaded() has run). */
export function getTflStationByName(name) {
  if (!tflState.loaded || typeof name !== 'string' || !name.trim()) return null;
  return tflState.byName.get(name.trim().toLowerCase()) || null;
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
  if (!stn || !stn.isNr || !NR_Z1_3_ZONES.has(stn.zone)) return false;
  const mapped = mapTflStationToCalculator(stn);
  if (mapped && mapped.kind === 'main') return false;
  return true;
}

/** Returns the closest inner zone number (e.g. "2/3" -> "2", "1/2" -> "1") for Zone 1 pricing */
export function primaryInnerZone(zoneStr) {
  if (!zoneStr) return null;
  const m = String(zoneStr).match(/\d+/);
  return m ? m[0] : null;
}

export function getZoneTariff(zoneStr) {
  if (/tram/i.test(zoneStr)) {
    return { summary: '£1.75 Hopper flat', cap: '£5.25/day cap' };
  }
  if (/outside/i.test(zoneStr)) {
    return { summary: 'Outside London Zones', cap: 'Point-to-point PAYG' };
  }
  const inner = primaryInnerZone(zoneStr);
  if (inner && TFL_ZONE_TARIFFS[inner]) {
    const t = TFL_ZONE_TARIFFS[inner];
    return { summary: `${t.peak} pk · ${t.offPeak} off-pk`, cap: `${t.dailyCap}/d · ${t.weeklyCap}/wk` };
  }
  return { summary: `Zone ${zoneStr} outer PAYG`, cap: 'Check TfL cap' };
}

/** Maps a TfL station record to a direct Calculator station option when supported (WCML/ECML/MML/BML/SWML/PDL/WRL or Zones 1–6) */
export function mapTflStationToCalculator(stn) {
  if (!stn || !stn.name) return null;
  const lower = stn.name.toLowerCase();
  const directMain = MAIN_STATION_LOOKUP.get(lower) || ALIAS_TO_MAIN.get(lower);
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
  const q = query.trim().toLowerCase();
  const qCompact = q.replace(/\s+/g, '');

  const filtered = tflState.stations.filter((s) => {
    if (!matchesZoneGroup(s.zone, zoneGroup)) return false;
    if (line !== 'ALL' && !s.lines.includes(line)) return false;
    if (!q) return true;
    const nameL = s.name.toLowerCase();
    const pcL = s.postcode.toLowerCase();
    const pcCompact = pcL.replace(/\s+/g, '');
    const linesL = s.linesText.toLowerCase();
    const zoneL = `tfl zone ${s.zone}`.toLowerCase();
    return (
      nameL.includes(q) ||
      pcL.includes(q) ||
      (qCompact.length >= 2 && pcCompact.includes(qCompact)) ||
      linesL.includes(q) ||
      zoneL.includes(q)
    );
  });

  // Rank exact & prefix station name matches first when a query is present
  if (q) {
    filtered.sort((a, b) => {
      const aL = a.name.toLowerCase();
      const bL = b.name.toLowerCase();
      const aScore = aL === q ? 0 : aL.startsWith(q) ? 1 : aL.includes(q) ? 2 : 3;
      const bScore = bL === q ? 0 : bL.startsWith(q) ? 1 : bL.includes(q) ? 2 : 3;
      if (aScore !== bScore) return aScore - bScore;
      return a.name.localeCompare(b.name, 'en-GB');
    });
  }

  return filtered;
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

/** Resolves core STATIONS names (including legacy "Zone 1"–"Zone 6" aliases) and "NR:<Name>" Zone 1-3 National Rail virtual stations */
export function resolveStation(id) {
  if (!id || typeof id !== 'string') return null;
  const normalized = normalizeStationId(id);
  if (STATION_BY_NAME.has(normalized)) return STATION_BY_NAME.get(normalized);
  if (!normalized.startsWith('NR:') || !tflState.loaded) return null;

  const rawName = normalized.slice(3).trim();
  const key = rawName.toLowerCase();
  const candidates = tflState.byNameList.get(key) || [];
  const stn =
    candidates.find((s) => s.name === rawName && isSelectableNrStation(s)) ||
    candidates.find((s) => isSelectableNrStation(s)) ||
    tflState.byName.get(key);
  if (!stn || !isSelectableNrStation(stn)) return null;

  const inner = primaryInnerZone(stn.zone);
  const tariffKey = stn.zone === '2/3' ? '2/3' : inner;
  const calcZone = mapZoneToCalcZone(stn.zone);
  const zoneTemplate = STATION_BY_NAME.get(calcZone);
  const nrTariff = NR_MIXED_TARIFFS[tariffKey] || NR_MIXED_TARIFFS[inner];
  const tflRail = isTflRailServed(stn);
  const crsEntry = NR_CRS_MAP[stn.name];
  const crs = crsEntry ? crsEntry.crs : `U${inner}`;
  const brFaresCode = crsEntry ? crsEntry.brFaresCode : (zoneTemplate?.brFaresCode || '0786');

  return {
    id: `NR:${stn.name}`,
    name: stn.name,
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
    lines: stn.lines,
    linesText: stn.linesText,
    postcode: stn.postcode,
    nearestTube: stn.nearestTube,
    tubePeakSingle: tflRail ? zoneTemplate.tubePeakSingle : nrTariff.peakSingle,
    tubeOffPeakSingle: tflRail ? zoneTemplate.tubeOffPeakSingle : nrTariff.offPeakSingle,
    tubeYouthOffPeakSingle: tflRail ? zoneTemplate.tubeYouthOffPeakSingle : nrTariff.youthOffPeakSingle,
    paygDailyPeakCap: tflRail ? zoneTemplate.paygDailyPeakCap : nrTariff.dailyPeakCap,
    paygDailyOffPeakCap: tflRail ? zoneTemplate.paygDailyOffPeakCap : nrTariff.dailyOffPeakCap,
    paygYouthOffPeakDailyCap: nrTariff.youthOffPeakDailyCap,
    paygWeeklyCap: tflRail ? zoneTemplate.paygWeeklyCap : nrTariff.weeklyCap,
  };
}

/**
 * Unified search across all WCML, ECML, MML, BML, SWML, PDL, WRL, London Zone (1–6) calculator stations
 * AND (once loaded) all 659 TfL stations (by name, CRS code, line, corridor, or postcode).
 */
export function searchUnifiedStations(query = '', limit = 8) {
  const q = query.trim().toLowerCase();
  const qCompact = q.replace(/\s+/g, '');
  if (!q) return [];

  const results = [];
  const seenCalcMain = new Set();

  // 1. Search all calculator stations (WCML, ECML, and TfL Zones 1–6)
  for (const s of STATIONS) {
    const nameL = s.name.toLowerCase();
    const shortZoneL = s.route === 'CROSS' ? nameL.replace(/^tfl\s+/, '') : '';
    const crsL = s.crs.toLowerCase();
    const routeL = s.route.toLowerCase();

    let rank = null;
    if (crsL === q || nameL === q || (shortZoneL && shortZoneL === q)) rank = 0;
    else if (nameL.startsWith(q) || crsL.startsWith(q) || (shortZoneL && shortZoneL.startsWith(q))) rank = 1;
    // "waterloo" / "victoria" should list the London terminus ahead of e.g. NR:Waterloo East
    else if (s.route !== 'CROSS' && nameL.startsWith('london ') && nameL.slice(7).startsWith(q)) rank = 1;
    else if (nameL.includes(q) || routeL === q || (routeL === 'cross' && 'london underground tfl zone'.includes(q))) rank = 3;

    if (rank != null) {
      if (s.route !== 'CROSS') seenCalcMain.add(s.name);
      results.push({
        name: s.name,
        meta: s.route === 'CROSS' ? 'TfL Zone · Tube / DLR / Overground / Elizabeth' : `${s.route} · ${s.crs}`,
        badge: s.route === 'CROSS' ? `TfL · ${s.crs}` : s.route,
        badgeTone: 'pos',
        calcStation: s.name,
        rank,
      });
    }
  }

  // 2. Search loaded TfL stations (skipping duplicates already matched directly as WCML/ECML stations)
  for (const s of tflState.stations) {
    const mapped = mapTflStationToCalculator(s);
    if (mapped && mapped.kind === 'main' && seenCalcMain.has(mapped.calcStation)) {
      continue;
    }

    const crsEntry = NR_CRS_MAP[s.name];
    const crsL = crsEntry ? crsEntry.crs.toLowerCase() : '';
    const nameL = s.name.toLowerCase();
    const pcL = s.postcode.toLowerCase();
    const pcCompact = pcL.replace(/\s+/g, '');
    const linesL = s.linesText.toLowerCase();
    const zoneL = `tfl zone ${s.zone}`.toLowerCase();

    let rank = null;
    if (crsL && crsL === q) rank = 0;
    else if (nameL === q) rank = 1;
    else if (nameL.startsWith(q) || (crsL && crsL.startsWith(q))) rank = 2;
    else if (nameL.includes(q)) rank = 4;
    else if (pcL.includes(q) || (qCompact.length >= 2 && pcCompact.includes(qCompact)) || linesL.includes(q) || zoneL.includes(q)) rank = 5;

    if (rank != null) {
      if (isSelectableNrStation(s)) {
        const shortZone = s.zone === '3/Trams fare zone' ? '3' : s.zone;
        const detailParts = [crsEntry?.crs, s.linesText, s.postcode].filter(Boolean);
        results.push({
          name: s.name,
          meta: detailParts.join(' · '),
          badge: `NR · Z${shortZone}`,
          badgeTone: 'pos',
          calcStation: `NR:${s.name}`,
          rank,
        });
      } else {
        const zoneLabel = /tram|outside/i.test(s.zone) ? s.zone : `TfL Zone ${s.zone}`;
        const detailParts = [s.linesText, s.postcode].filter(Boolean);
        if (mapped && mapped.kind === 'zone') {
          detailParts.push(
            isDualZone(s.zone) ? `Charged as cheapest of Zones ${s.zone.replace(/\/Trams fare zone$/, '')}` : `Sets ${mapped.calcStation}`
          );
          if (!s.isNr) detailParts.push('No NR ticket printing');
        } else if (!mapped) detailParts.push('Outside Z1–6');

        results.push({
          name: s.name,
          meta: detailParts.join(' · '),
          badge: zoneLabel,
          badgeTone: mapped ? 'pos' : '',
          calcStation: mapped ? mapped.calcStation : null,
          rank,
        });
      }
    }
  }

  results.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'en-GB'));
  return results.slice(0, limit);
}
