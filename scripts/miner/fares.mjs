// Fares feed (RSPS5045) loader for the anomaly miner. Build-time only, zero dependencies.
//
// Lookup rules:
//  - A location is priced under its own NLC and under the station groups it belongs to (1072 London Terminals, 4452 London
//    Thameslink, ...). Station and group fares are different products and coexist, so both are returned (see oNlc / dNlc).
//  - For one such NLC pair and route, a flow naming the NLC replaces a flow naming one of its FSC clusters as a whole:
//    the cluster's other tickets do not leak through.
//  - NDF, then NFO records (exact NLC pair, route and ticket, no railcard) replace, add or (99999999) withdraw a fare.
//  - Zone groups (Travelcards, U-zones) also list the termini as members, but are only used when asked for by NLC.
import { createReadStream } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const LONDON_TERMINALS = '1072';
const LONDON_THAMESLINK = '4452';
const ST_PANCRAS = '1555';
const LONDON_BRIDGE = '5148';
const NOT_UNDERGROUND = '00208';
// Anything from GBP 999.00 up is a "not for sale" placeholder, not a standard-class walk-up fare.
const PLACEHOLDER_PENCE = 99900;

// Walk-up products, by code. Names alone are not safe: the feed has smart-only, web-only, promotional, test and dummy
// products with the same descriptions. Deliberately absent: SSU / SS2 / SSH / SVH (exactly half the return and priced
// alongside the dearer ordinary single), POR / POS / PVR / PVS (Standard Plus), PAC / POC / PAP / POP (PAYG information).
const WALK_UP = {
  'Anytime Day Single': 'SDS',
  'Anytime Day Return': 'SDR',
  'Anytime Single': 'SOS HOS GTS LSA',
  'Anytime Return': 'SOR GOR HOR GTR LRA',
  'Anytime Short Return': 'SHR OR2',
  'Off-Peak Day Single': 'CDS DOS GDS HSO',
  'Off-Peak Day Return': 'CDR DDR DOR GDR HRO BPL',
  'Off-Peak Single': 'SVS BVS G2S LSO',
  'Off-Peak Return': 'SVR BVR G2R LRO',
  'Super Off-Peak Day Single': 'AM1 CBB PDS OPD SOA SOK SWS',
  'Super Off-Peak Day Return': 'AM2 CBA PDR SOB SOL SRR SCO',
  'Super Off-Peak Single': 'SSS SPS OPS',
  'Super Off-Peak Return': 'SSR SPR OPR SOP',
  'Evening Single': 'EVA EGS',
  'Evening Return': 'EVB EGF',
  'Sunday Single': 'SUA',
  'Sunday Return': 'SUB',
};
const TRAVELCARDS = {
  'Anytime Day Travelcard': 'ADT',
  'Off-Peak Day Travelcard': 'ODT',
  'Super Off-Peak Day Travelcard': 'AM3 SUP STP STO SOT SOE WRE WTC WKT',
  'Evening Travelcard': 'EVT',
  'Sunday Travelcard': 'SUT',
};
const PRODUCTS = new Map();
for (const [table, travelcard] of [[WALK_UP, false], [TRAVELCARDS, true]]) {
  for (const [name, codes] of Object.entries(table)) {
    for (const code of codes.split(' ')) PRODUCTS.set(code, { name, travelcard });
  }
}

/**
 * Railcard discounts (TICK-P09-08). RLC gives each railcard's adult status code; DIS gives, for a status and a ticket's
 * discount category, the percentage off or 'X' for not valid. Returns code -> Map(category -> percentage | null).
 */
export function parseRailcardDiscounts(rlcLines, disLines, valid, codes) {
  const statusOf = new Map();
  for (const l of rlcLines) {
    const code = l.slice(0, 3);
    if (!codes.includes(code) || !valid(l.slice(3, 11), l.slice(11, 19))) continue;
    const m = /([YN]Z[A-Z]{2})(\d{3})[\dX]{3}X{3}$/.exec(l.trimEnd());
    if (m) statusOf.set(code, m[2]);
  }
  const byStatus = new Map();
  for (const l of disLines) {
    if (l[0] !== 'D') continue;
    const status = l.slice(1, 4);
    if (!valid(l.slice(4, 12), '01011900')) continue;
    if (!byStatus.has(status)) byStatus.set(status, new Map());
    byStatus.get(status).set(l.slice(12, 14), l[14] === 'X' ? null : Number(l.slice(15, 18)) / 10);
  }
  const out = new Map();
  for (const [code, status] of statusOf) if (byStatus.has(status)) out.set(code, byStatus.get(status));
  return out;
}

const isoDate = (ddmmyyyy) => ddmmyyyy.slice(4, 8) + ddmmyyyy.slice(2, 4) + ddmmyyyy.slice(0, 2);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function addTo(map, key, value) {
  const set = map.get(key);
  if (set) set.add(value);
  else map.set(key, new Set([value]));
}

async function feedFiles(dir) {
  const names = (await readdir(dir)).sort();
  return (type, optional = false) => {
    const matches = names.filter((n) => new RegExp(`^RJFAF\\d+\\.?${type}(\\.txt)?$`, 'i').test(n));
    if (!matches.length && !optional) throw new Error(`No RJFAF*${type} file in ${dir}`);
    return matches.length ? path.join(dir, matches.at(-1)) : null;
  };
}

async function readLines(file) {
  if (!file) return [];
  return (await readFile(file, 'latin1')).split(/\r?\n/).filter((l) => l && !l.startsWith('/'));
}

// readline takes several times longer than this on the 247 MB flow file.
async function forEachLine(file, onLine) {
  let rest = '';
  for await (const chunk of createReadStream(file, { encoding: 'latin1', highWaterMark: 1 << 22 })) {
    const text = rest + chunk;
    let from = 0;
    for (let nl = text.indexOf('\n'); nl !== -1; nl = text.indexOf('\n', from)) {
      onLine(text, from);
      from = nl + 1;
    }
    rest = text.slice(from);
  }
  if (rest) onLine(rest, 0);
}

function parseLocations(lines, on, valid) {
  const locations = new Map();
  const nlcByCrs = new Map();
  const members = [];
  const groupEnd = new Map();
  for (const l of lines) {
    const type = l.slice(0, 2);
    if (type === 'RL') {
      if (!valid(l.slice(9, 17), l.slice(17, 25))) continue;
      const nlc = l.slice(36, 40);
      const crs = l.slice(56, 59).trim();
      locations.set(nlc, { nlc, crs, name: l.slice(40, 56).trim() });
      if (crs && (!nlcByCrs.has(crs) || nlc < nlcByCrs.get(crs))) nlcByCrs.set(crs, nlc);
    } else if (type === 'RG') {
      if (valid(l.slice(9, 17), l.slice(17, 25))) groupEnd.set(l.slice(4, 8), isoDate(l.slice(9, 17)));
    } else if (type === 'RM') {
      members.push({ group: l.slice(4, 8), end: isoDate(l.slice(9, 17)), member: l.slice(19, 23) });
    }
  }
  // RM records have no start date: each belongs to the RG record that has the same end date.
  const groupsOf = new Map();
  for (const m of members) if (m.end >= on && groupEnd.get(m.group) === m.end) addTo(groupsOf, m.member, m.group);
  return { locations, nlcByCrs, groupsOf };
}

function parseTicketTypes(ttyLines, tvlLines, valid) {
  const validity = new Map();
  for (const l of tvlLines) {
    if (!valid(l.slice(2, 10), l.slice(10, 18))) continue;
    validity.set(l.slice(0, 2), {
      returnDays: Number(l.slice(42, 44)),
      returnMonths: Number(l.slice(44, 46)),
      outDays: Number(l.slice(38, 40)),
      outMonths: Number(l.slice(40, 42)),
      boj: { out: l[52] === 'Y', ret: l[53] === 'Y' },
    });
  }
  const ticketTypes = new Map();
  for (const l of ttyLines) {
    const code = l.slice(1, 4);
    const product = PRODUCTS.get(code);
    if (!product || !valid(l.slice(4, 12), l.slice(12, 20))) continue;
    const type = l[44];
    // Standard class, single or return, not promotional, exactly one adult, no compulsory reservation.
    const ordinary =
      l[43] === '2' && (type === 'S' || type === 'R') && l[45] === 'S' && l.slice(54, 60) === '001001' && l[98] === 'N';
    if (!ordinary) continue;
    const v = validity.get(l.slice(75, 77));
    if (!v) throw new Error(`Ticket type ${code} uses unknown validity code ${l.slice(75, 77)}`);
    ticketTypes.set(code, {
      code,
      name: product.name,
      description: l.slice(28, 43).trim(),
      type,
      travelcard: product.travelcard,
      validity: l.slice(75, 77),
      // Railcard discounts are looked up by this category in the DIS file (TICK-P09-08)
      discountCategory: l.slice(111, 113),
      dayOnly: type === 'S' ? v.outDays <= 1 && !v.outMonths : v.returnDays <= 1 && !v.returnMonths,
      boj: { out: v.boj.out, ret: type === 'R' && v.boj.ret },
    });
  }
  return ticketTypes;
}

/**
 * Loads the adult standard-class walk-up fares between the given stations, as valid on `date` (YYYY-MM-DD).
 * Zone NLCs (Travelcards and U-zones) are always loaded; any other NLC to be queried by number goes in `extraNlcs`.
 */
export async function loadFares({ dir, date, crsCodes, extraNlcs = [], railcards = [] }) {
  const on = date.replaceAll('-', '');
  if (!/^\d{8}$/.test(on)) throw new Error(`Bad date ${date}`);
  const valid = (end, start) => isoDate(start) <= on && on <= isoDate(end);
  const file = await feedFiles(dir);

  const { locations, nlcByCrs, groupsOf } = parseLocations(await readLines(file('LOC')), on, valid);
  const ticketTypes = parseTicketTypes(await readLines(file('TTY')), await readLines(file('TVL')), valid);
  const clustersOf = new Map();
  for (const l of await readLines(file('FSC'))) {
    if (valid(l.slice(9, 17), l.slice(17, 25))) addTo(clustersOf, l.slice(5, 9), l.slice(1, 5));
  }
  const discounts = railcards.length
    ? parseRailcardDiscounts(await readLines(file('RLC', true)), await readLines(file('DIS', true)), valid, railcards)
    : new Map();
  const tocs = new Map();
  for (const l of await readLines(file('TOC', true))) {
    if (l[0] === 'F') tocs.set(l.slice(1, 4), { atoc: l.slice(4, 6).trim(), name: l.slice(6).trim() });
  }

  const isZone = (nlc) => /\bZONE/.test(locations.get(nlc)?.name ?? '') && /^\d/.test(nlc);
  // Real station groups have numeric NLCs. The rest are rail + bus or attraction add-ons that merely list the railhead.
  const isStationGroup = (nlc) => /^\d/.test(nlc) && !/\bZONE|\bBUS\b|\bPUB\b|AIRPORT/.test(locations.get(nlc)?.name ?? '');

  const unknown = [];
  const wanted = new Set(extraNlcs);
  for (const nlc of locations.keys()) if (isZone(nlc)) wanted.add(nlc);
  for (const crs of crsCodes) {
    const nlc = nlcByCrs.get(crs);
    if (!nlc) {
      unknown.push(crs);
      continue;
    }
    wanted.add(nlc);
    for (const g of groupsOf.get(nlc) ?? []) if (isStationGroup(g)) wanted.add(g);
  }
  wanted.add(LONDON_TERMINALS).add(LONDON_THAMESLINK).add(ST_PANCRAS).add(LONDON_BRIDGE);
  const pricedUnder = new Set(wanted);
  for (const nlc of wanted) for (const c of clustersOf.get(nlc) ?? []) pricedUnder.add(c);

  // RF records (flows) all come before the RT records (their fares).
  const flows = new Map();
  let fareRecords = 0;
  await forEachLine(file('FFL'), (s, i) => {
    const kind = s[i + 1];
    if (s[i] !== 'R') return;
    if (kind === 'T') {
      const flow = flows.get(s.slice(i + 2, i + 9));
      if (!flow) return;
      const ticket = s.slice(i + 9, i + 12);
      if (!ticketTypes.has(ticket)) return;
      const pence = Number(s.slice(i + 12, i + 20));
      if (!(pence > 0 && pence < PLACEHOLDER_PENCE)) return;
      flow.fares.push({ ticket, pence, restriction: s.slice(i + 20, i + 22).trim() });
      fareRecords++;
    } else if (kind === 'F') {
      const o = s.slice(i + 2, i + 6);
      if (!pricedUnder.has(o)) return;
      const d = s.slice(i + 6, i + 10);
      if (!pricedUnder.has(d)) return;
      // Status 000 is the adult public flow.
      if (s.slice(i + 15, i + 18) !== '000' || !valid(s.slice(i + 20, i + 28), s.slice(i + 28, i + 36))) return;
      // Copy each field, so a kept flow does not pin the 4 MB chunk it was sliced from.
      const copy = (a, b) => Buffer.from(s.slice(i + a, i + b), 'latin1').toString('latin1');
      const id = copy(42, 49);
      flows.set(id, { id, o: copy(2, 6), d: copy(6, 10), route: copy(10, 15), reversible: s[i + 19] === 'R', toc: copy(36, 39), fares: [] });
    }
  });
  const flowsByPair = new Map();
  for (const flow of flows.values()) {
    // Information-only, season-only, Advance-only and test flows do not hide a cluster's ordinary fares.
    if (!flow.fares.length) continue;
    for (const f of flow.fares) f.restriction = Buffer.from(f.restriction, 'latin1').toString('latin1');
    addTo(flowsByPair, flow.o + flow.d, flow);
    if (flow.reversible && flow.o !== flow.d) addTo(flowsByPair, flow.d + flow.o, flow);
  }
  flows.clear();

  const overrides = new Map(); // 'ooooDDDD' -> Map('route|ticket' -> record)
  const railcardOverrides = new Map(); // 'ooooDDDD|route|ticket|railcard' -> pence (Infinity: not sold with that railcard)
  for (const type of ['NDF', 'NFO']) {
    for (const l of await readLines(file(type, true))) {
      const ticket = l.slice(17, 20);
      if (l[0] === 'R' && railcards.includes(l.slice(14, 17)) && ticketTypes.has(ticket) && valid(l.slice(21, 29), l.slice(29, 37))) {
        const pence = Number(l.slice(46, 54));
        railcardOverrides.set(`${l.slice(1, 9)}|${l.slice(9, 14)}|${ticket}|${l.slice(14, 17)}`,
          l[45] === 'Y' || !(pence > 0 && pence < PLACEHOLDER_PENCE) ? Infinity : pence);
        continue;
      }
      if (l[0] !== 'R' || l.slice(14, 17).trim() || !ticketTypes.has(ticket)) continue;
      if (!pricedUnder.has(l.slice(1, 5)) || !pricedUnder.has(l.slice(5, 9))) continue;
      // Composite N records repeat the flow file and can be ignored.
      if (!valid(l.slice(21, 29), l.slice(29, 37)) || l[64] === 'N') continue;
      const pair = l.slice(1, 9);
      if (!overrides.has(pair)) overrides.set(pair, new Map());
      const route = l.slice(9, 14);
      overrides.get(pair).set(`${route}|${ticket}`, {
        route,
        ticket,
        // Suppress marker Y deletes the record, as a 99999999 adult fare does.
        pence: l[45] === 'Y' ? Infinity : Number(l.slice(46, 54)),
        restriction: l.slice(62, 64).trim(),
      });
    }
  }

  const resolve = (code) => {
    const nlc = nlcByCrs.get(code) ?? (locations.has(code) ? code : null);
    if (!nlc) throw new Error(`Unknown station or NLC ${code}`);
    if (!wanted.has(nlc)) throw new Error(`${code} was not in crsCodes or extraNlcs when the fares were loaded`);
    return nlc;
  };
  const basesOf = (nlc, byNlc) => (byNlc ? [nlc] : [nlc, ...[...(groupsOf.get(nlc) ?? [])].filter(isStationGroup).sort()]);

  // Fares for one NLC pair, applying cluster precedence per route and then the non-derivable records.
  function pairFares(o, d) {
    const bestByRoute = new Map();
    for (const oKey of [o, ...(clustersOf.get(o) ?? [])]) {
      for (const dKey of [d, ...(clustersOf.get(d) ?? [])]) {
        for (const flow of flowsByPair.get(oKey + dKey) ?? []) {
          // Station-station, then one end a cluster, then both; a flow in its own direction beats a reversed one.
          const rank = (oKey === o ? 0 : 2) + (dKey === d ? 0 : 2) + (flow.o === oKey && flow.d === dKey ? 0 : 1);
          const best = bestByRoute.get(flow.route);
          if (!best || rank < best.rank) bestByRoute.set(flow.route, { rank, flows: [flow] });
          else if (rank === best.rank) best.flows.push(flow);
        }
      }
    }
    const fares = new Map();
    for (const { flows: best } of bestByRoute.values()) {
      for (const flow of best) {
        for (const f of flow.fares) {
          const key = `${flow.route}|${f.ticket}`;
          const seen = fares.get(key);
          if (!seen || f.pence < seen.pence) fares.set(key, { ...f, route: flow.route, toc: flow.toc, flowId: flow.id });
        }
      }
    }
    for (const [key, r] of overrides.get(o + d) ?? []) {
      if (r.pence > 0 && r.pence < PLACEHOLDER_PENCE) fares.set(key, { ...r, toc: fares.get(key)?.toc ?? '', flowId: null });
      else fares.delete(key);
    }
    return fares.values();
  }

  // "London Terminals" does not mean the same termini from everywhere. St Pancras, City Thameslink, Blackfriars and London
  // Bridge are in both 1072 and 4452; a terminals ticket does not cover crossing the core. The feed has no terminal map, but
  // stations south of the Thames price St Pancras itself on route 00208 ("not Underground"); of the rest, those north of it
  // price London Bridge that way or have fares set by GTR's Thameslink (FCC) to 4452.
  const sideCache = new Map();
  function thameslinkSide(nlc) {
    if (!sideCache.has(nlc)) {
      const keys = basesOf(nlc, false).flatMap((n) => [n, ...(clustersOf.get(n) ?? [])]);
      const linked = (target, test) =>
        [target, ...(clustersOf.get(target) ?? [])].some((t) =>
          keys.some((k) => [...(flowsByPair.get(k + t) ?? []), ...(flowsByPair.get(t + k) ?? [])].some(test)));
      const acrossCore = (f) => f.route === NOT_UNDERGROUND;
      const south = linked(ST_PANCRAS, acrossCore);
      const north = linked(LONDON_BRIDGE, acrossCore) || linked(LONDON_THAMESLINK, (f) => f.toc === 'FCC');
      sideCache.set(nlc, south ? 'south' : north ? 'north' : null);
    }
    return sideCache.get(nlc);
  }
  function terminalsCover(terminal, other) {
    if (!groupsOf.get(terminal)?.has(LONDON_THAMESLINK)) return true;
    const side = thameslinkSide(other);
    return !side || (side === 'north') === (terminal === ST_PANCRAS);
  }

  return {
    ticketTypes,
    /** Railcard codes whose discounts were loaded (from `railcards`). */
    railcards: [...discounts.keys()],
    /**
     * Whether a fare can be bought with a railcard: { pct } off, { pence } for an explicit railcard fare, null when the
     * railcard is not valid on it, undefined when that railcard was not loaded.
     */
    railcardDiscount(fare, code) {
      if (!discounts.has(code)) return undefined;
      const explicit = railcardOverrides.get(`${fare.oNlc}${fare.dNlc}|${fare.route}|${fare.ticket}|${code}`);
      if (explicit !== undefined) return explicit === Infinity ? null : { pence: explicit };
      const pct = discounts.get(code).get(ticketTypes.get(fare.ticket)?.discountCategory);
      return pct == null ? null : { pct };
    },
    tocs,
    stats: { fareRecords, unknownCrs: unknown.sort() },
    nlcOf: (crs) => nlcByCrs.get(crs) ?? null,
    nameOf: (code) => locations.get(nlcByCrs.get(code) ?? code)?.name ?? null,
    /** Cheapest first. `dest` replaces dCrs (for example '0790' to price the same journey to Zone U12). */
    fares(oCrs, dCrs, { dest } = {}) {
      const dCode = dest ?? dCrs;
      const o = resolve(oCrs);
      const d = resolve(dCode);
      const toTravelcard = dCode === d && isZone(d);
      const out = [];
      for (const oNlc of basesOf(o, oCrs === o)) {
        if (oNlc === LONDON_TERMINALS && oNlc !== o && !terminalsCover(o, d)) continue;
        for (const dNlc of basesOf(d, dCode === d)) {
          if (dNlc === LONDON_TERMINALS && dNlc !== d && !terminalsCover(d, o)) continue;
          if (oNlc === dNlc) continue;
          for (const f of pairFares(oNlc, dNlc)) {
            const t = ticketTypes.get(f.ticket);
            if (t.travelcard && !toTravelcard) continue;
            out.push({
              ticket: f.ticket,
              name: t.name,
              type: t.type,
              dayOnly: t.dayOnly,
              pence: f.pence,
              restriction: f.restriction,
              route: f.route,
              toc: f.toc,
              oNlc,
              dNlc,
              boj: { ...t.boj },
              flowId: f.flowId,
            });
          }
        }
      }
      return out.sort(
        (a, b) => a.pence - b.pence || compare(a.ticket, b.ticket) || compare(a.route, b.route) || compare(a.oNlc + a.dNlc, b.oNlc + b.dNlc),
      );
    },
  };
}
