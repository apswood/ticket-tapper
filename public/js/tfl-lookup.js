import { TFL_STATIONS, TFL_FEED_DATE } from './tfl-zones.js?v=5';
import { STATIONS, STATION_BY_NAME, NR_MIXED_TARIFFS } from './data.js?v=5';

export { TFL_STATIONS, TFL_FEED_DATE };

// TfL March 2026 reference Tube/PAYG fares to Zone 1 and daily/weekly caps
export const TFL_ZONE_TARIFFS = {
  '1': { peak: '£3.10', offPeak: '£3.00', dailyCap: '£8.90', weeklyCap: '£44.70' },
  '2': { peak: '£3.60', offPeak: '£3.10', dailyCap: '£8.90', weeklyCap: '£44.70' },
  '3': { peak: '£3.90', offPeak: '£3.30', dailyCap: '£10.50', weeklyCap: '£52.50' },
  '4': { peak: '£4.70', offPeak: '£3.50', dailyCap: '£12.80', weeklyCap: '£64.20' },
  '5': { peak: '£5.30', offPeak: '£3.80', dailyCap: '£15.30', weeklyCap: '£76.40' },
  '6': { peak: '£5.80', offPeak: '£4.00', dailyCap: '£16.30', weeklyCap: '£81.60' },
};

const MAIN_STATION_LOOKUP = new Map(
  STATIONS.filter((s) => s.route !== 'CROSS').map((s) => [s.name.toLowerCase(), s.name])
);

// Also map common TfL names to our WCML/ECML station names (e.g. "Euston" -> "London Euston")
const ALIAS_TO_MAIN = new Map([
  ['euston', 'London Euston'],
  ["king's cross st. pancras", "London King's Cross"],
  ["king's cross st pancras", "London King's Cross"],
  ["king's cross", "London King's Cross"],
  ['st pancras international', 'London St Pancras'],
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
};

const TFL_BY_NAME = new Map(TFL_STATIONS.map((s) => [s.name.toLowerCase(), s]));

export function mapZoneToCalcZone(zoneStr) {
  if (zoneStr === '1' || zoneStr === '1/2') return 'Zone 1';
  if (zoneStr === '2') return 'Zone 2';
  if (zoneStr === '2/3') return 'Zone 2/3';
  if (zoneStr === '3' || zoneStr === '3/4' || zoneStr === '3/Trams fare zone') return 'Zone 3';
  return null;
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

/** Maps a TfL station record to a direct Calculator station option when supported */
export function mapTflStationToCalculator(stn) {
  const lower = stn.name.toLowerCase();
  const directMain = MAIN_STATION_LOOKUP.get(lower) || ALIAS_TO_MAIN.get(lower);
  if (directMain) {
    return { calcStation: directMain, actionLabel: 'Use station', kind: 'main' };
  }
  if (stn.zone === '1' || stn.zone === '1/2') {
    return { calcStation: 'Zone 1', actionLabel: 'Use Zone 1', kind: 'zone' };
  }
  if (stn.zone === '2') {
    return { calcStation: 'Zone 2', actionLabel: 'Use Zone 2', kind: 'zone' };
  }
  if (stn.zone === '2/3') {
    return { calcStation: 'Zone 2/3', actionLabel: 'Use Zone 2/3', kind: 'zone' };
  }
  if (stn.zone === '3' || stn.zone === '3/4') {
    return { calcStation: 'Zone 3', actionLabel: 'Use Zone 3', kind: 'zone' };
  }
  return null;
}

export function matchesZoneGroup(zoneStr, group) {
  if (group === 'ALL') return true;
  if (group === '1') return zoneStr === '1' || zoneStr === '1/2';
  if (group === '2') return zoneStr === '2' || zoneStr === '1/2';
  if (group === '2/3') return zoneStr === '2/3';
  if (group === '3') return zoneStr === '3' || zoneStr === '2/3' || zoneStr === '3/4';
  if (group === '4-6') return /^(4|5|6|3\/4|4\/5|5\/6|3\/4\/5\/6)$/.test(zoneStr);
  if (group === '7+') return /^(7|8|9|7\/8|8\/9|Outside|Trams fare zone)$/i.test(zoneStr);
  return zoneStr === group;
}

export function searchTflStations({ query = '', zoneGroup = 'ALL', line = 'ALL' } = {}) {
  const q = query.trim().toLowerCase();
  const qCompact = q.replace(/\s+/g, '');

  const filtered = TFL_STATIONS.filter((s) => {
    if (!matchesZoneGroup(s.zone, zoneGroup)) return false;
    if (line !== 'ALL' && !s.lines.includes(line)) return false;
    if (!q) return true;
    const nameL = s.name.toLowerCase();
    const pcL = s.postcode.toLowerCase();
    const pcCompact = pcL.replace(/\s+/g, '');
    const linesL = s.linesText.toLowerCase();
    const zoneL = `zone ${s.zone}`.toLowerCase();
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
  const set = new Set();
  for (const s of TFL_STATIONS) {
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
  const map = new Map(buckets.map((b) => [b.key, b]));
  for (const s of TFL_STATIONS) {
    if (s.zone === '1' || s.zone === '1/2') map.get('1').count++;
    else if (s.zone === '2') map.get('2').count++;
    else if (s.zone === '2/3') map.get('2/3').count++;
    else if (s.zone === '3' || s.zone === '3/4') map.get('3').count++;
    else if (s.zone === '4' || s.zone === '4/5') map.get('4').count++;
    else if (s.zone === '5' || s.zone === '5/6') map.get('5').count++;
    else if (s.zone === '6') map.get('6').count++;
    else map.get('7+').count++;
  }
  return buckets;
}

/** Resolves both core STATIONS names and "NR:<Name>" Zone 1-3 National Rail virtual stations */
export function resolveStation(id) {
  if (!id || typeof id !== 'string') return null;
  if (STATION_BY_NAME.has(id)) return STATION_BY_NAME.get(id);
  if (!id.startsWith('NR:')) return null;

  const rawName = id.slice(3).trim();
  const stn = TFL_STATIONS.find((s) => s.name === rawName && isSelectableNrStation(s))
    || TFL_BY_NAME.get(rawName.toLowerCase());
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
 * Unified search across all WCML, ECML, London Zone (1–3) calculator stations
 * AND all 659 TfL stations (by name, CRS code, line, corridor, or postcode).
 */
export function searchUnifiedStations(query = '', limit = 8) {
  const q = query.trim().toLowerCase();
  const qCompact = q.replace(/\s+/g, '');
  if (!q) return [];

  const results = [];
  const seenCalcMain = new Set();

  // 1. Search all 31 calculator stations (WCML, ECML, and London Zones 1–3)
  for (const s of STATIONS) {
    const nameL = s.name.toLowerCase();
    const crsL = s.crs.toLowerCase();
    const routeL = s.route.toLowerCase();

    let rank = null;
    if (crsL === q || nameL === q) rank = 0;
    else if (nameL.startsWith(q) || crsL.startsWith(q)) rank = 1;
    else if (nameL.includes(q) || routeL === q || (routeL === 'cross' && 'london underground'.includes(q))) rank = 3;

    if (rank != null) {
      if (s.route !== 'CROSS') seenCalcMain.add(s.name);
      results.push({
        name: s.name,
        meta: s.route === 'CROSS' ? 'London Underground · TfL Zone' : `${s.route} · ${s.crs}`,
        badge: s.route === 'CROSS' ? s.crs : s.route,
        badgeTone: 'pos',
        calcStation: s.name,
        rank,
      });
    }
  }

  // 2. Search all TfL stations (skipping duplicates already matched directly as WCML/ECML stations)
  for (const s of TFL_STATIONS) {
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
    const zoneL = `zone ${s.zone}`.toLowerCase();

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
        const zoneLabel = /tram|outside/i.test(s.zone) ? s.zone : `Zone ${s.zone}`;
        const detailParts = [s.linesText, s.postcode].filter(Boolean);
        if (mapped && mapped.kind === 'zone') detailParts.push(`Sets ${mapped.calcStation}`);
        else if (!mapped) detailParts.push('Outside Z1–3');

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
