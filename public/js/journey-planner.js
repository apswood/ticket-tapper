/**
 * Multi-Terminus "Next Valid Train" & Quickest Journey Planner (TICK-P06-04).
 *
 * Compares multiple London termini simultaneously (e.g. (STP | KGX | MOG) -> WGC)
 * either right now (via cached /api/departures Darwin LDBWS) or at a user-selected
 * departure time, ranking Quickest Arrival vs Cheapest Valid Ticket using National Rail
 * ticket prices and barred times (public/js/planner-fares.js) and station metadata
 * (public/js/rdm-stations.js).
 */
import { PLANNER_FARES } from './planner-fares.js';
import { getRdmStationInfo, RDM_STATIONS, RDM_STATIONS_META } from './rdm-stations.js';
import { STATIONS, TFL_PAYG_ZONAL_FARES } from './data.js';
import {
  findPatternsBetween,
  orientedPatternsFrom,
  callingPointsFromPattern,
  buildServiceRoute,
  stationNameFor,
} from './line-patterns.js';

export const PLANNER_LICENCE = Object.freeze({
  publisher: RDM_STATIONS_META.publisher,
  attribution: 'Powered by National Rail via Rail Data Marketplace',
  nonEndorsement: RDM_STATIONS_META.nonEndorsement,
  disclaimer: RDM_STATIONS_META.disclaimer,
});

/**
 * "Going to" groups: each line listed with the London terminus most people
 * start from. Order here is the order of the planner's destination picker.
 */
const G_WCML = 'WCML · London Euston';
const G_ECML = "ECML & Great Northern · King's Cross / Moorgate";
const G_MML = 'MML & Thameslink · St Pancras';
const G_BML = 'Brighton Main Line · Victoria / London Bridge';
const G_SW = 'South Western · Waterloo';
const G_GW = 'GWML & Elizabeth line · Paddington';
const G_GE = 'GEML & Elizabeth line · Liverpool Street';
const G_LO = 'London Overground & orbital interchanges';
const G_LDN = 'Into London (termini & Thameslink core)';

export const PLANNER_LINE_GROUPS = Object.freeze([G_WCML, G_ECML, G_MML, G_BML, G_SW, G_GW, G_GE, G_LO, G_LDN]);

const CORE_PRESETS = {
  WGC: {
    destination: 'WGC',
    label: 'Welwyn Garden City',
    corridorGroup: G_ECML,
    lineSummary: 'Great Northern & Thameslink',
    origins: ['KGX', 'STP', 'MOG', 'FPK'],
    defaultOrigins: ['KGX', 'STP', 'MOG'],
    defaultWalkMins: { KGX: 0, STP: 4, MOG: 0, FPK: 0 },
    typicalJourneyMins: { KGX: 25, MOG: 43, STP: 33, FPK: 20 },
    // Representative hourly departure minutes past the hour for offline/chosen-time planning
    typicalDepartMinutes: {
      KGX: [6, 22, 36, 52],
      MOG: [8, 28, 48],
      STP: [14, 44],
      FPK: [11, 27, 41, 57],
    },
  },
  SVG: {
    destination: 'SVG',
    label: 'Stevenage',
    corridorGroup: G_ECML,
    lineSummary: 'ECML, Great Northern & Thameslink',
    origins: ['KGX', 'STP', 'MOG', 'FPK'],
    defaultOrigins: ['KGX', 'STP', 'MOG'],
    defaultWalkMins: { KGX: 0, STP: 4, MOG: 0, FPK: 0 },
    typicalJourneyMins: { KGX: 23, MOG: 51, STP: 38, FPK: 18 },
    typicalDepartMinutes: {
      KGX: [5, 22, 35, 52],
      MOG: [12, 42],
      STP: [14, 44],
      FPK: [10, 27, 40, 57],
    },
  },
  RDG: {
    destination: 'RDG',
    label: 'Reading',
    corridorGroup: G_GW,
    lineSummary: 'Elizabeth line, GWR & South Western Railway',
    origins: ['PAD', 'EAL', 'ZFD', 'LST', 'WAT'],
    defaultOrigins: ['PAD', 'EAL', 'ZFD', 'WAT'],
    defaultWalkMins: { PAD: 0, EAL: 0, ZFD: 0, LST: 0, WAT: 0 },
    typicalJourneyMins: { PAD: 28, EAL: 44, ZFD: 60, LST: 65, WAT: 78 },
    typicalDepartMinutes: {
      PAD: [2, 15, 32, 45],
      EAL: [10, 25, 40, 55],
      ZFD: [6, 36],
      LST: [1, 31],
      WAT: [20, 50],
    },
  },
  HXX: {
    destination: 'HXX',
    label: 'Heathrow T2 & T3',
    corridorGroup: G_GW,
    lineSummary: 'Elizabeth line & Heathrow Express',
    origins: ['PAD', 'EAL', 'ZFD', 'LST', 'SRA'],
    defaultOrigins: ['PAD', 'EAL', 'ZFD', 'LST'],
    defaultWalkMins: { PAD: 0, EAL: 0, ZFD: 0, LST: 0, SRA: 0 },
    typicalJourneyMins: { PAD: 24, EAL: 19, ZFD: 37, LST: 42, SRA: 50 },
    typicalDepartMinutes: {
      PAD: [0, 15, 30, 45],
      EAL: [8, 23, 38, 53],
      ZFD: [4, 19, 34, 49],
      LST: [0, 15, 30, 45],
      SRA: [6, 36],
    },
  },
  SNF: {
    destination: 'SNF',
    label: 'Shenfield',
    corridorGroup: G_GE,
    lineSummary: 'Elizabeth line & Greater Anglia',
    origins: ['LST', 'SRA', 'ZFD', 'PAD'],
    defaultOrigins: ['LST', 'SRA', 'ZFD', 'PAD'],
    defaultWalkMins: { LST: 0, SRA: 0, ZFD: 0, PAD: 0 },
    typicalJourneyMins: { LST: 24, SRA: 16, ZFD: 47, PAD: 55 },
    typicalDepartMinutes: {
      LST: [5, 20, 35, 50],
      SRA: [13, 28, 43, 58],
      ZFD: [1, 16, 31, 46],
      PAD: [9, 24, 39, 54],
    },
  },
  ABW: {
    destination: 'ABW',
    label: 'Abbey Wood',
    corridorGroup: G_GE,
    lineSummary: 'Elizabeth line & Southeastern',
    origins: ['PAD', 'ZFD', 'LST', 'LBG'],
    defaultOrigins: ['PAD', 'ZFD', 'LST', 'LBG'],
    defaultWalkMins: { PAD: 0, ZFD: 0, LST: 0, LBG: 0 },
    typicalJourneyMins: { PAD: 29, ZFD: 20, LST: 16, LBG: 24 },
    typicalDepartMinutes: {
      PAD: [3, 18, 33, 48],
      ZFD: [11, 26, 41, 56],
      LST: [14, 29, 44, 59],
      LBG: [7, 22, 37, 52],
    },
  },
  BTN: {
    destination: 'BTN',
    label: 'Brighton',
    corridorGroup: G_BML,
    lineSummary: 'Southern, Thameslink & Gatwick Express',
    origins: ['VIC', 'LBG', 'BFR', 'STP', 'CLJ'],
    defaultOrigins: ['VIC', 'LBG', 'BFR', 'STP'],
    defaultWalkMins: { VIC: 0, LBG: 0, BFR: 0, STP: 0, CLJ: 0 },
    typicalJourneyMins: { VIC: 58, LBG: 63, BFR: 70, STP: 82, CLJ: 51 },
    typicalDepartMinutes: {
      VIC: [0, 15, 30, 45],
      LBG: [7, 22, 37, 52],
      BFR: [1, 16, 31, 46],
      STP: [25, 55],
      CLJ: [7, 22, 37, 52],
    },
  },
  SAC: {
    destination: 'SAC',
    label: 'St Albans City',
    corridorGroup: G_MML,
    lineSummary: 'Thameslink',
    origins: ['STP', 'ZFD', 'CTK', 'BFR', 'LBG'],
    defaultOrigins: ['STP', 'ZFD', 'BFR'],
    defaultWalkMins: { STP: 0, ZFD: 0, CTK: 0, BFR: 0, LBG: 0 },
    typicalJourneyMins: { STP: 20, ZFD: 25, CTK: 27, BFR: 29, LBG: 34 },
    typicalDepartMinutes: {
      STP: [3, 12, 23, 32, 43, 52],
      ZFD: [8, 17, 28, 37, 48, 57],
      CTK: [6, 26, 46],
      BFR: [4, 13, 24, 33, 44, 53],
      LBG: [10, 30, 50],
    },
  },
  MKC: {
    destination: 'MKC',
    label: 'Milton Keynes Central',
    corridorGroup: G_WCML,
    lineSummary: 'London Northwestern & Avanti West Coast',
    origins: ['EUS', 'CLJ', 'WFJ'],
    defaultOrigins: ['EUS', 'CLJ'],
    defaultWalkMins: { EUS: 0, CLJ: 0, WFJ: 0 },
    typicalJourneyMins: { EUS: 35, CLJ: 66, WFJ: 29 },
    typicalDepartMinutes: {
      EUS: [4, 24, 34, 54],
      CLJ: [16, 46],
      WFJ: [19, 49],
    },
  },
  WOK: {
    destination: 'WOK',
    label: 'Woking',
    corridorGroup: G_SW,
    lineSummary: 'South Western Railway',
    origins: ['WAT', 'CLJ', 'WIM'],
    defaultOrigins: ['WAT', 'CLJ'],
    defaultWalkMins: { WAT: 0, CLJ: 0, WIM: 0 },
    typicalJourneyMins: { WAT: 27, CLJ: 21, WIM: 18 },
    typicalDepartMinutes: {
      WAT: [5, 20, 35, 50],
      CLJ: [12, 27, 42, 57],
      WIM: [16, 46],
    },
  },
};

/**
 * Every other RDM station, sorted onto its line and the terminus people mostly
 * travel from. [crs, group, line summary, Travel-from origins, how many origins
 * start selected, direction].
 * Origins are ones with a direct train in line-patterns.js, so the calling
 * points and timetable estimates line up. Watford Junction is reachable from
 * Euston (LNR + Overground Lioness) and from Clapham Junction / West Brompton on
 * the West London Line (Southern; the Overground Mildmay needs a change at
 * Willesden Junction onto the Lioness).
 */
const EXTRA_DESTINATIONS = [
  ['HML', G_WCML, 'London Northwestern Railway', ['EUS', 'WFJ', 'HRW'], 2],
  ['WFJ', G_WCML, 'LNR, Overground Lioness & Southern (West London Line)', ['EUS', 'CLJ', 'WBP', 'WIJ', 'HRW', 'ECR'], 3],
  ['FPK', G_ECML, 'Great Northern & Thameslink', ['KGX', 'MOG', 'STP', 'HHY'], 3],
  ['PBO', G_ECML, 'LNER, Great Northern & Thameslink', ['KGX', 'STP', 'FPK', 'ZFD', 'LBG'], 3],
  ['LTN', G_MML, 'Thameslink & East Midlands Railway', ['STP', 'ZFD', 'BFR', 'LBG', 'CTK'], 3],
  ['LUT', G_MML, 'Thameslink & East Midlands Railway', ['STP', 'ZFD', 'BFR', 'LBG', 'CTK'], 3],
  ['BDM', G_MML, 'Thameslink & East Midlands Railway', ['STP', 'ZFD', 'BFR', 'LBG', 'CTK'], 3],
  ['ECR', G_BML, 'Southern & Thameslink', ['VIC', 'LBG', 'BFR', 'STP', 'CLJ', 'WBP'], 3],
  ['GTW', G_BML, 'Gatwick Express, Southern & Thameslink', ['VIC', 'LBG', 'BFR', 'STP', 'CLJ'], 3],
  ['TBD', G_BML, 'Southern & Thameslink', ['VIC', 'LBG', 'BFR', 'STP', 'CLJ'], 3],
  ['HHE', G_BML, 'Southern & Thameslink', ['VIC', 'LBG', 'BFR', 'STP', 'CLJ'], 3],
  ['VXH', G_SW, 'South Western Railway', ['WAT', 'CLJ', 'WIM', 'SUR'], 2],
  ['PUT', G_SW, 'South Western Railway', ['WAT', 'VXH', 'CLJ'], 3],
  ['WIM', G_SW, 'South Western Railway & Thameslink', ['WAT', 'VXH', 'CLJ', 'STP', 'BFR', 'ZFD'], 3],
  ['RMD', G_SW, 'South Western Railway & Overground Mildmay', ['WAT', 'VXH', 'CLJ', 'WIJ', 'SRA', 'HHY'], 3],
  ['SUR', G_SW, 'South Western Railway', ['WAT', 'VXH', 'CLJ', 'WIM'], 3],
  ['SNS', G_SW, 'South Western Railway (Reading & Windsor lines)', ['WAT', 'VXH', 'CLJ', 'PUT', 'RMD', 'TWI', 'FEL'], 3],
  ['WRY', G_SW, 'South Western Railway (Windsor line)', ['WAT', 'VXH', 'CLJ', 'PUT', 'RMD', 'TWI', 'SNS'], 3],
  ['SNY', G_SW, 'South Western Railway (Windsor line)', ['WAT', 'VXH', 'CLJ', 'PUT', 'RMD', 'TWI', 'SNS'], 3],
  ['DAT', G_SW, 'South Western Railway (Windsor line)', ['WAT', 'VXH', 'CLJ', 'PUT', 'RMD', 'TWI', 'SNS'], 3],
  ['WNR', G_SW, 'South Western Railway (Windsor & Eton Riverside)', ['WAT', 'VXH', 'CLJ', 'PUT', 'RMD', 'TWI', 'SNS'], 3],
  ['TWI', G_SW, 'South Western Railway (Reading, Windsor & Kingston Loop)', ['WAT', 'VXH', 'CLJ', 'PUT', 'RMD', 'WIM'], 3],
  ['HOU', G_SW, 'South Western Railway (Hounslow Loop)', ['WAT', 'VXH', 'CLJ', 'PUT', 'RMD', 'TWI'], 3],
  ['KNG', G_SW, 'South Western Railway (Kingston Loop & Shepperton)', ['WAT', 'VXH', 'CLJ', 'WIM', 'RMD', 'TWI'], 3],
  ['TED', G_SW, 'South Western Railway (Kingston Loop & Shepperton)', ['WAT', 'VXH', 'CLJ', 'WIM', 'KNG', 'RMD'], 3],
  ['SHP', G_SW, 'South Western Railway (Shepperton branch)', ['WAT', 'VXH', 'CLJ', 'WIM', 'KNG', 'TED'], 3],
  ['HMC', G_SW, 'South Western Railway (Hampton Court branch)', ['WAT', 'VXH', 'CLJ', 'WIM', 'SUR'], 3],
  ['CSS', G_SW, 'South Western Railway (Chessington branch)', ['WAT', 'VXH', 'CLJ', 'WIM', 'RAY'], 3],
  ['EPS', G_SW, 'South Western Railway (Epsom & Dorking line)', ['WAT', 'VXH', 'CLJ', 'WIM', 'RAY'], 3],
  ['LHD', G_SW, 'South Western Railway (Mole Valley / Dorking line)', ['WAT', 'VXH', 'CLJ', 'WIM', 'EPS'], 3],
  ['DKG', G_SW, 'South Western Railway (Dorking line)', ['WAT', 'VXH', 'CLJ', 'WIM', 'EPS', 'LHD'], 3],
  ['CHY', G_SW, 'South Western Railway (Chertsey branch)', ['WAT', 'VXH', 'CLJ', 'HOU', 'SNS', 'VIR'], 3],
  ['AHT', G_SW, 'South Western Railway (Alton line)', ['WAT', 'CLJ', 'SUR', 'WOK'], 3],
  ['FNH', G_SW, 'South Western Railway (Alton line)', ['WAT', 'CLJ', 'SUR', 'WOK', 'AHT'], 3],
  ['GLD', G_SW, 'South Western Railway (via Woking & Cobham)', ['WAT', 'CLJ', 'WIM', 'SUR'], 3],
  ['BSK', G_SW, 'South Western Railway', ['WAT', 'CLJ', 'SUR', 'WOK'], 2],
  ['EAL', G_GW, 'Elizabeth line & GWR', ['PAD', 'ZFD', 'LST', 'SRA'], 3],
  ['HAY', G_GW, 'Elizabeth line', ['PAD', 'EAL', 'ZFD', 'LST'], 3],
  ['SLO', G_GW, 'Elizabeth line & GWR', ['PAD', 'EAL', 'ZFD', 'LST'], 3],
  ['MAI', G_GW, 'Elizabeth line & GWR', ['PAD', 'EAL', 'ZFD', 'LST'], 3],
  ['SRA', G_GE, 'Elizabeth line, Greater Anglia & Overground', ['LST', 'ZFD', 'PAD', 'HHY', 'CLJ', 'RMD'], 3],
  ['CLJ', G_LO, 'SWR, Southern & Overground', ['WAT', 'VIC', 'VXH', 'WBP', 'HHY', 'ECR'], 3],
  ['WBP', G_LO, 'Overground Mildmay & Southern', ['CLJ', 'WIJ', 'SRA', 'ECR', 'HHY'], 3],
  ['WIJ', G_LO, 'Overground Lioness & Mildmay', ['EUS', 'CLJ', 'WBP', 'RMD', 'SRA', 'HHY'], 3],
  ['HHY', G_LO, 'Great Northern & Overground', ['MOG', 'FPK', 'SRA', 'CLJ', 'WIJ'], 3],
  ['EUS', G_LDN, 'WCML & Overground Lioness', ['MKC', 'HML', 'WFJ', 'WIJ'], 3, 'toLondon'],
  ['KGX', G_LDN, 'ECML & Great Northern', ['PBO', 'SVG', 'WGC', 'FPK'], 3, 'toLondon'],
  ['MOG', G_LDN, 'Great Northern', ['WGC', 'SVG', 'FPK', 'HHY'], 3, 'toLondon'],
  ['STP', G_LDN, 'MML & Thameslink', ['BDM', 'LUT', 'LTN', 'SAC'], 3, 'toLondon'],
  ['ZFD', G_LDN, 'Thameslink & Elizabeth line', ['SAC', 'LTN', 'GTW', 'RDG', 'SNF', 'ABW'], 3, 'toLondon'],
  ['CTK', G_LDN, 'Thameslink core', ['BDM', 'SAC', 'BTN', 'GTW', 'WIM'], 3, 'toLondon'],
  ['BFR', G_LDN, 'Thameslink core', ['BDM', 'SAC', 'BTN', 'GTW', 'WIM'], 3, 'toLondon'],
  ['LBG', G_LDN, 'Thameslink, Southern & Southeastern', ['BTN', 'GTW', 'ECR', 'ABW', 'BDM'], 3, 'toLondon'],
  ['VIC', G_LDN, 'Brighton Main Line', ['BTN', 'HHE', 'GTW', 'ECR', 'CLJ'], 3, 'toLondon'],
  ['WAT', G_LDN, 'South Western', ['WNR', 'BSK', 'GLD', 'WOK', 'SUR', 'SNS', 'CLJ'], 3, 'toLondon'],
  ['PAD', G_LDN, 'GWML & Elizabeth line', ['RDG', 'MAI', 'SLO', 'HAY', 'EAL'], 3, 'toLondon'],
  ['LST', G_LDN, 'GEML & Elizabeth line', ['SNF', 'SRA', 'ABW'], 3, 'toLondon'],
];

const TOC_NAMES = {
  LM: 'LNR', VT: 'Avanti', LF: 'Lumo', TL: 'Thameslink', GN: 'Great Northern', SN: 'Southern', GX: 'Gatwick Express', SW: 'SWR',
  EM: 'EMR', GR: 'LNER', GC: 'Grand Central', XR: 'Elizabeth line', GW: 'GWR', LE: 'Greater Anglia', LO: 'Overground', SE: 'Southeastern',
};

// TfL pay as you go singles on the Elizabeth line (March 2026). Peak is 06:30-09:30 and 16:00-19:00 on weekdays, and any
// time between Zone 1 and Heathrow.
const TFL_PEAK = { XR: [[390, 569], [960, 1139]] };
const paygTier = (id, label, price, rest = {}) => ({ id, label, restrictionCode: 'PAYG', price, tocs: ['XR'], ...rest });
const HEATHROW_PAYG = [paygTier('payg-hxx', 'Elizabeth line pay as you go single', 15.5)];
const Z4_PAYG = [
  paygTier('payg-z4-offpeak', 'Zones 1-4 pay as you go single (off-peak)', TFL_PAYG_ZONAL_FARES.via1[4].offPeak, { weekday: TFL_PEAK }),
  paygTier('payg-z4-peak', 'Zones 1-4 pay as you go single (peak)', TFL_PAYG_ZONAL_FARES.via1[4].peak),
];
const PAYG_TIERS = {
  'PAD-HXX': HEATHROW_PAYG, 'ZFD-HXX': HEATHROW_PAYG, 'LST-HXX': HEATHROW_PAYG, 'SRA-HXX': HEATHROW_PAYG,
  'PAD-ABW': Z4_PAYG, 'ZFD-ABW': Z4_PAYG, 'LST-ABW': Z4_PAYG,
};

/** Return tickets from one station to another, cheapest first, or null when there are none on sale. */
export function fareTiersBetween(from, to) {
  const key = `${from}-${to}`;
  const rail = (PLANNER_FARES[key] || []).map((f) => ({
    id: `${key}-${f.ticket}-${f.price}`,
    label: f.tocs ? `${f.name} · ${f.tocs.map((t) => TOC_NAMES[t] || t).join(' / ')} only` : f.name,
    restrictionCode: f.code || 'ANY',
    price: f.price,
    tocs: f.tocs,
    weekday: f.weekday,
    weekend: f.weekend,
  }));
  const tiers = [...(PAYG_TIERS[key] || []), ...rail].sort((a, b) => a.price - b.price);
  return tiers.length ? tiers : null;
}

/**
 * Fares for every origin of a destination. An origin with no fare of its own gets the Anytime fares of the first origin
 * that has some, marked as a guide. Off-peak times differ by station, so those are not carried over.
 */
function presetFares(crs, origins) {
  const fareTiersByOrigin = {};
  for (const o of origins) {
    const tiers = fareTiersBetween(o, crs);
    if (tiers) fareTiersByOrigin[o] = tiers;
  }
  const anchor = origins.find((o) => fareTiersByOrigin[o]?.some((t) => t.restrictionCode === 'ANY' && !t.tocs));
  const defaultFareTiers = anchor
    ? fareTiersByOrigin[anchor]
        .filter((t) => t.restrictionCode === 'ANY' && !t.tocs)
        .map((t) => ({ ...t, label: `${t.label} (guide, ${anchor} price)` }))
    : [];
  return { fareTiersByOrigin, defaultFareTiers };
}

/** Is a ticket valid on a train leaving at this time? Barred times come from testing it against the real timetable. */
export function checkTier(tier, depHHMM, { dayType = 'weekday', operatorCode = null } = {}) {
  if (tier.tocs && operatorCode && !tier.tocs.includes(operatorCode)) {
    return { valid: false, reason: `Only valid on ${tier.tocs.map((t) => TOC_NAMES[t] || t).join(' / ')}.`, nextValidTime: null };
  }
  const dep = parseHHMM(depHHMM);
  if (dep === null) return { valid: false, reason: 'Departure time unknown.', nextValidTime: null };
  const byToc = tier[dayType === 'weekend' ? 'weekend' : 'weekday'] || {};
  // Operator unknown, or not seen on this route in the timetable: the time must be allowed for all of them
  const ranges = byToc[operatorCode] || Object.values(byToc).flat();
  const hit = ranges.find(([a, b]) => dep >= a && dep <= b);
  if (!hit) return { valid: true, reason: 'Valid on this train.', nextValidTime: null };
  const next = hit[1] < 1439 ? formatHHMM(hit[1] + 1) : null;
  return { valid: false, reason: next ? `Not valid until ${next}.` : 'Not valid for the rest of the day.', nextValidTime: next };
}

function buildExtraPreset([crs, group, lineSummary, origins, defaultCount, direction = 'fromLondon']) {
  const info = getRdmStationInfo(crs);
  const typicalJourneyMins = {};
  const defaultWalkMins = {};
  for (const o of origins) {
    const best = findPatternsBetween(o, crs)[0];
    typicalJourneyMins[o] = best ? best.journeyMins : 35;
    defaultWalkMins[o] = 0;
  }
  return {
    destination: crs,
    label: info?.name || stationNameFor(crs),
    corridorGroup: group,
    lineSummary,
    direction,
    origins,
    defaultOrigins: origins.slice(0, defaultCount),
    defaultWalkMins,
    typicalJourneyMins,
    ...presetFares(crs, origins),
  };
}

export const MULTI_TERMINUS_GROUPS = Object.freeze({
  ...Object.fromEntries(Object.entries(CORE_PRESETS).map(([crs, p]) => [crs, { ...p, ...presetFares(crs, p.origins) }])),
  ...Object.fromEntries(EXTRA_DESTINATIONS.filter(([crs]) => !CORE_PRESETS[crs]).map((row) => [row[0], buildExtraPreset(row)])),
});

function parseHHMM(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatHHMM(totalMinutes) {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseIsoToLondonMinutes(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return null;
  const dt = new Date(isoStr);
  if (!Number.isNaN(dt.getTime())) {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(dt);
      const hPart = parts.find((p) => p.type === 'hour')?.value;
      const mPart = parts.find((p) => p.type === 'minute')?.value;
      if (hPart != null && mPart != null) {
        return (Number(hPart) % 24) * 60 + Number(mPart);
      }
    } catch {
      // Fallback below
    }
  }
  const m = isoStr.match(/T(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Identity for a timetable-estimate train: the pattern, its direction and the
 * time it leaves the pattern's first stop. The same train seen from Moorgate and
 * Finsbury Park gets the same key.
 */
function scheduledTrainKey(oriented, depMin, journeyMins) {
  if (!oriented) return null;
  const base = oriented.stops[oriented.originIndex][1];
  const leg = oriented.stops[oriented.destIndex][1] - base;
  const scale = journeyMins && leg > 0 ? journeyMins / leg : 1;
  const start = (((depMin - Math.round(base * scale)) % 1440) + 1440) % 1440;
  return `pat:${oriented.pattern.id}:${oriented.reversed ? 'r' : 'f'}:${start}`;
}

/**
 * Generate representative scheduled boards for a chosen departure time (when planning
 * ahead or when live Darwin LDBWS is offline/unconfigured).
 */
export function buildScheduledBoards(destinationCrs, { origins, departTime = '09:00', horizonMinutes = 90 } = {}) {
  const destUpper = String(destinationCrs || '').trim().toUpperCase();
  const preset = MULTI_TERMINUS_GROUPS[destUpper] || null;
  const destInfo = getRdmStationInfo(destUpper);
  if (!preset && !destInfo && !/^[A-Z]{3}$/.test(destUpper)) return [];
  const startMin = parseHHMM(departTime) ?? 540;
  const targetOrigins = origins?.length
    ? origins.map((c) => c.toUpperCase())
    : preset?.defaultOrigins || preset?.origins || ['KGX', 'STP'];

  const patName = stationNameFor(destUpper);
  const destLabel =
    preset?.label ||
    destInfo?.name ||
    (patName !== destUpper ? patName : STATIONS.find((s) => s.crs === destUpper)?.name) ||
    destUpper;
  const generatedAt = new Date().toISOString();
  const endMin = startMin + horizonMinutes;

  const makeService = (crs, depMin, journeyMins, oriented, fallbackOp) => {
    const std = formatHHMM(depMin);
    const arr = formatHHMM(depMin + journeyMins);
    const pat = oriented?.pattern || null;
    const route = oriented ? callingPointsFromPattern(oriented, depMin, journeyMins) : null;
    const lastStop = oriented ? oriented.stops[oriented.stops.length - 1][0] : destUpper;
    return {
      serviceId: `sched-${crs}-${destUpper}-${std}${pat ? `-${pat.id}` : ''}`,
      originCrs: crs,
      destinationCrs: destUpper,
      finalDestinationCrs: lastStop,
      finalDestinationName: stationNameFor(lastStop, destLabel),
      std,
      etd: 'On time',
      effectiveDep: std,
      isCancelled: false,
      platform: null,
      operator: pat ? pat.operator : fallbackOp.operator,
      operatorCode: pat ? pat.operatorCode : fallbackOp.operatorCode,
      routeLabel: pat ? pat.label : null,
      callingPoints: route
        ? route.callingPoints
        : [{ crs: destUpper, name: destLabel, st: arr, et: 'On time', isCancelled: false }],
      previousCallingPoints: route ? route.previousCallingPoints : [],
      estimatedArrival: arr,
      journeyMinutes: journeyMins,
      isTimetableEstimate: true,
      trainKey: scheduledTrainKey(oriented, depMin, journeyMins),
    };
  };

  return targetOrigins.map((crs) => {
    const services = [];
    const isThameslinkOrigin = crs === 'STP' || crs === 'ZFD' || crs === 'BFR' || crs === 'CTK';
    const isElizabethOrigin = ['PAD', 'EAL', 'LST', 'SRA', 'ABW', 'SNF', 'HXX', 'HAY'].includes(crs) && ['RDG', 'HXX', 'SNF', 'ABW'].includes(destUpper);
    const fallbackOp = {
      operator: isElizabethOrigin ? 'Elizabeth line' : isThameslinkOrigin ? 'Thameslink' : 'National Rail',
      operatorCode: isElizabethOrigin ? 'XR' : isThameslinkOrigin ? 'TL' : null,
    };
    const patterns = findPatternsBetween(crs, destUpper);
    const presetMins = preset?.typicalDepartMinutes?.[crs];

    if (presetMins || !patterns.length) {
      // Hand-curated clock-face times (or no known direct pattern): one service per slot.
      const minsList = presetMins || [10, 40];
      const journeyMins = preset?.typicalJourneyMins?.[crs] || patterns[0]?.journeyMins || 35;
      const preferred =
        patterns.find((o) => fallbackOp.operatorCode && o.pattern.operatorCode === fallbackOp.operatorCode) || patterns[0] || null;
      const startHour = Math.floor(startMin / 60);
      for (let h = startHour; h <= startHour + Math.ceil(horizonMinutes / 60) + 1; h++) {
        for (const mm of minsList) {
          const depMin = h * 60 + mm;
          if (depMin < startMin || depMin > endMin) continue;
          services.push(makeService(crs, depMin, journeyMins, preferred, fallbackOp));
        }
      }
    } else {
      // Derive departures from each pattern's clock-face headway.
      for (const oriented of patterns) {
        const { pattern } = oriented;
        const atOrigin = pattern.firstMin + oriented.stops[oriented.originIndex][1];
        const headway = pattern.headway || 30;
        let depMin = startMin + ((((atOrigin - startMin) % headway) + headway) % headway);
        for (; depMin <= endMin; depMin += headway) {
          services.push(makeService(crs, depMin, oriented.journeyMins, oriented, fallbackOp));
        }
      }
      services.sort((a, b) => parseHHMM(a.std) - parseHHMM(b.std));
    }

    return {
      originCrs: crs,
      locationName: getRdmStationInfo(crs)?.name || stationNameFor(crs),
      filterToCrs: destUpper,
      generatedAt,
      services,
    };
  });
}

/**
 * Rank departures across multiple origins (e.g. STP, KGX, MOG -> WGC) by:
 * 1. Quickest Arrival (effective arrival minutes accounting for walk offset & midnight rollover)
 * 2. Cheapest Valid Ticket (evaluating National Rail restriction codes + split-station calls)
 */
export function rankMultiTerminusDepartures({
  origins,
  destination,
  boards = [],
  departTime = null,
  referenceTime = null,
  dayType = 'weekday',
  direction = null,
  fareTiers = null,
  walkMinutesByOrigin = {},
  requiredSplitCrs = null,
} = {}) {
  const destCrs = String(destination || '').toUpperCase();
  const preset = MULTI_TERMINUS_GROUPS[destCrs] || null;
  const sortTiers = (list) => list.slice().sort((a, b) => a.price - b.price);
  const tiers = sortTiers(fareTiers && fareTiers.length ? fareTiers : preset?.defaultFareTiers || []);
  // Per-origin fares (e.g. Clapham Jn -> Watford Jn differs from Euston -> Watford Jn).
  const tiersFor = (origCrs) =>
    !(fareTiers && fareTiers.length) && preset?.fareTiersByOrigin?.[origCrs]
      ? sortTiers(preset.fareTiersByOrigin[origCrs])
      : tiers;
  const fareDirection = direction || preset?.direction || 'fromLondon';

  const activeBoards =
    boards && boards.length
      ? boards
      : buildScheduledBoards(destCrs, { origins: origins || preset?.defaultOrigins || preset?.origins, departTime: departTime || '09:00' });

  const baseClockMin = departTime ? parseHHMM(departTime) : null;
  const splitTarget = requiredSplitCrs ? String(requiredSplitCrs).toUpperCase() : null;

  // Determine service-day anchor clock in minutes so post-midnight departures (00:11)
  // sort AFTER late-evening departures (23:22) instead of at the top of the board.
  let refClockMin = baseClockMin ?? (referenceTime ? parseHHMM(referenceTime) : null);
  if (refClockMin === null) {
    const rawDepMins = [];
    for (const b of activeBoards) {
      for (const s of b.services || []) {
        const m = parseHHMM(s.effectiveDep || s.std);
        if (m !== null) rawDepMins.push(m);
      }
    }
    const genClockMin = parseIsoToLondonMinutes(activeBoards[0]?.generatedAt);
    const lateEvening = rawDepMins.filter((m) => m >= 1080); // 18:00-23:59
    const earlyMorning = rawDepMins.filter((m) => m < 360); // 00:00-05:59
    if (lateEvening.length > 0 && earlyMorning.length > 0) {
      refClockMin = genClockMin !== null && genClockMin >= 1080 ? genClockMin : Math.min(...lateEvening);
    } else if (genClockMin !== null) {
      refClockMin = genClockMin;
    }
  }

  const candidates = [];
  for (const board of activeBoards) {
    const origCrs = String(board.originCrs || '').toUpperCase();
    const walkMins = Number(walkMinutesByOrigin[origCrs] ?? preset?.defaultWalkMins?.[origCrs] ?? 0);
    const stationMeta = getRdmStationInfo(origCrs);

    for (const svc of board.services || []) {
      const depHHMM = svc.effectiveDep || svc.std;
      let depMin = parseHHMM(depHHMM);
      if (depMin === null) continue;

      if (refClockMin !== null && depMin < refClockMin - 120) {
        depMin += 1440;
      }

      // Must be reachable given departTime + walk offset
      if (baseClockMin !== null && depMin < baseClockMin + walkMins) {
        continue;
      }

      const fallbackDur = preset?.typicalJourneyMins?.[origCrs] || 35;
      const journeyMins = typeof svc.journeyMinutes === 'number' ? svc.journeyMinutes : fallbackDur;
      let arrMin = svc.estimatedArrival ? parseHHMM(svc.estimatedArrival) : depMin + journeyMins;
      if (arrMin !== null) {
        while (arrMin < depMin) arrMin += 1440; // midnight rollover
      } else {
        arrMin = depMin + journeyMins;
      }
      const arrHHMM = svc.estimatedArrival || formatHHMM(arrMin);

      const callingCrs = (svc.callingPoints || []).map((c) => String(c.crs || '').toUpperCase());
      const callsAtSplit = splitTarget ? callingCrs.includes(splitTarget) : true;

      // Evaluate every fare tier against this specific departure
      const tierEvaluations = tiersFor(origCrs).map((tier) => {
        const check = checkTier(tier, svc.std || depHHMM, { dayType, operatorCode: svc.operatorCode });
        return { ...tier, ...check };
      });

      const cheapestValidTier = tierEvaluations.find((t) => t.valid) || null;
      const totalDoorToDoorMins = baseClockMin !== null ? arrMin - baseClockMin : journeyMins + walkMins;

      candidates.push({
        serviceId: svc.serviceId,
        originCrs: origCrs,
        originName: stationMeta?.name || board.locationName || origCrs,
        destinationCrs: destCrs,
        std: svc.std,
        etd: svc.etd,
        effectiveDep: depHHMM,
        estimatedArrival: arrHHMM,
        departureMinutes: depMin,
        arrivalMinutes: arrMin,
        journeyMinutes: journeyMins,
        walkMinutes: walkMins,
        totalDoorToDoorMins,
        isCancelled: Boolean(svc.isCancelled),
        cancelReason: svc.cancelReason || null,
        platform: svc.platform || null,
        operator: svc.operator || 'National Rail',
        operatorCode: svc.operatorCode || null,
        callsAtSplit,
        callingPoints: Array.isArray(svc.callingPoints) ? svc.callingPoints : [],
        previousCallingPoints: Array.isArray(svc.previousCallingPoints) ? svc.previousCallingPoints : [],
        finalDestinationCrs: svc.finalDestinationCrs || null,
        finalDestinationName: svc.finalDestinationName || svc.destinationName || null,
        originOfService: svc.originOfService || null,
        routeLabel: svc.routeLabel || null,
        atd: svc.atd || null,
        trainKey: svc.trainKey || svc.serviceId,
        isTimetableEstimate: Boolean(svc.isTimetableEstimate),
        stepFree: stationMeta?.stepFree || 'unknown',
        cheapestValidTier,
        tierEvaluations,
      });
    }
  }

  const runnable = candidates.filter((c) => !c.isCancelled && c.callsAtSplit);
  const byArrival = [...runnable].sort(
    (a, b) =>
      a.arrivalMinutes - b.arrivalMinutes ||
      a.departureMinutes - b.departureMinutes ||
      (a.cheapestValidTier?.price ?? Infinity) - (b.cheapestValidTier?.price ?? Infinity)
  );
  const byCheapest = [...runnable]
    .filter((c) => c.cheapestValidTier)
    .sort(
      (a, b) =>
        a.cheapestValidTier.price - b.cheapestValidTier.price ||
        a.arrivalMinutes - b.arrivalMinutes ||
        a.departureMinutes - b.departureMinutes
    );

  const quickest = byArrival[0] || null;
  const cheapestValid = byCheapest[0] || null;

  let tradeoff = null;
  if (quickest && cheapestValid && quickest.cheapestValidTier && cheapestValid.cheapestValidTier) {
    const saveGbp = Math.round((quickest.cheapestValidTier.price - cheapestValid.cheapestValidTier.price) * 100) / 100;
    const extraMins = cheapestValid.arrivalMinutes - quickest.arrivalMinutes;
    if (saveGbp > 0) {
      const originCrs = cheapestValid.originCrs;
      const originName = getRdmStationInfo(originCrs)?.name || stationNameFor(originCrs);
      const originLabel = originName && originName !== originCrs ? `${originName} (${originCrs})` : originCrs;
      tradeoff = {
        saveGbp,
        extraMins,
        summary: `Take ${cheapestValid.std} from ${originLabel} (${cheapestValid.cheapestValidTier.label}): arrives +${extraMins} min later, saves £${saveGbp.toFixed(2)}.`,
      };
    }
  }

  return {
    destination: destCrs,
    origins: [...new Set(activeBoards.map((b) => b.originCrs))],
    departTime,
    dayType,
    direction: fareDirection,
    generatedAt: activeBoards[0]?.generatedAt || new Date().toISOString(),
    quickest,
    cheapestValid,
    tradeoff,
    candidates: [...byArrival, ...candidates.filter((c) => c.isCancelled || !c.callsAtSplit)],
    licence: PLANNER_LICENCE,
  };
}

export async function fetchLiveMultiTerminus({ origins, destination, rows = 8, fetchImpl = fetch } = {}) {
  const qs = new URLSearchParams({
    origins: origins.map((c) => c.toUpperCase()).join(','),
    to: String(destination).toUpperCase(),
    rows: String(rows),
  });
  try {
    const res = await fetchImpl(`/api/departures?${qs.toString()}`);
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, mode: data.mode || 'error', error: data.error || `HTTP ${res.status}`, boards: [], licence: PLANNER_LICENCE };
    }
    return { ok: true, mode: 'live', boards: data.boards || [], generatedAt: data.generatedAt, licence: data.licence || PLANNER_LICENCE };
  } catch (err) {
    return { ok: false, mode: 'offline', error: err?.message || 'Offline', boards: [], licence: PLANNER_LICENCE };
  }
}


/**
 * Group ranked candidates that are the same physical train boarded at different
 * stations (e.g. the 00:31 from Moorgate is the 00:45 from Finsbury Park).
 * Keeps the candidates' order; each group's boardings are sorted by departure.
 */
export function groupSameTrain(candidates = []) {
  const groups = new Map();
  for (const c of candidates) {
    const key = c.trainKey || c.serviceId;
    if (!groups.has(key)) groups.set(key, { trainKey: key, primary: c, boardings: [] });
    groups.get(key).boardings.push(c);
  }
  for (const g of groups.values()) {
    g.boardings.sort((a, b) => a.departureMinutes - b.departureMinutes);
  }
  return [...groups.values()];
}

/**
 * Station-board style timetable estimate: every train leaving each origin in the
 * horizon, on every line and in both directions.
 */
export function buildScheduledStationBoards(origins, { departTime = '09:00', horizonMinutes = 120 } = {}) {
  const startMin = parseHHMM(departTime) ?? 540;
  const endMin = startMin + horizonMinutes;
  const generatedAt = new Date().toISOString();
  return (origins || []).map((raw) => {
    const crs = String(raw).toUpperCase();
    const services = [];
    for (const oriented of orientedPatternsFrom(crs)) {
      const { pattern } = oriented;
      const atOrigin = pattern.firstMin + oriented.stops[oriented.originIndex][1];
      const headway = pattern.headway || 30;
      const lastCrs = oriented.stops[oriented.destIndex][0];
      for (let depMin = startMin + ((((atOrigin - startMin) % headway) + headway) % headway); depMin <= endMin; depMin += headway) {
        const std = formatHHMM(depMin);
        const route = callingPointsFromPattern(oriented, depMin, null);
        services.push({
          serviceId: `sched-${crs}-${pattern.id}-${oriented.reversed ? 'r' : 'f'}-${std}`,
          originCrs: crs,
          destinationCrs: lastCrs,
          finalDestinationCrs: lastCrs,
          finalDestinationName: stationNameFor(lastCrs),
          std,
          etd: 'On time',
          effectiveDep: std,
          isCancelled: false,
          platform: null,
          operator: pattern.operator,
          operatorCode: pattern.operatorCode,
          routeLabel: pattern.label,
          callingPoints: route.callingPoints,
          previousCallingPoints: route.previousCallingPoints,
          isTimetableEstimate: true,
          trainKey: scheduledTrainKey(oriented, depMin, null),
        });
      }
    }
    services.sort((a, b) => parseHHMM(a.std) - parseHHMM(b.std));
    return {
      originCrs: crs,
      locationName: getRdmStationInfo(crs)?.name || stationNameFor(crs),
      filterToCrs: null,
      generatedAt,
      services,
    };
  });
}

/**
 * "Next fastest train" board across one or more boarding stations: for every
 * station the trains call at, the train that gets you there first (earliest
 * arrival, then latest departure), and which station to board it at.
 *
 * @returns {{ rows: Array<{ destCrs, destName, departure, arrival, journeyMinutes,
 *   originCrs, originName, platform, operator, operatorCode, service, otherTrains }>,
 *   origins: string[], generatedAt: string }}
 */
export function buildNextFastestBoard({ boards = [], departTime = null, referenceTime = null } = {}) {
  const origins = boards.map((b) => String(b.originCrs || '').toUpperCase());
  const originSet = new Set(origins);
  let ref = parseHHMM(departTime) ?? parseHHMM(referenceTime);
  if (ref === null) ref = parseIsoToLondonMinutes(boards[0]?.generatedAt);
  const best = new Map();
  const counts = new Map();

  for (const board of boards) {
    const originCrs = String(board.originCrs || '').toUpperCase();
    const originName = getRdmStationInfo(originCrs)?.name || board.locationName || stationNameFor(originCrs);
    for (const svc of board.services || []) {
      if (svc.isCancelled) continue;
      const route = buildServiceRoute({ ...svc, originCrs, originName });
      const oIdx = route.findIndex((s) => s.role === 'origin');
      const dep = route[oIdx]?.timeMin;
      if (dep === null || dep === undefined) continue;
      // Re-anchor the route so departure is on/after the reference time (midnight rollover).
      let shift = 0;
      if (ref !== null) {
        while (dep + shift < ref - 120) shift += 1440;
        if (departTime && dep + shift < ref) continue; // already gone at the chosen time
      }
      const seen = new Set();
      for (let i = oIdx + 1; i < route.length; i++) {
        const stop = route[i];
        const crs = String(stop.crs || '').toUpperCase();
        if (!crs || stop.isCancelled || stop.timeMin === null || originSet.has(crs) || seen.has(crs)) continue;
        seen.add(crs);
        const arr = stop.timeMin + shift;
        const depAbs = dep + shift;
        const key = `${crs}`;
        const trainKey = svc.trainKey || svc.serviceId;
        if (!counts.has(key)) counts.set(key, new Set());
        counts.get(key).add(trainKey);
        const cur = best.get(key);
        if (!cur || arr < cur.arrMin || (arr === cur.arrMin && depAbs > cur.depMin)) {
          best.set(key, {
            destCrs: crs,
            destName: stop.name || stationNameFor(crs),
            departure: formatHHMM(depAbs),
            arrival: formatHHMM(arr),
            depMin: depAbs,
            arrMin: arr,
            journeyMinutes: arr - depAbs,
            originCrs,
            originName,
            platform: svc.platform || null,
            operator: svc.operator || 'National Rail',
            operatorCode: svc.operatorCode || null,
            etd: svc.etd || 'On time',
            trainKey,
            service: { ...svc, originCrs, originName, destinationCrs: crs },
          });
        }
      }
    }
  }

  const rows = [...best.values()]
    .map((r) => ({ ...r, otherTrains: Math.max(0, (counts.get(r.destCrs)?.size || 1) - 1) }))
    .sort((a, b) => a.destName.localeCompare(b.destName, 'en-GB'));
  return { rows, origins, generatedAt: boards[0]?.generatedAt || new Date().toISOString() };
}

/** Live unfiltered departure boards for the "next fastest" board. */
export async function fetchLiveStationBoards({ origins, rows = 20, fetchImpl = fetch } = {}) {
  return fetchLiveMultiTerminus({ origins, destination: '', rows, fetchImpl });
}
