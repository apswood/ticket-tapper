#!/usr/bin/env node
/**
 * Compile official TfL Out-of-Station Interchange (OSI) CSV into a compact,
 * zero-dependency browser ESM module (public/js/osi-data.js).
 */
import fs from 'node:fs';
import path from 'node:path';
import { LONDON_NODES } from '../public/js/london-graph.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const CSV_REL = 'data/tfl-osi-2026-03-01.csv';
const CSV_PATH = path.join(ROOT, CSV_REL);
const OUT_PATH = path.join(ROOT, 'public', 'js', 'osi-data.js');

function normalizeType(raw) {
  const s = String(raw || '').trim();
  if (/^payg only$/i.test(s)) return 'PAYG only';
  if (/^magnetic & payg$/i.test(s)) return 'Magnetic & PAYG';
  if (/^magnetic & contactless$/i.test(s)) return 'Magnetic & Contactless';
  if (/^contactless only$/i.test(s)) return 'Contactless Only';
  return s;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseAsOfDate(lines) {
  const metaLine = String(lines[0] || '');
  const dmy = metaLine.match(/Data up to\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      throw new Error(`Invalid OSI asOf date parsed from header: ${iso}`);
    }
    return iso;
  }
  const fileIso = path.basename(CSV_PATH).match(/(\d{4}-\d{2}-\d{2})/);
  if (fileIso) return fileIso[1];
  throw new Error('Could not determine validated ISO asOf date from OSI CSV header or filename.');
}

function parseOsiCsv(csvText) {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const asOf = parseAsOfDate(lines);
  const headerIdx = lines.findIndex((l) => l.startsWith('Station_A,Station_A_Name'));
  if (headerIdx < 0) {
    throw new Error('Could not locate Station_A CSV header in OSI data file.');
  }

  const tuples = [];
  const stationNames = new Set();
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 8) continue;
    const nlcA = Number(cols[0]);
    const nameA = String(cols[1] || '').trim();
    const nlcB = Number(cols[2]);
    const nameB = String(cols[3] || '').trim();
    const minsAB = Number(cols[4]);
    const minsBA = Number(cols[5]);
    const magMins = Number(cols[6] || 0);
    const type = normalizeType(cols[7]);
    const notes = String(cols[8] || '').trim();
    if (!Number.isFinite(nlcA) || !nameA) {
      throw new Error(`Invalid OSI row ${i + 1}: missing NLC or Station_A_Name`);
    }
    if (!Number.isFinite(nlcB) || !Number.isFinite(minsAB) || !Number.isFinite(minsBA) || !Number.isFinite(magMins)) {
      throw new Error(`Invalid numeric field on OSI row ${i + 1} (${nameA})`);
    }
    if (minsAB < 0 || minsBA < 0 || magMins < 0) {
      throw new Error(`Negative interchange window on OSI row ${i + 1} (${nameA})`);
    }
    if (nlcB !== 0 && !nameB) {
      throw new Error(`Missing Station_B_Name on non-same-NLC OSI row ${i + 1} (${nameA})`);
    }
    stationNames.add(nameA);
    if (nlcB !== 0) stationNames.add(nameB);
    tuples.push([nlcA, nameA, nlcB, nameB, minsAB, minsBA, magMins, type, notes]);
  }
  return { asOf, tuples, stationNames };
}

// Keys MUST exist in public/js/london-graph.js LONDON_NODES.
// Every station alias MUST exist verbatim in data/tfl-osi-2026-03-01.csv.
const NODE_TO_OSI_NAMES = {
  ALD: ['Aldgate'],
  ALE: ['Aldgate East'],
  BAK: ['Battersea Park'],
  BAL: ['Balham LU', 'Balham NR'],
  BDS: ['Bond Street'],
  BFR: ['Blackfriars LU', 'Blackfriars NR'],
  BKS: ['Baker Street'],
  BMS: ['Bromley South'],
  BNK: ['Bank'],
  BPS: ['Battersea Pwr S'],
  BRX: ['Brixton LU', 'Brixton NR'],
  BWC: ['Bow Church DLR'],
  BWR: ['Bow Road'],
  CHX: ['Charing X LU', 'Charing X NR'],
  CLP: ['Clapham High St'],
  CMR: ['Camden Road'],
  CNW: ['Canary Wharf DLR', 'Canary Wharf EL', 'Canary Wharf LU'],
  CPN: ['Clapham North'],
  CST: ['Cannon St LU', 'Cannon St NR'],
  CTN: ['Camden Town'],
  CUS: ['Custom House DLR', 'Custom House EL'],
  DLJ: ['Dalston Junction'],
  DLK: ['Dalston Kingsld'],
  EMB: ['Embankment'],
  EPH: ['Elephant & C LU', 'Elephant & C NR'],
  EPU: ['East Putney'],
  EUS: ['Euston NR', 'Euston LU', 'Euston Square'],
  FOG: ['Forest Gate'],
  FPK: ['Finsbury Pk NR', 'Finsbury Pk LU'],
  FST: ['Fenchurch St NR'],
  HAC: ['Hackney Downs'],
  HHY: ['Highbury'],
  HKC: ['Hackney Central'],
  HMC: ['Hammersmith C&H'],
  HMD: ['Hammersmith D&P'],
  KGX: ['Kings Cross NR', 'Kings Cross LU', 'St Pancras Intl'],
  KTN: ['Kentish Town'],
  KTW: ['Kentish Tn West'],
  LBG: ['London Bridge NR', 'London Bridge LU'],
  LEW: ['Lewisham DLR', 'Lewisham NR'],
  LHS: ['Limehouse DLR', 'Limehouse NR'],
  LST: ['Liverpool St NR', 'Liverpool St LU'],
  MNP: ['Manor Park'],
  MOG: ['Moorgate'],
  MON: ['Monument'],
  MYB: ['Marylebone NR', 'Marylebone LU'],
  NWX: ['New Cross'],
  NXG: ['New Cross Gate'],
  OXC: ['Oxford Circus', 'Oxford Circ'],
  PAD: ['Paddington NR', 'Paddington EL', 'Paddington LU', 'Paddington'],
  POP: ['Poplar DLR'],
  PUT: ['Putney'],
  RMD: ['Richmond'],
  SDE: ['Shadwell DLR', 'Shadwell LO'],
  SPB: ['Shepherds Bsh LO', 'Shepherds Bsh LU'],
  STO: ['South Tottenham'],
  STP: ['St Pancras Intl'],
  SVS: ['Seven Sisters'],
  SWK: ['Southwark'],
  TCR: ['Tottenham Ct Rd'],
  THL: ['Tower Hill'],
  TOM: ['Tottenham H NR', 'Tottenham H LU'],
  TWG: ['Tower Gatewy DLR'],
  VIC: ['Victoria NR', 'Victoria D LU', 'Victoria V LU'],
  VXH: ['Vauxhall NR', 'Vauxhall LU'],
  WAE: ['Waterloo E NR'],
  WAT: ['Waterloo NR', 'Waterloo LU'],
  WGR: ['Woodgrange Park'],
  WHC: ['Walthmstow C LU', 'Walthamstow C LO'],
  WHP: ['W Hampstead LO', 'W Hampstead LU', 'W Hampstead Tlnk'],
  WMW: ['Walthamstow Q Rd', 'Walthamstw Qns Rd'],
  WNP: ['Wanstead Park'],
  WRU: ['West Ruislip'],
  WWA: ['Woolwch Arsn DLR', 'Woolwch Arsn NR'],
  WWC: ['Woolwich'],
  ZFD: ['Farringdon'],
};

// Outer National Rail CRS codes present in the TfL OSI dataset but outside Zones 1-6 LONDON_NODES.
const OUTER_CRS_TO_OSI_NAMES = {
  SOC: ['Southend Central'],
  SOV: ['Southend Victoria'],
  SVG: ['Stevenage'],
  WGC: ['Welwyn Garden City'],
};

function sortObjectKeys(obj) {
  const sorted = {};
  for (const key of Object.keys(obj).sort()) {
    sorted[key] = obj[key];
  }
  return sorted;
}

function validateMappings(nodeMap, outerMap, validCsvNames) {
  const errors = [];
  for (const [nodeId, aliases] of Object.entries(nodeMap)) {
    if (!Object.hasOwn(LONDON_NODES, nodeId)) {
      errors.push(`NODE_TO_OSI_NAMES key "${nodeId}" does not exist in LONDON_NODES`);
    }
    if (!Array.isArray(aliases) || aliases.length === 0) {
      errors.push(`NODE_TO_OSI_NAMES["${nodeId}"] must be a non-empty array`);
      continue;
    }
    for (const alias of aliases) {
      if (!validCsvNames.has(alias)) {
        errors.push(`NODE_TO_OSI_NAMES["${nodeId}"] alias "${alias}" not found in ${CSV_REL}`);
      }
    }
  }
  for (const [crs, aliases] of Object.entries(outerMap)) {
    if (Object.hasOwn(LONDON_NODES, crs)) {
      errors.push(`OUTER_CRS_TO_OSI_NAMES key "${crs}" duplicates a LONDON_NODES ID`);
    }
    for (const alias of aliases) {
      if (!validCsvNames.has(alias)) {
        errors.push(`OUTER_CRS_TO_OSI_NAMES["${crs}"] alias "${alias}" not found in ${CSV_REL}`);
      }
    }
  }
  if (errors.length > 0) {
    throw new Error(`OSI mapping validation failed:\n - ${errors.join('\n - ')}`);
  }
}

function buildModule() {
  const csvText = fs.readFileSync(CSV_PATH, 'utf8');
  const { asOf, tuples: rules, stationNames } = parseOsiCsv(csvText);
  const sortedNodeMap = sortObjectKeys(NODE_TO_OSI_NAMES);
  const sortedOuterMap = sortObjectKeys(OUTER_CRS_TO_OSI_NAMES);
  validateMappings(sortedNodeMap, sortedOuterMap, stationNames);

  const meta = {
    asOf,
    count: rules.length,
    source: CSV_REL,
    licence: 'TfL Open Data (powered by TfL Open Data; Open Government Licence v2.0)',
    note: 'Official TfL Out-of-Station Interchange (OSI) rules; time-limited windows apply and ad hoc OSIs may be activated during service disruption.',
  };

  const out = `// AUTO-GENERATED by scripts/build-osi-data.mjs from ${CSV_REL} — DO NOT EDIT BY HAND.

export const OSI_META = Object.freeze(${JSON.stringify(meta, null, 2)});

function freezeAliasMap(obj) {
  const out = {};
  for (const [key, list] of Object.entries(obj)) {
    out[key] = Object.freeze([...list]);
  }
  return Object.freeze(out);
}

export const NODE_TO_OSI_NAMES = freezeAliasMap(${JSON.stringify(sortedNodeMap, null, 2)});

export const OUTER_CRS_TO_OSI_NAMES = freezeAliasMap(${JSON.stringify(sortedOuterMap, null, 2)});

// [nlcA, nameA, nlcB, nameB, minsAB, minsBA, magMins, type, notes]
export const OSI_RULES = Object.freeze(${JSON.stringify(rules)}.map((row) => Object.freeze(row)));

const ALIAS_LOOKUP = new Map([
  ...Object.entries(NODE_TO_OSI_NAMES),
  ...Object.entries(OUTER_CRS_TO_OSI_NAMES),
]);

export function expandOsiRule(tuple) {
  const [nlcA, nameA, nlcB, nameB, minsAB, minsBA, magMins, type, notes] = tuple;
  return {
    nlcA,
    nameA,
    nlcB,
    nameB,
    minsAB,
    minsBA,
    magMins,
    type,
    notes,
    isSameNlc: nlcB === 0,
    paperAllowed: /magnetic/i.test(type),
    contactlessOnly: /^contactless only$/i.test(type),
  };
}

/**
 * Precedence comparison for choosing the best matching OSI rule:
 * 1. paperAllowed rules always beat non-paper rules (regardless of window length).
 * 2. PAYG (Oyster + Contactless) rules beat Contactless-Only rules.
 * 3. Longer interchange window wins, breaking ties by longer magMins.
 */
export function isBetterOsi(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;
  if (Boolean(candidate.paperAllowed) !== Boolean(current.paperAllowed)) {
    return Boolean(candidate.paperAllowed);
  }
  if (Boolean(candidate.contactlessOnly) !== Boolean(current.contactlessOnly)) {
    return !candidate.contactlessOnly;
  }
  const candMins = Number(candidate.mins ?? candidate.minsAB ?? 0);
  const currMins = Number(current.mins ?? current.minsAB ?? 0);
  if (candMins !== currMins) return candMins > currMins;
  return Number(candidate.magMins || 0) > Number(current.magMins || 0);
}

/**
 * Effective interchange window in minutes for an expanded OSI rule.
 * Uses magMins for magnetic/paper tickets when the rule specifies a separate value.
 */
export function getOsiWindowMins(osi, { paper = false } = {}) {
  if (!osi) return null;
  if (paper && Number(osi.magMins) > 0) return Number(osi.magMins);
  const mins = osi.mins ?? osi.minsAB;
  return Number.isFinite(Number(mins)) ? Number(mins) : null;
}

function normName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/['.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function candidateKeysFor(station) {
  if (station == null) return [];
  const raw = String(station).trim();
  if (!raw) return [];
  const upper = raw.toUpperCase();
  const mapped = ALIAS_LOOKUP.get(upper);
  const list = mapped ? [...mapped, raw] : [raw];
  return [...new Set(list.map(normName).filter(Boolean))];
}

function matchesStationName(ruleName, keys) {
  const rn = normName(ruleName);
  return keys.includes(rn);
}

function passesOsiFilters(exp, { requirePaper = false, excludeContactlessOnly = false } = {}) {
  if (requirePaper && !exp.paperAllowed) return false;
  if (excludeContactlessOnly && exp.contactlessOnly) return false;
  return true;
}

/**
 * Find official TfL OSI rule linking stationA and stationB in either direction.
 * Returns { ...expandedRule, mins, reverseMins, maxMins, direction } or null.
 * Optional filters: { requirePaper?: boolean, excludeContactlessOnly?: boolean }.
 */
export function findOsiBetween(stationA, stationB, opts = {}) {
  const keysA = candidateKeysFor(stationA);
  const keysB = candidateKeysFor(stationB);
  if (!keysA.length || !keysB.length) return null;

  let best = null;
  for (const tuple of OSI_RULES) {
    if (tuple[2] === 0) continue; // Same-NLC handled by findSameNlcOsis
    const aMatchesA = matchesStationName(tuple[1], keysA);
    const bMatchesB = matchesStationName(tuple[3], keysB);
    if (aMatchesA && bMatchesB) {
      const exp = expandOsiRule(tuple);
      if (!passesOsiFilters(exp, opts)) continue;
      const match = {
        ...exp,
        mins: exp.minsAB,
        reverseMins: exp.minsBA,
        maxMins: Math.max(exp.minsAB, exp.minsBA),
        direction: 'AB',
      };
      if (isBetterOsi(match, best)) best = match;
      continue;
    }
    const aMatchesB = matchesStationName(tuple[1], keysB);
    const bMatchesA = matchesStationName(tuple[3], keysA);
    if (aMatchesB && bMatchesA) {
      const exp = expandOsiRule(tuple);
      if (!passesOsiFilters(exp, opts)) continue;
      const match = {
        ...exp,
        mins: exp.minsBA,
        reverseMins: exp.minsAB,
        maxMins: Math.max(exp.minsAB, exp.minsBA),
        direction: 'BA',
      };
      if (isBetterOsi(match, best)) best = match;
    }
  }
  return best;
}

/**
 * Return Same-NLC (cross-gateline within one station complex) OSIs for a station key.
 */
export function findSameNlcOsis(stationKey, opts = {}) {
  const keys = candidateKeysFor(stationKey);
  if (!keys.length) return [];
  const matches = [];
  for (const tuple of OSI_RULES) {
    if (tuple[2] === 0 && matchesStationName(tuple[1], keys)) {
      const exp = expandOsiRule(tuple);
      if (passesOsiFilters(exp, opts)) matches.push(exp);
    }
  }
  return matches;
}

/**
 * Return all OSI rules (cross-station and same-NLC) touching a station key.
 */
export function getOsisForStation(stationKey, opts = {}) {
  const keys = candidateKeysFor(stationKey);
  if (!keys.length) return [];
  const matches = [];
  for (const tuple of OSI_RULES) {
    if (matchesStationName(tuple[1], keys) || (tuple[2] !== 0 && matchesStationName(tuple[3], keys))) {
      const exp = expandOsiRule(tuple);
      if (passesOsiFilters(exp, opts)) matches.push(exp);
    }
  }
  return matches;
}
`;

  fs.writeFileSync(OUT_PATH, out, 'utf8');
  console.log(
    `Wrote ${path.relative(ROOT, OUT_PATH)} (${rules.length} OSI rules, ${Object.keys(sortedNodeMap).length} graph nodes, ${Object.keys(sortedOuterMap).length} outer CRS, ${Buffer.byteLength(out, 'utf8')} bytes).`
  );
}

buildModule();
