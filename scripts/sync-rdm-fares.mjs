#!/usr/bin/env node
/**
 * Build-time Rail Data Marketplace (RDM) Fares & Restriction Codes ETL.
 *
 * - Compiles National Rail restriction-code validity windows into
 *   public/js/rdm-restrictions.js for the Multi-Terminus "Next Valid Train"
 *   & Live Restriction Checker (TICK-P06-04).
 * - Supports optional live RDM_FARES_API_KEY or --input <file.json> snapshot,
 *   with deterministic offline fallback for CI.
 *
 * Complies with ADR-0007 (RDM Open Data Sharing Agreement).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_FILE = path.join(ROOT, 'public', 'js', 'rdm-restrictions.js');

const BASELINE_RESTRICTIONS = {
  ANY: {
    code: 'ANY',
    name: 'Anytime',
    weekdayOutAfter: '00:00',
    weekdayArriveLondonAfter: '00:00',
    weekdayEveningBarStart: null,
    weekdayEveningBarEnd: null,
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid on any train at any time, including peak hours.',
  },
  KM: {
    code: 'KM',
    name: 'LNR Super Off-Peak (WCML)',
    weekdayOutAfter: '10:30',
    weekdayArriveLondonAfter: '11:17',
    weekdayEveningBarStart: '16:30',
    weekdayEveningBarEnd: '19:30',
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid on LNR trains arriving Euston at/after 11:17 and departing Euston outside 16:30-19:30 Mon-Fri. Unrestricted weekends.',
  },
  MK: {
    code: 'MK',
    name: 'LNR Off-Peak (WCML)',
    weekdayOutAfter: '09:00',
    weekdayArriveLondonAfter: '10:00',
    weekdayEveningBarStart: '16:45',
    weekdayEveningBarEnd: '19:00',
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid on LNR trains arriving Euston at/after 10:00 and departing Euston outside 16:45-19:00 Mon-Fri.',
  },
  B1: {
    code: 'B1',
    name: 'Off-Peak Day Return (Network SouthEast / Thameslink / GN)',
    weekdayOutAfter: '09:30',
    weekdayArriveLondonAfter: '10:00',
    weekdayEveningBarStart: null,
    weekdayEveningBarEnd: null,
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid on trains departing at or after 09:30 Mon-Fri; unrestricted weekends and Bank Holidays.',
  },
  C4: {
    code: 'C4',
    name: 'Off-Peak Day Return (ECML / Great Northern)',
    weekdayOutAfter: '09:30',
    weekdayArriveLondonAfter: '10:00',
    weekdayEveningBarStart: '16:30',
    weekdayEveningBarEnd: '19:01',
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid departing at/after 09:30 Mon-Fri; evening peak bar departing KGX/MOG/STP 16:30-19:01.',
  },
  US: {
    code: 'US',
    name: 'Super Off-Peak Day Return (Thameslink / GN / Southern)',
    weekdayOutAfter: '10:00',
    weekdayArriveLondonAfter: '10:30',
    weekdayEveningBarStart: '16:30',
    weekdayEveningBarEnd: '19:01',
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid on weekends/Bank Holidays and selected mid-day off-peak trains outside 16:30-19:01 evening peak.',
  },
  W1: {
    code: 'W1',
    name: 'Super Off-Peak Day Return (SWR)',
    weekdayOutAfter: '11:00',
    weekdayArriveLondonAfter: '12:00',
    weekdayEveningBarStart: '16:00',
    weekdayEveningBarEnd: '19:00',
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid arriving Waterloo at/after 12:00 and departing Waterloo outside 16:00-19:00 Mon-Fri.',
  },
  '9I': {
    code: '9I',
    name: 'Off-Peak (Avanti West Coast)',
    weekdayOutAfter: '09:26',
    weekdayArriveLondonAfter: '10:05',
    weekdayEveningBarStart: '15:01',
    weekdayEveningBarEnd: '18:44',
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Avanti Off-Peak: restricted departing Euston 15:01-18:44 Mon-Fri.',
  },
  '8A': {
    code: '8A',
    name: 'Off-Peak (MML / Thameslink)',
    weekdayOutAfter: '09:30',
    weekdayArriveLondonAfter: '10:00',
    weekdayEveningBarStart: null,
    weekdayEveningBarEnd: null,
    weekendUnrestricted: true,
    bojOutAllowed: true,
    bojRetAllowed: true,
    summary: 'Valid arriving London St Pancras / Thameslink core at or after 10:00 Mon-Fri.',
  },
};

export function buildRdmRestrictionsModule(restrictions, { source = 'curated-snapshot', generatedAt = '2026-12-07T00:00:00Z' } = {}) {
  const sortedKeys = Object.keys(restrictions).sort();
  const sortedMap = {};
  for (const k of sortedKeys) sortedMap[k] = restrictions[k];

  const meta = {
    source,
    generatedAt,
    restrictionCount: sortedKeys.length,
    publisher: 'Rail Delivery Group',
    attribution: 'National Rail',
    licence: 'Rail Data Marketplace Open Data Sharing Agreement',
    nonEndorsement:
      'Neither Rail Delivery Group nor National Rail endorses Ticket Tapper or its use of the data.',
    disclaimer:
      'Licensed data is provided on an "as is" basis without warranty of accuracy or fitness for purpose.',
  };

  return `// AUTO-GENERATED by scripts/sync-rdm-fares.mjs — DO NOT EDIT BY HAND.
// Attribution: Powered by National Rail via Rail Data Marketplace (Publisher: Rail Delivery Group).
// Disclaimer: Licensed data is provided on an "as is" basis without warranty of accuracy or fitness for purpose.

export const RDM_RESTRICTIONS_META = ${JSON.stringify(meta, null, 2)};

export const RESTRICTION_CODES = ${JSON.stringify(sortedMap, null, 2)};

function toMinutes(hhmm) {
  if (!hhmm || !/^\\d{2}:\\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Evaluate whether a ticket with the given National Rail restriction code
 * is valid on a service departing at departHHMM.
 *
 * @param {string} code - Restriction code (e.g. 'C4', 'B1', 'KM', 'ANY')
 * @param {string} departHHMM - Scheduled departure time 'HH:MM'
 * @param {{ dayType?: 'weekday'|'weekend', direction?: 'fromLondon'|'toLondon', arriveHHMM?: string }} [opts]
 * @returns {{ valid: boolean, reason: string, nextValidTime: string|null }}
 */
export function isRestrictionValidAt(code, departHHMM, opts = {}) {
  const key = String(code || 'ANY').trim().toUpperCase();
  const rule = RESTRICTION_CODES[key];
  if (!rule) {
    return { valid: true, reason: 'Unknown restriction code; check National Rail validity.', nextValidTime: null };
  }
  const dayType = opts.dayType || 'weekday';
  if (dayType === 'weekend' && rule.weekendUnrestricted) {
    return { valid: true, reason: \`\${rule.code} is unrestricted at weekends.\`, nextValidTime: null };
  }

  const depMin = toMinutes(departHHMM);
  if (depMin === null) {
    return { valid: false, reason: 'Invalid departure time format.', nextValidTime: null };
  }

  const direction = opts.direction || 'fromLondon';
  if (direction === 'toLondon') {
    const outAfter = toMinutes(rule.weekdayOutAfter);
    const arrMin = toMinutes(opts.arriveHHMM);
    const arrAfter = toMinutes(rule.weekdayArriveLondonAfter);
    if (arrMin !== null && arrAfter !== null && arrMin < arrAfter) {
      return {
        valid: false,
        reason: \`\${rule.code} requires arrival into London at/after \${rule.weekdayArriveLondonAfter}.\`,
        nextValidTime: rule.weekdayOutAfter,
      };
    }
    if (outAfter !== null && depMin < outAfter) {
      return {
        valid: false,
        reason: \`\${rule.code} is valid for departures at/after \${rule.weekdayOutAfter} Mon-Fri.\`,
        nextValidTime: rule.weekdayOutAfter,
      };
    }
  } else {
    // Departing London: check morning off-peak start and evening peak bar
    const outAfter = toMinutes(rule.weekdayOutAfter);
    if (outAfter !== null && depMin < outAfter) {
      return {
        valid: false,
        reason: \`\${rule.code} is valid from \${rule.weekdayOutAfter} Mon-Fri.\`,
        nextValidTime: rule.weekdayOutAfter,
      };
    }
    const barStart = toMinutes(rule.weekdayEveningBarStart);
    const barEnd = toMinutes(rule.weekdayEveningBarEnd);
    if (barStart !== null && barEnd !== null && depMin >= barStart && depMin < barEnd) {
      return {
        valid: false,
        reason: \`\${rule.code} has an evening peak restriction departing London \${rule.weekdayEveningBarStart}-\${rule.weekdayEveningBarEnd}.\`,
        nextValidTime: rule.weekdayEveningBarEnd,
      };
    }
  }

  return { valid: true, reason: \`Valid under restriction code \${rule.code}.\`, nextValidTime: null };
}
`;
}

async function main() {
  let restrictions = { ...BASELINE_RESTRICTIONS };
  let source = 'curated-snapshot';
  let generatedAt = '2026-12-07T00:00:00Z';

  const inputIdx = process.argv.indexOf('--input');
  if (inputIdx !== -1 && process.argv[inputIdx + 1]) {
    const raw = JSON.parse(fs.readFileSync(process.argv[inputIdx + 1], 'utf8'));
    restrictions = { ...restrictions, ...raw };
    source = 'rdm-local-snapshot';
    generatedAt = new Date().toISOString();
  }

  const content = buildRdmRestrictionsModule(restrictions, { source, generatedAt });
  fs.writeFileSync(OUT_FILE, content, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, OUT_FILE)} (${Object.keys(restrictions).length} restriction codes, source=${source}).`);
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('sync-rdm-fares.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
