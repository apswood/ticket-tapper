#!/usr/bin/env node
// Emits verified RDM Dec 2026 RAW_FARES tuples for SWR London commuter corridors from data/fares_full/ (RSPS5045 feed).
// Run: `node scripts/gen-swr-commuter-fares.mjs [--group=wnr|suburban|outer|all]`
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

const groupFlag = process.argv.find((a) => a.startsWith('--group='))?.split('=')[1] || 'all';
if (!['wnr', 'suburban', 'outer', 'all'].includes(groupFlag)) {
  console.error(`Unknown --group=${groupFlag}; expected wnr|suburban|outer|all`);
  process.exit(1);
}

const WNR_BRANCH = [
  { crs: 'WRY', name: 'Wraysbury', nlc: '5673', odtRst: 'b1' },
  { crs: 'SNY', name: 'Sunnymeads', nlc: '5675', odtRst: 'b1' },
  { crs: 'DAT', name: 'Datchet', nlc: '5668', odtRst: 'b2' },
  { crs: 'WNR', name: 'Windsor & Eton Riverside', nlc: '5672', odtRst: 'b2' },
];
const WNR_ORDER = [
  { crs: 'FEL', name: 'Feltham' },
  { crs: 'SNS', name: 'Staines' },
  ...WNR_BRANCH.map(({ crs, name }) => ({ crs, name })),
];

const SUBURBAN_ZONES = [
  { route: 'SHP', crs: 'TWI', name: 'Twickenham', nlc: '5574', zone: 5 },
  { route: 'SHP', crs: 'KNG', name: 'Kingston', nlc: '5565', zone: 6 },
  { route: 'SHP', crs: 'TED', name: 'Teddington', nlc: '5572', zone: 6 },
  { route: 'SHP', crs: 'FLW', name: 'Fulwell', nlc: '5587', zone: 6 },
  { route: 'SHP', crs: 'HMP', name: 'Hampton', nlc: '5560', zone: 6 },
  { route: 'HMC', crs: 'THD', name: 'Thames Ditton', nlc: '5610', zone: 6 },
  { route: 'HMC', crs: 'HMC', name: 'Hampton Court', nlc: '5561', zone: 6 },
  { route: 'CSS', crs: 'MOT', name: 'Motspur Park', nlc: '5645', zone: 4 },
  { route: 'CSS', crs: 'TOL', name: 'Tolworth', nlc: '5573', zone: 5 },
  { route: 'CSS', crs: 'CSS', name: 'Chessington South', nlc: '5554', zone: 6 },
  { route: 'HOU', crs: 'BNS', name: 'Barnes', nlc: '5551', zone: 3 },
  { route: 'HOU', crs: 'BFD', name: 'Brentford', nlc: '5552', zone: 4 },
  { route: 'HOU', crs: 'HOU', name: 'Hounslow', nlc: '5563', zone: 5 },
];

const SHP_OUTER = [
  { route: 'SHP', crs: 'SUU', name: 'Sunbury', nlc: '5608', odtRst: 'b1' },
  { route: 'SHP', crs: 'UPH', name: 'Upper Halliford', nlc: '5613', odtRst: 'b1' },
  { route: 'SHP', crs: 'SHP', name: 'Shepperton', nlc: '5605', odtRst: 'b1' },
];

const SHP_ORDER = [
  { crs: 'TWI', name: 'Twickenham' },
  { crs: 'KNG', name: 'Kingston' },
  { crs: 'TED', name: 'Teddington' },
  { crs: 'FLW', name: 'Fulwell' },
  { crs: 'HMP', name: 'Hampton' },
  { crs: 'SUU', name: 'Sunbury' },
  { crs: 'UPH', name: 'Upper Halliford' },
  { crs: 'SHP', name: 'Shepperton' },
];

const DKG_OUTER = [
  { route: 'DKG', crs: 'EPS', name: 'Epsom', nlc: '5360', odtRst: 'b1', tcRoute: '00000' },
  { route: 'DKG', crs: 'AHD', name: 'Ashtead', nlc: '5347', odtRst: 'b1', tcRoute: '00000' },
  { route: 'DKG', crs: 'LHD', name: 'Leatherhead', nlc: '5368', odtRst: 'b1', tcRoute: '00000' },
  { route: 'DKG', crs: 'DKG', name: 'Dorking', nlc: '5357', odtRst: 'b1', tcRoute: '00718' },
];

const DKG_ORDER = [
  { crs: 'MOT', name: 'Motspur Park' },
  { crs: 'EPS', name: 'Epsom' },
  { crs: 'AHD', name: 'Ashtead' },
  { crs: 'LHD', name: 'Leatherhead' },
  { crs: 'DKG', name: 'Dorking' },
];

const OUTER_CLASSIC = [
  { route: 'COB', crs: 'CLG', name: 'Claygate', offCode: 'CDR', offRst: 'us' },
  { route: 'COB', crs: 'OXS', name: 'Oxshott', offCode: 'CDR', offRst: 'us' },
  { route: 'COB', crs: 'CSD', name: 'Cobham & Stoke d\'Abernon', offCode: 'CDR', offRst: 'us' },
  { route: 'COB', crs: 'EFF', name: 'Effingham Junction', offCode: 'CDR', offRst: 'us' },
  { route: 'COB', crs: 'HSY', name: 'Horsley', offCode: 'CDR', offRst: 'us' },
  { route: 'CHY', crs: 'CHY', name: 'Chertsey', offCode: 'CDR', offRst: 'us' },
  { route: 'CHY', crs: 'ASN', name: 'Addlestone', offCode: 'CDR', offRst: 'us' },
  { route: 'AON', crs: 'AHV', name: 'Ash Vale', offCode: 'CDR', offRst: 'uv' },
  { route: 'AON', crs: 'AHT', name: 'Aldershot', offCode: 'CDR', offRst: 'uv' },
  { route: 'AON', crs: 'FNH', name: 'Farnham', offCode: 'CDR', offRst: 'uv' },
  { route: 'AON', crs: 'AON', name: 'Alton', offCode: 'CDR', offRst: 'uv' },
];

const COB_ORDER = [
  { crs: 'SUR', name: 'Surbiton' },
  { crs: 'CLG', name: 'Claygate' },
  { crs: 'OXS', name: 'Oxshott' },
  { crs: 'CSD', name: 'Cobham & Stoke d\'Abernon' },
  { crs: 'EFF', name: 'Effingham Junction' },
  { crs: 'HSY', name: 'Horsley' },
];

const CHY_ORDER = [
  { crs: 'SNS', name: 'Staines' },
  { crs: 'EGH', name: 'Egham' },
  { crs: 'VIR', name: 'Virginia Water' },
  { crs: 'CHY', name: 'Chertsey' },
  { crs: 'ASN', name: 'Addlestone' },
];

const AON_ORDER = [
  { crs: 'WOK', name: 'Woking' },
  { crs: 'BKO', name: 'Brookwood' },
  { crs: 'AHV', name: 'Ash Vale' },
  { crs: 'AHT', name: 'Aldershot' },
  { crs: 'FNH', name: 'Farnham' },
  { crs: 'AON', name: 'Alton' },
];

const ALL_CRS = [
  ...new Set([
    'WAT', 'FEL', 'SNS', 'SUR', 'WOK', 'BKO', 'EGH', 'VIR',
    ...WNR_BRANCH.map((s) => s.crs),
    ...SUBURBAN_ZONES.map((s) => s.crs),
    ...SHP_OUTER.map((s) => s.crs),
    ...DKG_OUTER.map((s) => s.crs),
    ...OUTER_CLASSIC.map((s) => s.crs),
  ]),
];

const book = await loadFares({ dir: faresDir, date: MINE_DATE, crsCodes: ALL_CRS, railcards: ['NEW', 'YNG'] });

// Look up Brentford NLC directly from book in case it differs from 5552
for (const s of SUBURBAN_ZONES) {
  const realNlc = book.nlcOf(s.crs);
  if (realNlc) s.nlc = realNlc;
}

// Look up PAYG info singles (PAP/POP/PAC/POC) from FFL to 1072 (London Terminals)
function loadPaygSingles(nlcs) {
  const fflName = fs.readdirSync(faresDir).find((f) => /^RJFAF\d+FFL\.txt$/i.test(f));
  if (!fflName) throw new Error('Missing RJFAF*FFL.txt in data/fares_full');
  const nlcSet = new Set(nlcs);
  const flowToNlc = new Map();
  const out = new Map();
  const lines = fs.readFileSync(path.join(faresDir, fflName), 'utf8').split(/\r?\n/);
  for (const l of lines) {
    if (l.startsWith('RF') && nlcSet.has(l.slice(2, 6)) && ['1072', '5598'].includes(l.slice(6, 10))) {
      flowToNlc.set(l.slice(-7), l.slice(2, 6));
    }
  }
  for (const l of lines) {
    if (!l.startsWith('RT')) continue;
    const oNlc = flowToNlc.get(l.slice(2, 9));
    if (!oNlc) continue;
    const code = l.slice(9, 12);
    if (!['PAC', 'POC', 'PAP', 'POP'].includes(code)) continue;
    const pence = Number(l.slice(12, 20));
    if (!out.has(oNlc)) out.set(oNlc, {});
    const prev = out.get(oNlc)[code];
    if (!prev || pence < prev) out.get(oNlc)[code] = pence;
  }
  return out;
}

const paygByNlc = loadPaygSingles([
  ...WNR_BRANCH.map((s) => s.nlc),
  ...SUBURBAN_ZONES.map((s) => s.nlc),
  ...SHP_OUTER.map((s) => s.nlc),
  ...DKG_OUTER.map((s) => s.nlc),
]);

const pounds = (pence) => Number((pence / 100).toFixed(2));
const gbpStr = (pence) => pounds(pence).toFixed(2);
const hasRc = (fare, rc) => Boolean(fare && book.railcardDiscount(fare, rc) != null);

const findFare = (list, ticket, routeCode = '00000') =>
  list.find((f) => f.ticket === ticket && f.route === routeCode) || list.find((f) => f.ticket === ticket) || null;

function emitOuterContactlessStation(route, st, watRouteCode = '00000') {
  const out = [];
  const watFares = book.fares(st.crs, 'WAT');
  const u12Fares = book.fares(st.crs, 'WAT', { dest: '0790' });
  const tcFares = book.fares(st.crs, 'WAT', { dest: '0035' });
  const tcRoute = st.tcRoute || watRouteCode;

  const sdr = findFare(watFares, 'SDR', watRouteCode);
  const sds = findFare(watFares, 'SDS', watRouteCode);
  const ddr = findFare(watFares, 'DDR', watRouteCode);
  const cds = findFare(watFares, 'CDS', watRouteCode);
  const odt = findFare(tcFares, 'ODT', tcRoute);
  const adt = findFare(tcFares, 'ADT', tcRoute);
  const payg = paygByNlc.get(st.nlc) || {};

  if (!sdr || !sds || !ddr || !cds || !odt || !adt || !payg.PAC || !payg.POC) {
    throw new Error(`Missing required ${route} fare for ${st.name} (${st.crs}, nlc=${st.nlc})`);
  }

  out.push([
    route, st.name, 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted',
    pounds(sdr.pence), 'Anytime', false, true, true, hasRc(sdr, 'NEW'), hasRc(sdr, 'YNG'),
    'RDM fares Dec 2026 (SDR); any permitted', '', pounds(sds.pence),
  ]);
  out.push([
    route, st.name, 'London Waterloo', 'Off-Peak Day Return (DDR)', 'Any Permitted',
    pounds(ddr.pence), 'Off-Peak', false, true, true, hasRc(ddr, 'NEW'), hasRc(ddr, 'YNG'),
    `RDM fares Dec 2026 (DDR, ${(ddr.restriction || 'PX').toUpperCase()}); any permitted`, (ddr.restriction || 'PX').toLowerCase(), pounds(cds.pence),
  ]);
  out.push([
    route, st.name, 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(odt.pence), 'Off-Peak', true, true, true, hasRc(odt, 'NEW'), hasRc(odt, 'YNG'),
    `RDM fares Dec 2026 (ODT, ${(odt.restriction || st.odtRst).toUpperCase()}); any permitted`,
    (odt.restriction || st.odtRst).toLowerCase(),
  ]);
  out.push([
    route, st.name, 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(adt.pence), 'Anytime', true, true, true, hasRc(adt, 'NEW'), hasRc(adt, 'YNG'),
    'RDM fares Dec 2026 (ADT); any permitted', '',
  ]);
  out.push([
    route, st.name, 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG',
    pounds(payg.PAC * 2), 'Anytime', false, false, false, false, false,
    `2 x £${gbpStr(payg.PAC)} PAYG peak single (RDM Dec 2026 PAC info fare); no Railcard discount`, '',
  ]);
  out.push([
    route, st.name, 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG',
    pounds(payg.POC * 2), 'Off-Peak', false, false, false, false, false,
    `2 x £${gbpStr(payg.POC)} PAYG off-peak single (RDM Dec 2026 POC info fare); no Railcard discount`, '',
  ]);

  const u12Sdr = findFare(u12Fares, 'SDR', '00200');
  const u12Sds = findFare(u12Fares, 'SDS', '00200');
  const u12Ddr = findFare(u12Fares, 'DDR', '00200');
  const u12Cds = findFare(u12Fares, 'CDS', '00200');
  if (!u12Sdr || !u12Sds || !u12Ddr || !u12Cds) {
    throw new Error(`Missing Zone U12 (0790) fare for ${st.name}`);
  }
  out.push([
    route, 'TfL Zone 2', st.name, 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted',
    pounds(u12Ddr.pence), 'Off-Peak', false, true, true, hasRc(u12Ddr, 'NEW'), hasRc(u12Ddr, 'YNG'),
    `1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction ${(u12Ddr.restriction || 'PX').toUpperCase()}; break of journey permitted both ways`,
    (u12Ddr.restriction || 'PX').toLowerCase(), pounds(u12Cds.pence),
  ]);
  out.push([
    route, 'TfL Zone 2', st.name, 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted',
    pounds(u12Sdr.pence), 'Anytime', false, true, true, hasRc(u12Sdr, 'NEW'), hasRc(u12Sdr, 'YNG'),
    '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways',
    '', pounds(u12Sds.pence),
  ]);
  return out;
}

function emitZonalStation(st) {
  const out = [];
  const watFares = book.fares(st.crs, 'WAT');
  const tcFares = book.fares(st.crs, 'WAT', { dest: '0035' });
  const sdr = findFare(watFares, 'SDR', '00000');
  const sds = findFare(watFares, 'SDS', '00000');
  const odt = findFare(tcFares, 'ODT', '01000');
  const adt = findFare(tcFares, 'ADT', '01000');
  const payg = paygByNlc.get(st.nlc) || {};
  if (!sdr || !sds || !odt || !adt || !payg.PAP || !payg.POP) {
    throw new Error(`Missing zonal fare for ${st.name} (${st.crs}, nlc=${st.nlc}): sdr=${!!sdr} odt=${!!odt} payg=${JSON.stringify(payg)}`);
  }
  out.push([
    st.route, st.name, 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted',
    pounds(sdr.pence), 'Anytime', false, true, true, hasRc(sdr, 'NEW'), hasRc(sdr, 'YNG'),
    'RDM fares Dec 2026 (SDR); any permitted', '', pounds(sds.pence),
  ]);
  out.push([
    st.route, st.name, 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(odt.pence), 'Off-Peak', true, true, true, hasRc(odt, 'NEW'), hasRc(odt, 'YNG'),
    `RDM fares Dec 2026 (ODT, ${(odt.restriction || 'B1').toUpperCase()}); any permitted`, (odt.restriction || 'B1').toLowerCase(),
  ]);
  out.push([
    st.route, st.name, 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(adt.pence), 'Anytime', true, true, true, hasRc(adt, 'NEW'), hasRc(adt, 'YNG'),
    'RDM fares Dec 2026 (ADT); any permitted', '',
  ]);
  out.push([
    st.route, st.name, 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG',
    pounds(payg.PAP * 2), 'Anytime', false, false, false, false, false,
    `2 x £${gbpStr(payg.PAP)} PAYG peak single (RDM Dec 2026 PAP info fare); no Railcard discount`, '',
  ]);
  out.push([
    st.route, st.name, 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG',
    pounds(payg.POP * 2), 'Off-Peak', false, false, false, false, false,
    `2 x £${gbpStr(payg.POP)} PAYG off-peak single (RDM Dec 2026 POP info fare); no Railcard discount`, '',
  ]);
  return out;
}

function emitIntermediatePairs(route, orderList, { skipPairs = new Set(), requireOuterIndex = 0 } = {}) {
  const out = [];
  for (let i = 0; i < orderList.length; i++) {
    for (let j = i + 1; j < orderList.length; j++) {
      if (j < requireOuterIndex) continue;
      const inner = orderList[i];
      const outer = orderList[j];
      const pairKey = `${outer.crs}->${inner.crs}`;
      if (skipPairs.has(pairKey)) continue;

      const list = book.fares(outer.crs, inner.crs);
      const sdr = findFare(list, 'SDR', '01000');
      const sds = findFare(list, 'SDS', '01000');
      const offRet = findFare(list, 'DDR', '01000') || findFare(list, 'CDR', '01000');
      const cds = findFare(list, 'CDS', '01000');
      if (!sdr || !sds || !offRet) continue;
      const rst = (offRet.restriction || 'PX').toLowerCase();
      const ticketLabel = offRet.ticket === 'DDR' ? 'Off-Peak Day Return (DDR)' : 'Off-Peak Day Return (CDR)';
      const offRow = [
        route, outer.name, inner.name, ticketLabel, 'Any Permitted',
        pounds(offRet.pence), 'Off-Peak', false, true, true, hasRc(offRet, 'NEW'), hasRc(offRet, 'YNG'),
        `RDM fares Dec 2026 (${offRet.ticket}, ${rst.toUpperCase()}); any permitted`, rst,
      ];
      if (cds && cds.pence <= offRet.pence) offRow.push(pounds(cds.pence));
      out.push(offRow);
      if (sds.pence <= sdr.pence) {
        out.push([
          route, outer.name, inner.name, 'Anytime Day Return (SDR)', 'Any Permitted',
          pounds(sdr.pence), 'Anytime', false, true, true, hasRc(sdr, 'NEW'), hasRc(sdr, 'YNG'),
          'RDM fares Dec 2026 (SDR); any permitted', '', pounds(sds.pence),
        ]);
      }
    }
  }
  return out;
}

function emitOuterClassicStation(st) {
  const out = [];
  const watFares = book.fares(st.crs, 'WAT');
  const tcFares = book.fares(st.crs, 'WAT', { dest: '0035' });
  const u12Fares = book.fares(st.crs, 'WAT', { dest: '0790' });

  const sdr = findFare(watFares, 'SDR', '00000');
  const sds = findFare(watFares, 'SDS', '00000');
  const cdr = findFare(watFares, 'CDR', '00000');
  const evb = findFare(watFares, 'EVB', '00000');
  const eva = findFare(watFares, 'EVA', '00000');
  const odt = findFare(tcFares, 'ODT', '00000');
  const evt = findFare(tcFares, 'EVT', '00000');
  const adt = findFare(tcFares, 'ADT', '00000');
  const u12Cdr = findFare(u12Fares, 'CDR', '00200');
  const u12Sdr = findFare(u12Fares, 'SDR', '00200');
  const u12Sds = findFare(u12Fares, 'SDS', '00200');

  if (!sdr || !sds || !cdr || !evb || !odt || !evt || !adt || !u12Cdr || !u12Sdr || !u12Sds) {
    throw new Error(`Missing required ${st.route} fare for ${st.name} (${st.crs})`);
  }
  const offRst = (cdr.restriction || st.offRst).toLowerCase();

  out.push([
    st.route, st.name, 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted',
    pounds(sdr.pence), 'Anytime', false, true, true, hasRc(sdr, 'NEW'), hasRc(sdr, 'YNG'),
    'RDM fares Dec 2026 (SDR); any permitted', '', pounds(sds.pence),
  ]);
  out.push([
    st.route, st.name, 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted',
    pounds(cdr.pence), 'Off-Peak', false, true, true, hasRc(cdr, 'NEW'), hasRc(cdr, 'YNG'),
    `RDM fares Dec 2026 (CDR, ${offRst.toUpperCase()}); any permitted`, offRst,
  ]);
  const evbRow = [
    st.route, st.name, 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Any Permitted',
    pounds(evb.pence), 'Super Off-Peak', false, true, true, hasRc(evb, 'NEW'), hasRc(evb, 'YNG'),
    'RDM fares Dec 2026 (EVB, BE); arrive London after 14:00 Mon-Sat, any time Sunday (Sunday Out same price); any permitted', 'be',
  ];
  if (eva && eva.pence <= evb.pence) evbRow.push(pounds(eva.pence));
  out.push(evbRow);
  out.push([
    st.route, st.name, 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(odt.pence), 'Off-Peak', true, true, true, hasRc(odt, 'NEW'), hasRc(odt, 'YNG'),
    `RDM fares Dec 2026 (ODT, ${offRst.toUpperCase()}); any permitted`, offRst,
  ]);
  out.push([
    st.route, st.name, 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Any Permitted',
    pounds(evt.pence), 'Super Off-Peak', true, true, true, hasRc(evt, 'NEW'), hasRc(evt, 'YNG'),
    'RDM fares Dec 2026 (EVT, BE); arrive London after 14:00 Mon-Sat, any time Sunday; any permitted', 'be',
  ]);
  out.push([
    st.route, st.name, 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted',
    pounds(adt.pence), 'Anytime', true, true, true, hasRc(adt, 'NEW'), hasRc(adt, 'YNG'),
    'RDM fares Dec 2026 (ADT); any permitted', '',
  ]);
  out.push([
    st.route, 'TfL Zone 2', st.name, 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted',
    pounds(u12Cdr.pence), 'Off-Peak', false, true, true, hasRc(u12Cdr, 'NEW'), hasRc(u12Cdr, 'YNG'),
    `1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction ${offRst.toUpperCase()}; break of journey permitted both ways`,
    offRst,
  ]);
  out.push([
    st.route, 'TfL Zone 2', st.name, 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted',
    pounds(u12Sdr.pence), 'Anytime', false, true, true, hasRc(u12Sdr, 'NEW'), hasRc(u12Sdr, 'YNG'),
    '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways',
    '', pounds(u12Sds.pence),
  ]);
  return out;
}

const rows = [];
if (groupFlag === 'wnr' || groupFlag === 'all') {
  for (const st of WNR_BRANCH) rows.push(...emitOuterContactlessStation('WNR', st, '00000'));
  rows.push(...emitIntermediatePairs('WNR', WNR_ORDER, { skipPairs: new Set(['SNS->FEL']) }));
}

if (groupFlag === 'suburban' || groupFlag === 'all') {
  for (const st of SUBURBAN_ZONES) rows.push(...emitZonalStation(st));
  for (const st of SHP_OUTER) rows.push(...emitOuterContactlessStation('SHP', st, '01000'));
  // Emit branch station-to-station fares from SUU, UPH, SHP back to inner SHP stops (index >= 5 => outer is SUU/UPH/SHP)
  rows.push(...emitIntermediatePairs('SHP', SHP_ORDER, { requireOuterIndex: 5 }));
}

if (groupFlag === 'outer' || groupFlag === 'all') {
  for (const st of DKG_OUTER) rows.push(...emitOuterContactlessStation('DKG', st, '00000'));
  for (const st of OUTER_CLASSIC) rows.push(...emitOuterClassicStation(st));
  rows.push(...emitIntermediatePairs('DKG', DKG_ORDER, { requireOuterIndex: 1 }));
  rows.push(...emitIntermediatePairs('COB', COB_ORDER, { requireOuterIndex: 1 }));
  rows.push(...emitIntermediatePairs('CHY', CHY_ORDER, { requireOuterIndex: 3 }));
  rows.push(...emitIntermediatePairs('AON', AON_ORDER, { requireOuterIndex: 2 }));
}

const fmt = (r) =>
  '  [' + r.map((v) => (typeof v === 'string' ? `'${v.replaceAll("'", "\\'")}'` : JSON.stringify(v))).join(', ') + '],';

const outFlag = process.argv.find((a) => a.startsWith('--out='))?.slice('--out='.length);
const output = rows.map(fmt).join('\n') + '\n';
if (outFlag) {
  fs.writeFileSync(outFlag, output, 'utf8');
} else {
  process.stdout.write(output);
}
console.error(`Emitted ${rows.length} RAW_FARES tuples (group=${groupFlag})`);
