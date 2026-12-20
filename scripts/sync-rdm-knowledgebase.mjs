#!/usr/bin/env node
/**
 * Build-time Rail Data Marketplace (RDM) Knowledgebase Stations ETL.
 *
 * - Live mode: set RDM_KB_API_KEY (e.g. in .dev.vars or env) to fetch official
 *   station facilities from Rail Data Marketplace Knowledgebase Stations API.
 * - Offline / CI mode: compiles deterministic curated station facilities snapshot
 *   so builds and tests work with zero secrets or network access.
 *
 * Complies with ADR-0007 (RDM Open Data Sharing Agreement):
 *   - Attributes Rail Delivery Group (Publisher) and National Rail (Licensor)
 *   - Includes non-endorsement and "as is" accuracy/liability disclaimer
 *   - Never writes API keys to generated files
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_FILE = path.join(ROOT, 'public', 'js', 'rdm-stations.js');
const TFL_ZONES_FILE = path.join(ROOT, 'public', 'js', 'tfl-zones.js');
const DEFAULT_RDM_KB_ENDPOINT =
  'https://api1.raildata.org.uk/1010-knowlegebase-stations-xml-feed1_1/4.0/stations.json';
const ALLOWED_RDM_HOST = 'api1.raildata.org.uk';

export function validateRdmEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || !endpoint.trim()) {
    throw new Error('Invalid RDM_KB_ENDPOINT: must be a non-empty https URL on api1.raildata.org.uk');
  }
  let parsed;
  try {
    parsed = new URL(endpoint.trim());
  } catch {
    throw new Error(`Invalid RDM_KB_ENDPOINT URL: "${endpoint.slice(0, 80)}"`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Disallowed RDM_KB_ENDPOINT protocol "${parsed.protocol}" (https: required)`);
  }
  if (parsed.hostname.toLowerCase() !== ALLOWED_RDM_HOST) {
    throw new Error(`Disallowed RDM_KB_ENDPOINT host "${parsed.hostname}" (only ${ALLOWED_RDM_HOST} is permitted)`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Disallowed credentials in RDM_KB_ENDPOINT URL');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error(`Disallowed RDM_KB_ENDPOINT port "${parsed.port}" (only default HTTPS port 443 is permitted)`);
  }
  return parsed.toString();
}

export const RDM_LICENCE_NOTICE = Object.freeze({
  publisher: 'Rail Delivery Group',
  attribution: 'National Rail',
  licence: 'Rail Data Marketplace Open Data Sharing Agreement',
  nonEndorsement:
    'Neither Rail Delivery Group nor National Rail endorses Ticket Tapper or its use of the data.',
  disclaimer:
    'Licensed data is provided on an "as is" basis without warranty of accuracy or fitness for purpose.',
});

// Deterministic baseline snapshot for core Ticket Tapper CRS stations
const BASELINE_STATIONS = [
  // London Termini & Thameslink Core
  { crs: 'EUS', name: 'London Euston', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free via concourse ramps; Overground & LU interchange.' },
  { crs: 'STP', name: 'London St Pancras International', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free lifts between Thameslink low-level, MML high-level, and concourse.' },
  { crs: 'KGX', name: 'London King\'s Cross', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free concourse; direct interchange with St Pancras & LU.' },
  { crs: 'MOG', name: 'Moorgate', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: true, ticketOffice: false, oyster: true, contactless: true, pinkReader: false, notes: 'Great Northern platforms 9-10; step-free via Elizabeth line / Liverpool St link.' },
  { crs: 'ZFD', name: 'Farringdon', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free interchange between Thameslink, Elizabeth line, and LU.' },
  { crs: 'CTK', name: 'City Thameslink', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: false, oyster: true, contactless: true, pinkReader: false, notes: 'Ludgate Hill & Holborn Viaduct entrances; closed Sundays.' },
  { crs: 'BFR', name: 'London Blackfriars', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free North & South Bank entrances.' },
  { crs: 'LBG', name: 'London Bridge', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Fully step-free across Thameslink & Southern platforms.' },
  { crs: 'VIC', name: 'London Victoria', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free main concourse; Gatwick Express & Southern.' },
  { crs: 'WAT', name: 'London Waterloo', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free concourse; SWR main terminus.' },
  { crs: 'PAD', name: 'London Paddington', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free concourse & Elizabeth line interchange.' },
  { crs: 'LST', name: 'London Liverpool Street', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Step-free concourse; Elizabeth line & Overground interchange.' },
  { crs: 'VXH', name: 'Vauxhall', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'SWR + Victoria line interchange (Zone 1/2).' },
  { crs: 'EAL', name: 'Ealing Broadway', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: true, notes: 'Zone 3 Elizabeth line, GWR, Central & District interchange; Pink Card Readers.' },
  // Orbital / Zone 1 Avoidance & Pink Reader Hubs
  { crs: 'FPK', name: 'Finsbury Park', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 2 Great Northern, Thameslink, Victoria & Piccadilly hub.' },
  { crs: 'CLJ', name: 'Clapham Junction', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: true, notes: 'Key Zone 2 orbital interchange (SWR, Southern, Overground); Pink Card Readers on Overground platforms.' },
  { crs: 'PUT', name: 'Putney', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 2/3 SWR station; short walk to East Putney (District line).' },
  { crs: 'WIJ', name: 'Willesden Junction', stepFree: 'full', tvm: true, todCollect: false, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: true, notes: 'Zone 2/3 Overground (Mildmay/Lioness) & Bakerloo hub; Pink Card Readers for Zone 1 avoidance.' },
  { crs: 'WBP', name: 'West Brompton', stepFree: 'partial', tvm: true, todCollect: false, eticketGates: true, ticketOffice: false, oyster: true, contactless: true, pinkReader: true, notes: 'Zone 2 Overground (Mildmay) / Southern / District interchange; Pink Card Readers.' },
  { crs: 'SRA', name: 'Stratford', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: true, notes: 'Zone 2/3 orbital hub; Pink Card Readers on Overground & DLR.' },
  { crs: 'HHY', name: 'Highbury & Islington', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: true, ticketOffice: false, oyster: true, contactless: true, pinkReader: true, notes: 'Zone 2 Great Northern, Overground & Victoria line hub; Pink Card Readers.' },
  { crs: 'WIM', name: 'Wimbledon', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: true, notes: 'Zone 3 SWR, Thameslink, District & Tram interchange.' },
  { crs: 'RMD', name: 'Richmond', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: true, notes: 'Zone 4 SWR, District & Overground (Mildmay) hub; Pink Card Readers.' },
  // Corridor Stations (WCML, ECML, MML, BML, SWML)
  { crs: 'WGC', name: 'Welwyn Garden City', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'Served from KGX, MOG (Great Northern), and STP (Thameslink).' },
  { crs: 'SVG', name: 'Stevenage', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'ECML fast + Thameslink/Great Northern services.' },
  { crs: 'PBO', name: 'Peterborough', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'ECML / Thameslink; outside Contactless PAYG zone.' },
  { crs: 'MKC', name: 'Milton Keynes Central', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'WCML LNR + Avanti; Contactless PAYG enabled (Dec 2025).' },
  { crs: 'WFJ', name: 'Watford Junction', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'WCML + Lioness Overground; Oyster & Contactless special fare zone.' },
  { crs: 'HML', name: 'Hemel Hempstead', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'WCML LNR; Contactless PAYG enabled.' },
  { crs: 'SAC', name: 'St Albans City', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'MML Thameslink; Contactless PAYG enabled.' },
  { crs: 'LTN', name: 'Luton Airport Parkway', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'MML Thameslink + EMR; DART shuttle interchange.' },
  { crs: 'LUT', name: 'Luton', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'MML Thameslink + EMR.' },
  { crs: 'BDM', name: 'Bedford', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'MML Thameslink + EMR; outside Contactless PAYG zone.' },
  { crs: 'ECR', name: 'East Croydon', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 5 BML major hub; Thameslink & Southern.' },
  { crs: 'GTW', name: 'Gatwick Airport', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'BML Oyster & Contactless special fare zone.' },
  { crs: 'TBD', name: 'Three Bridges', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'BML Thameslink & Southern.' },
  { crs: 'HHE', name: 'Haywards Heath', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'BML Thameslink & Southern.' },
  { crs: 'BTN', name: 'Brighton', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'BML terminus; Thameslink & Southern.' },
  { crs: 'SUR', name: 'Surbiton', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 6 SWML fast hub.' },
  { crs: 'WOK', name: 'Woking', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'SWML main junction.' },
  { crs: 'GLD', name: 'Guildford', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'PDL / North Downs hub.' },
  { crs: 'BSK', name: 'Basingstoke', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'SWML / CrossCountry junction.' },
  { crs: 'SNS', name: 'Staines', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'WRL / WNR; Contactless PAYG enabled.' },
  { crs: 'WRY', name: 'Wraysbury', stepFree: 'partial', tvm: true, todCollect: false, eticketGates: false, ticketOffice: false, oyster: false, contactless: true, pinkReader: false, notes: 'Windsor branch; Contactless PAYG enabled.' },
  { crs: 'SNY', name: 'Sunnymeads', stepFree: 'partial', tvm: true, todCollect: false, eticketGates: false, ticketOffice: false, oyster: false, contactless: true, pinkReader: false, notes: 'Windsor branch; Contactless PAYG enabled.' },
  { crs: 'DAT', name: 'Datchet', stepFree: 'full', tvm: true, todCollect: true, eticketGates: false, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'Windsor branch; Contactless PAYG enabled.' },
  { crs: 'WNR', name: 'Windsor & Eton Riverside', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'SWR Windsor branch terminus; Contactless PAYG enabled.' },
  { crs: 'TWI', name: 'Twickenham', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 5 SWR Windsor, Reading & Kingston Loop junction.' },
  { crs: 'HOU', name: 'Hounslow', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 5 SWR Hounslow Loop hub.' },
  { crs: 'KNG', name: 'Kingston', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 6 SWR Kingston Loop & Shepperton hub.' },
  { crs: 'TED', name: 'Teddington', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 6 SWR Kingston Loop / Shepperton junction.' },
  { crs: 'SHP', name: 'Shepperton', stepFree: 'full', tvm: true, todCollect: true, eticketGates: false, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 6 SWR Shepperton branch terminus.' },
  { crs: 'HMC', name: 'Hampton Court', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 6 SWR Hampton Court branch terminus.' },
  { crs: 'CSS', name: 'Chessington South', stepFree: 'full', tvm: true, todCollect: true, eticketGates: false, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 6 SWR Chessington branch terminus.' },
  { crs: 'EPS', name: 'Epsom', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 9 SWR / Southern hub (Oyster & Contactless valid).' },
  { crs: 'LHD', name: 'Leatherhead', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'SWR / Southern Dorking & Guildford junction.' },
  { crs: 'DKG', name: 'Dorking', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'SWR / Southern Mole Valley terminus.' },
  { crs: 'CHY', name: 'Chertsey', stepFree: 'partial', tvm: true, todCollect: true, eticketGates: false, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'SWR Chertsey branch.' },
  { crs: 'AHT', name: 'Aldershot', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'SWR Alton line hub.' },
  { crs: 'FNH', name: 'Farnham', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: false, pinkReader: false, notes: 'SWR Alton line.' },
  { crs: 'RDG', name: 'Reading', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'GWML / WRL / Elizabeth line hub.' },
  { crs: 'HAY', name: 'Hayes & Harlington', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 5 Elizabeth line junction for Heathrow branch.' },
  { crs: 'HXX', name: 'Heathrow Terminals 2 & 3', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: false, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 6 Elizabeth line & Heathrow Express.' },
  { crs: 'SLO', name: 'Slough', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'Elizabeth line & GWR fast hub.' },
  { crs: 'MAI', name: 'Maidenhead', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: false, contactless: true, pinkReader: false, notes: 'Elizabeth line & GWR; Contactless PAYG enabled.' },
  { crs: 'SNF', name: 'Shenfield', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Elizabeth line eastern terminus & Greater Anglia junction.' },
  { crs: 'ABW', name: 'Abbey Wood', stepFree: 'full', tvm: true, todCollect: true, eticketGates: true, ticketOffice: true, oyster: true, contactless: true, pinkReader: false, notes: 'Zone 4 Elizabeth line & Southeastern hub.' },
];

export function normalizeRdmStation(raw) {
  const crs = String(raw.crs || raw.crsCode || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(crs)) return null;
  const stepFreeRaw = String(raw.stepFree || raw.stepFreeAccess || 'unknown').toLowerCase();
  const stepFree = ['full', 'partial', 'none'].includes(stepFreeRaw)
    ? stepFreeRaw
    : stepFreeRaw.includes('whole')
      ? 'full'
      : stepFreeRaw.includes('partial')
        ? 'partial'
        : 'unknown';
  const out = {
    crs,
    name: String(raw.name || raw.stationName || crs).replace(/[\u0000-\u001F\u007F]/g, '').trim(),
    stepFree,
    tvm: Boolean(raw.tvm ?? raw.ticketMachine ?? true),
    todCollect: Boolean(raw.todCollect ?? raw.ticketOnDeparture ?? raw.tvm ?? false),
    eticketGates: Boolean(raw.eticketGates ?? raw.barcodeReaders ?? true),
    ticketOffice: Boolean(raw.ticketOffice ?? false),
    oyster: Boolean(raw.oyster ?? false),
    contactless: Boolean(raw.contactless ?? false),
    pinkReader: Boolean(raw.pinkReader ?? false),
    notes: String(raw.notes || '').replace(/[\u0000-\u001F\u007F]/g, '').trim(),
  };
  if (raw.zone) out.zone = String(raw.zone).replace(/[\u0000-\u001F\u007F]/g, '').trim();
  const lat = Number(raw.lat);
  const lon = Number(raw.lon);
  if (
    raw.lat !== null &&
    raw.lat !== undefined &&
    raw.lat !== '' &&
    raw.lon !== null &&
    raw.lon !== undefined &&
    raw.lon !== '' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= 49.8 &&
    lat <= 60.9 &&
    lon >= -8.7 &&
    lon <= 1.8
  ) {
    out.lat = +lat.toFixed(5);
    out.lon = +lon.toFixed(5);
  }
  return out;
}

export function buildRdmStationsModule(stations, { source = 'curated-snapshot', generatedAt = '2026-12-07T00:00:00Z' } = {}) {
  const safeSource = String(source).replace(/[\u0000-\u001F\u007F]/g, '').trim();
  const safeGeneratedAt = String(generatedAt).replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!/^\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?$/.test(safeGeneratedAt)) {
    throw new Error(`Invalid generatedAt timestamp: "${safeGeneratedAt.slice(0, 40)}"`);
  }
  const byCrs = {};
  for (const s of stations) {
    const norm = normalizeRdmStation(s);
    if (norm) byCrs[norm.crs] = norm;
  }
  const sortedKeys = Object.keys(byCrs).sort();
  const sortedMap = {};
  for (const k of sortedKeys) sortedMap[k] = byCrs[k];

  const meta = {
    source: safeSource,
    generatedAt: safeGeneratedAt,
    stationCount: sortedKeys.length,
    ...RDM_LICENCE_NOTICE,
  };

  return `// AUTO-GENERATED by scripts/sync-rdm-knowledgebase.mjs — DO NOT EDIT BY HAND.
// Attribution: Powered by National Rail via Rail Data Marketplace (Publisher: Rail Delivery Group).
// London zone & coordinate enrichment: Powered by TfL Open Data (Open Government Licence v2).
// Non-endorsement: Neither Rail Delivery Group nor National Rail endorses Ticket Tapper.
// Disclaimer: Licensed data is provided on an "as is" basis without warranty of accuracy or fitness for purpose.

export const RDM_STATIONS_META = ${JSON.stringify(meta, null, 2)};

export const RDM_STATIONS = ${JSON.stringify(sortedMap, null, 2)};

export function getRdmStationInfo(crs) {
  if (!crs) return null;
  return RDM_STATIONS[String(crs).trim().toUpperCase()] || null;
}
`;
}

async function loadTflEnrichmentByCrs() {
  if (!fs.existsSync(TFL_ZONES_FILE)) return new Map();
  const mod = await import(pathToFileURL(TFL_ZONES_FILE).href);
  const byCrs = new Map();
  for (const st of mod.TFL_STATIONS || []) {
    if (!st.crs) continue;
    // Prefer National Rail / Elizabeth line record if a hub shares a CRS across modes
    const existing = byCrs.get(st.crs);
    if (!existing || (st.isNr && !existing.isNr)) {
      byCrs.set(st.crs, st);
    }
  }
  // STP shares the King's Cross St Pancras hub in TfL Stations.csv
  const kgx = byCrs.get('KGX');
  if (kgx && !byCrs.has('STP')) {
    byCrs.set('STP', { zone: kgx.zone, lat: kgx.lat, lon: kgx.lon });
  }
  return byCrs;
}

async function fetchLiveKnowledgebase(apiKey) {
  const endpoint = validateRdmEndpoint(process.env.RDM_KB_ENDPOINT || DEFAULT_RDM_KB_ENDPOINT);
  const res = await fetch(endpoint, {
    headers: { 'x-apikey': apiKey, Accept: 'application/json' },
    redirect: 'error',
  });
  if (!res.ok) {
    throw new Error(`RDM Knowledgebase API returned HTTP ${res.status}`);
  }
  const payload = await res.json();
  const rows = Array.isArray(payload) ? payload : payload.stations || payload.Station || [];
  const merged = new Map(BASELINE_STATIONS.map((s) => [s.crs, s]));
  for (const row of rows) {
    const norm = normalizeRdmStation(row);
    if (norm && merged.has(norm.crs)) {
      merged.set(norm.crs, { ...merged.get(norm.crs), ...norm });
    }
  }
  return Array.from(merged.values());
}

async function main() {
  const apiKey = process.env.RDM_KB_API_KEY;
  let stations = BASELINE_STATIONS;
  let source = 'curated-snapshot';
  let generatedAt = '2026-12-20T00:00:00Z';

  if (apiKey && !apiKey.startsWith('your-')) {
    console.log('Fetching live RDM Knowledgebase Stations...');
    stations = await fetchLiveKnowledgebase(apiKey);
    source = 'rdm-knowledgebase-live';
    generatedAt = new Date().toISOString();
  }

  const tflByCrs = await loadTflEnrichmentByCrs();
  const enriched = stations.map((s) => {
    const tfl = tflByCrs.get(s.crs);
    if (!tfl) return s;
    return {
      ...s,
      zone: s.zone || tfl.zone,
      lat: s.lat ?? tfl.lat,
      lon: s.lon ?? tfl.lon,
    };
  });

  const content = buildRdmStationsModule(enriched, { source, generatedAt });
  fs.writeFileSync(OUT_FILE, content, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, OUT_FILE)} (${enriched.length} stations, ${enriched.filter((s) => s.lat != null).length} with verified TfL coords, source=${source}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
