// Everything the miner borrows from the app itself: stations, TfL pay as you go prices, OSIs and the calculator's own best.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { STATIONS, STATION_BY_NAME, ROUTE_META, NR_MIXED_TARIFFS } from '../../public/js/data.js';
import { evaluateJourney, tflZonalFare } from '../../public/js/engine.js';
import { findOsiBetween } from '../../public/js/osi-data.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
// The weekday the miner prices; TT_MINE_DATE overrides it (for example for the fare explainer, M10)
export const MINE_DATE = process.env.TT_MINE_DATE || '2027-01-12';
/** Calculator Railcard -> its code in the fares feed (RLC), for per-ticket Railcard validity (TICK-P09-08). */
export const RAILCARD_FEED_CODES = {
  'Network Railcard': 'NEW', '16-25 Railcard': 'YNG', '26-30 Railcard': 'TST', 'Two Together Railcard': '2TR',
  'Senior Railcard': 'SRN', 'Disabled Persons Railcard': 'DIS', '16-17 Saver': 'TSU',
};

export const appStations = STATIONS.filter((s) => /^[A-Z]{3}$/.test(s.crs || '') && s.order >= 1).map((s) => ({
  name: s.name,
  crs: s.crs,
  route: s.route,
  routes: [s.route, ...(s.alsoRoutes || [])],
  order: s.order,
}));
export const routeLabels = Object.fromEntries(Object.values(ROUTE_META).map((r) => [r.id, r.label]));

const TOC_NAMES = {
  LM: 'London Northwestern', VT: 'Avanti West Coast', TL: 'Thameslink', GN: 'Great Northern', SN: 'Southern',
  GX: 'Gatwick Express', SW: 'South Western Railway', EM: 'East Midlands Railway', GR: 'LNER', XR: 'Elizabeth line',
  GW: 'GWR', XC: 'CrossCountry', LO: 'London Overground', CS: 'Caledonian Sleeper', HT: 'Hull Trains',
  GC: 'Grand Central', LD: 'Lumo', LF: 'Lumo', LE: 'Greater Anglia', SE: 'Southeastern', CH: 'Chiltern',
};

// Stations on the corridors where you can change to the Tube (zone as charged); `tube` is null where there is no Tube
const HUBS = {
  FPK: { zone: 2, tube: 'Finsbury Park' },
  HHY: { zone: 2, tube: 'Highbury & Islington' },
  KTN: { zone: 2, tube: 'Kentish Town' },
  WHP: { zone: 2, tube: 'West Hampstead' },
  VXH: { zone: 2, tube: 'Vauxhall' },
  CLJ: { zone: 2, tube: null },
  BAL: { zone: 3, tube: 'Balham' },
  WIM: { zone: 3, tube: 'Wimbledon' },
  RMD: { zone: 4, tube: 'Richmond' },
  HRW: { zone: 5, tube: 'Harrow & Wealdstone' },
};
const OSI_NAMES = {
  EUS: ['Euston NR', 'Euston Square'], KGX: ['Kings Cross NR', 'Kings Cross LU'], STP: ['St Pancras Intl', 'Kings Cross LU'],
  VIC: ['Victoria NR', 'Victoria V LU'], LBG: ['London Bridge NR', 'London Bridge LU'], WAT: ['Waterloo NR', 'Waterloo LU'],
};
const pence = (gbp) => Math.round(gbp * 100);

export const tfl = {
  tocName: (t) => TOC_NAMES[t] || t,
  hubs: HUBS,
  /** Tube singles from a zone to the far side of Zone 1 / Zone 2, in pence for all trips (always through Zone 1). */
  tube: (zone, target, peak, trips) => pence(tflZonalFare(1, Math.max(zone, target))[peak ? 'peak' : 'offPeak']) * trips,
  mixed: (zone, peak, trips) => {
    const t = NR_MIXED_TARIFFS[String(zone)];
    return t ? pence(peak ? t.peakSingle : t.offPeakSingle) * trips : null;
  },
  /** Zones 1-2 contactless daily cap in pence (TICK-P09-12: several London trips in a day). */
  cap12: (peak) => pence(STATION_BY_NAME.get('London Euston')[peak ? 'paygDailyPeakCap' : 'paygDailyOffPeakCap']),
  osi: (crs) => {
    const n = OSI_NAMES[crs];
    const rule = n && findOsiBetween(n[0], n[1]);
    return rule ? { from: n[0], to: n[1], mins: rule.mins } : null;
  },
};

/** The calculator's cheapest daily price in pence, or null when it cannot price the journey. */
export function calculatorBest(input) {
  try {
    const res = evaluateJourney(input, { month: 6 });
    const prices = res.options.map((o) => o.daily).filter((p) => p != null && p > 0);
    return prices.length ? pence(Math.min(...prices)) : null;
  } catch {
    return null;
  }
}

/** Contactless price in pence; null if either end does not take it, undefined if both do but the calculator has no price. */
export function paygPrice(input) {
  const ends = [input.from, input.to].map((n) => STATION_BY_NAME.get(n));
  if (ends.some((s) => !s?.contactlessValid)) return null;
  // Between two stations outside London the calculator shows the daily cap, not the fare
  if (ends.every((s) => s.order > 1)) return undefined;
  try {
    const option = evaluateJourney(input, { month: 6 }).options.find((o) => o.id === 'contactless');
    return option?.daily > 0 ? pence(option.daily) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Fingerprint of the miner's own code, so tests can tell when the output needs re-running. The app's fares are left out on
 * purpose: the raw files are not in git, so editing them must not fail CI. Tests compare the rows with the live calculator.
 */
export function sourceHash() {
  const h = crypto.createHash('sha256');
  for (const rel of [
    'scripts/mine-fare-anomalies.mjs', 'scripts/miner/app-context.mjs', 'scripts/miner/boj-restrictions.json', 'scripts/miner/extra-stations.mjs',
    'scripts/miner/fares.mjs', 'scripts/miner/mine.mjs', 'scripts/miner/timetable.mjs', 'scripts/miner/validity.mjs',
  ]) {
    h.update(rel).update(fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'));
  }
  return h.digest('hex').slice(0, 16);
}
