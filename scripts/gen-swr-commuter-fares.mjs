#!/usr/bin/env node
// Emits verified RDM Dec 2026 RAW_FARES tuples for the Waterloo - Windsor & Eton Riverside (WNR) corridor
// from data/fares_full/ (RSPS5045 feed). Run: `node scripts/gen-swr-commuter-fares.mjs`
import fs from 'node:fs';
import path from 'node:path';
import { loadFares } from './miner/fares.mjs';
import { MINE_DATE } from './miner/app-context.mjs';

const root = path.resolve(import.meta.dirname, '..');
const faresDir = path.join(root, 'data/fares_full');
if (!fs.existsSync(faresDir)) {
  console.error('Missing data/fares_full. Download the Rail Data Marketplace fares feed first.');
  process.exit(1);
}

const WNR_BRANCH = [
  { crs: 'WRY', name: 'Wraysbury', nlc: '5673', odtRst: 'b1' },
  { crs: 'SNY', name: 'Sunnymeads', nlc: '5675', odtRst: 'b1' },
  { crs: 'DAT', name: 'Datchet', nlc: '5668', odtRst: 'b2' },
  { crs: 'WNR', name: 'Windsor & Eton Riverside', nlc: '5672', odtRst: 'b2' },
];

const ALL_ORDER = [
  { crs: 'FEL', name: 'Feltham' },
  { crs: 'SNS', name: 'Staines' },
  ...WNR_BRANCH.map(({ crs, name }) => ({ crs, name })),
];

const CRS_LIST = ['WAT', ...ALL_ORDER.map((s) => s.crs)];
const book = await loadFares({ dir: faresDir, date: MINE_DATE, crsCodes: CRS_LIST, railcards: ['NEW', 'YNG'] });

// Look up PAYG info singles (PAC peak / POC off-peak) from FFL to 1072 (London Terminals)
function loadPaygSingles(nlcs) {
  const fflName = fs.readdirSync(faresDir).find((f) => /^RJFAF\d+FFL\.txt$/i.test(f));
  if (!fflName) throw new Error('Missing RJFAF*FFL.txt in data/fares_full');
  const nlcSet = new Set(nlcs);
  const flowToNlc = new Map();
  const out = new Map();
  const lines = fs.readFileSync(path.join(faresDir, fflName), 'utf8').split(/\r?\n/);
  for (const l of lines) {
    if (l.startsWith('RF') && nlcSet.has(l.slice(2, 6)) && l.slice(6, 10) === '1072' && l.slice(10, 15) === '00000') {
      flowToNlc.set(l.slice(-7), l.slice(2, 6));
    }
  }
  for (const l of lines) {
    if (!l.startsWith('RT')) continue;
    const oNlc = flowToNlc.get(l.slice(2, 9));
    if (!oNlc) continue;
    const code = l.slice(9, 12);
    if (code !== 'PAC' && code !== 'POC') continue;
    const pence = Number(l.slice(12, 20));
    if (!out.has(oNlc)) out.set(oNlc, {});
    out.get(oNlc)[code] = pence;
  }
  return out;
}

const paygByNlc = loadPaygSingles(WNR_BRANCH.map((s) => s.nlc));
const pounds = (pence) => Number((pence / 100).toFixed(2));
const gbpStr = (pence) => pounds(pence).toFixed(2);
const hasRc = (fare, rc) => Boolean(fare && book.railcardDiscount(fare, rc) != null);

const findFare = (list, ticket, routeCode = '00000') =>
  list.find((f) => f.ticket === ticket && f.route === routeCode) || list.find((f) => f.ticket === ticket) || null;

const rows = [];

// 1. Windsor branch -> London Waterloo (WAT): SDR, DDR, ODT, ADT, PAYG Peak/Off-Peak
for (const st of WNR_BRANCH) {
  const watFares = book.fares(st.crs, 'WAT');
  const u12Fares = book.fares(st.crs, 'WAT', { dest: '0790' });
  const tcFares = book.fares(st.crs, 'WAT', { dest: '0035' });

  const sdr = findFare(watFares, 'SDR');
  const sds = findFare(watFares, 'SDS');
  const ddr = findFare(watFares, 'DDR');
  const cds = findFare(watFares, 'CDS');
  const odt = findFare(tcFares, 'ODT');
  const adt = findFare(tcFares, 'ADT');
  const payg = paygByNlc.get(st.nlc) || {};

  if (!sdr || !sds || !ddr || !cds || !odt || !adt || !payg.PAC || !payg.POC) {
    throw new Error(`Missing required WNR fare for ${st.name}`);
  }

  rows.push([
    'WNR', st.name, 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted',
    pounds(sdr.pence), 'Anytime', false, true, true, hasRc(sdr, 'NEW'), hasRc(sdr, 'YNG'),
    'RDM fares Dec 2026 (SDR); any permitted', '', pounds(sds.pence),
  ]);
  rows.push([
    'WNR', st.name, 'London Waterloo', 'Off-Peak Day Return (DDR)', 'Any Permitted',
    pounds(ddr.pence), 'Off-Peak', false, true, true, hasRc(ddr, 'NEW'), hasRc(ddr, 'YNG'),
    `RDM fares Dec 2026 (DDR, ${ddr.restriction || 'PX'}); any permitted`, (ddr.restriction || 'PX').toLowerCase(), pounds(cds.pence),
  ]);
  rows.push([
    'WNR', st.name, 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(odt.pence), 'Off-Peak', true, true, true, hasRc(odt, 'NEW'), hasRc(odt, 'YNG'),
    `RDM fares Dec 2026 (ODT, ${(odt.restriction || st.odtRst).toUpperCase()}); any permitted`,
    (odt.restriction || st.odtRst).toLowerCase(),
  ]);
  rows.push([
    'WNR', st.name, 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(adt.pence), 'Anytime', true, true, true, hasRc(adt, 'NEW'), hasRc(adt, 'YNG'),
    'RDM fares Dec 2026 (ADT); any permitted', '',
  ]);
  rows.push([
    'WNR', st.name, 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG',
    pounds(payg.PAC * 2), 'Anytime', false, false, false, false, false,
    `2 x £${gbpStr(payg.PAC)} PAYG peak single (RDM Dec 2026 PAC info fare); no Railcard discount`, '',
  ]);
  rows.push([
    'WNR', st.name, 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG',
    pounds(payg.POC * 2), 'Off-Peak', false, false, false, false, false,
    `2 x £${gbpStr(payg.POC)} PAYG off-peak single (RDM Dec 2026 POC info fare); no Railcard discount`, '',
  ]);

  // 2. London Zones 1-2 Tube/DLR (Zone U12, NLC 0790) -> station (matches GWML/GEML/SEML convention)
  const u12Sdr = findFare(u12Fares, 'SDR', '00200');
  const u12Sds = findFare(u12Fares, 'SDS', '00200');
  const u12Ddr = findFare(u12Fares, 'DDR', '00200');
  const u12Cds = findFare(u12Fares, 'CDS', '00200');
  if (!u12Sdr || !u12Sds || !u12Ddr || !u12Cds) {
    throw new Error(`Missing Zone U12 (0790) fare for ${st.name}`);
  }
  rows.push([
    'WNR', 'TfL Zone 2', st.name, 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted',
    pounds(u12Ddr.pence), 'Off-Peak', false, true, true, hasRc(u12Ddr, 'NEW'), hasRc(u12Ddr, 'YNG'),
    `1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction ${(u12Ddr.restriction || 'PX').toUpperCase()}; break of journey permitted both ways`,
    (u12Ddr.restriction || 'PX').toLowerCase(), pounds(u12Cds.pence),
  ]);
  rows.push([
    'WNR', 'TfL Zone 2', st.name, 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted',
    pounds(u12Sdr.pence), 'Anytime', false, true, true, hasRc(u12Sdr, 'NEW'), hasRc(u12Sdr, 'YNG'),
    '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways',
    '', pounds(u12Sds.pence),
  ]);
}

// 3. Station-to-station between FEL, SNS, WRY, SNY, DAT, WNR (skipping SNS -> FEL which already lives under WRL)
for (let i = 0; i < ALL_ORDER.length; i++) {
  for (let j = i + 1; j < ALL_ORDER.length; j++) {
    const inner = ALL_ORDER[i];
    const outer = ALL_ORDER[j];
    if (inner.crs === 'FEL' && outer.crs === 'SNS') continue;

    const list = book.fares(outer.crs, inner.crs);
    const sdr = findFare(list, 'SDR', '01000');
    const sds = findFare(list, 'SDS', '01000');
    const offRet = findFare(list, 'DDR', '01000') || findFare(list, 'CDR', '01000');
    const cds = findFare(list, 'CDS', '01000');
    if (!sdr || !sds || !offRet || !cds) {
      throw new Error(`Missing intermediate fare for ${outer.name} -> ${inner.name}`);
    }
    const rst = (offRet.restriction || 'PX').toLowerCase();
    const ticketLabel = offRet.ticket === 'DDR' ? 'Off-Peak Day Return (DDR)' : 'Off-Peak Day Return (CDR)';
    rows.push([
      'WNR', outer.name, inner.name, ticketLabel, 'Any Permitted',
      pounds(offRet.pence), 'Off-Peak', false, true, true, hasRc(offRet, 'NEW'), hasRc(offRet, 'YNG'),
      `RDM fares Dec 2026 (${offRet.ticket}, ${rst.toUpperCase()}); any permitted`, rst, pounds(cds.pence),
    ]);
    rows.push([
      'WNR', outer.name, inner.name, 'Anytime Day Return (SDR)', 'Any Permitted',
      pounds(sdr.pence), 'Anytime', false, true, true, hasRc(sdr, 'NEW'), hasRc(sdr, 'YNG'),
      'RDM fares Dec 2026 (SDR); any permitted', '', pounds(sds.pence),
    ]);
  }
}

for (const r of rows) {
  console.log('  ' + JSON.stringify(r).replaceAll('"', "'") + ',');
}
console.error(`Emitted ${rows.length} WNR RAW_FARES tuples`);
