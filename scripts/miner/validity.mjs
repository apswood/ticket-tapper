/**
 * Ticket time-restriction and route validity for one train leg (see CONTRACT.md).
 *
 * Everything here errs towards "not valid": a wrong `ok: false` only hides an anomaly, a wrong `ok: true`
 * sends a passenger onto a train their ticket does not cover.
 *
 * RST (RSPS5045 restrictions)
 * - TR rows are always bars (inclusive at both ends). The header's P/N type only says whether the train list (SR) is
 *   positive (easements / permitted trains) or negative (barred trains); B1 is type P yet its rows are the barred times.
 * - Blank location: D applies where the passenger boards, A where they alight. Rows for named stations add to blank
 *   rows; they are never read as replacing them, even where that was probably meant (B1 and the Cowes ferries).
 * - A at a station: barred if the train arrives there in the window at any call after boarding, including calls beyond
 *   where the passenger alights ("trains arriving London before...").
 * - D at a station: barred if the train leaves there in the window while the passenger is aboard. Departures BEFORE
 *   boarding also count at London terminals ("not departing London 1600-1900"), and elsewhere unless the boarding
 *   station has a rule of its own (blank or named), which then governs.
 * - V: barred if the train calls there in the window, or may pass it while the window is open.
 * - Positive train lists are not used as easements: UIDs are reused between timetables and SQ records qualify them by
 *   station. SQ records are likewise not used to relax negative lists. TRAIN_TYPE (all / InterCity / not InterCity) is
 *   ignored, so such rows bar every train.
 *
 * Routes (RTE + RSPS5047 RGK)
 * - The leg's end stations count as part of the route.
 * - Trains pass stations without calling, so via / not-via uses the passing points in Train.path when present, and
 *   otherwise the RGD station distances. A required place is met
 *   by a call, or if avoiding it between two calls would be a big detour. An excluded place fails on a call, or if going
 *   through it between two calls would be no big detour.
 * - The TOCs allowed are the RGK 'T' list narrowed to operators named in the route description, because RGK also lists
 *   diversion and connection operators (AVANTI ONLY = GC,VT) and omits others (LNER TRAINS ONLY does not exclude LD).
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/** Sub-station codes in the raw files -> the public CRS used in Train.calls. */
const CRS_ALIAS = {
  SPX: 'STP', SPL: 'STP', PDX: 'PAD', LSX: 'LST', ABX: 'ABW', FDX: 'ZFD', WHX: 'ZLW', HII: 'HHY', BLU: 'BLY',
  RDZ: 'RDG', TAH: 'TAM', LIF: 'LTV', WPH: 'WOP', LVL: 'LIV', ALE: 'LPY', GCL: 'GLC', GQL: 'GLQ',
};
const publicCrs = (crs) => CRS_ALIAS[crs] || crs;

/** Operator names as they appear in route descriptions. Order matters: each match is removed before the next. */
const ROUTE_TOC_NAMES = [
  [/\b(LNR|WMR|WMT|LNWR)\b/g, ['LM']],
  [/\bAVANTI ?WEST ?COAST\b|\bAVANTI\b|\bAWC\b/g, ['VT']],
  [/\bGN ?& ?TL\b|\bTLGN\b|\bGTNRTHRN ?& ?THMLINK\b|\bGN TLINK\b/g, ['GN', 'TL']],
  [/\bTHAMESLINK\b|\bTLINK\b/g, ['TL']],
  [/\bGATWICK EXP(RESS)?\b|\bGATWKEXP\b|\bGAT EX\b|\bGEX\b/g, ['GX']],
  [/\bHEATHROW EXP(RESS)?\b|\bHEX\b/g, ['HX']],
  [/\bSOUTHERN\b|\bSN\b/g, ['SN']],
  [/\bS\.? ?W\.? RAILWAY\b|\bSWR\b/g, ['SW']],
  [/\bSE SERVICES\b/g, ['SE']],
  [/\bEMR\b/g, ['EM']],
  [/\bLNER\b/g, ['GR']],
  [/\bELIZABETH LINE\b/g, ['XR']],
  [/\bGWR\b/g, ['GW']],
  [/\bGREATER ANG\b|\bGRT ?ANG\b|\bGRTANG\b|\bAGA\b/g, ['LE']],
  [/\bC2C\b/g, ['CC']],
  [/\bCHILTERN\b|\bCHLTRN\b/g, ['CH']],
  [/\bXC\b|\bCROSS CNTRY\b/g, ['XC']],
  [/\bTFW\b/g, ['AW']],
  [/\bTPE\b/g, ['TP']],
  [/\bNORTHERN\b|\bNTHN\b|\bNRTHN\b/g, ['NT']],
  [/\bSCOTRAIL\b/g, ['SR']],
  [/\bLUMO ?ST?G?\b/g, ['LF']],
  [/\bLUMO\b|\bECTL\b/g, ['LD']],
  [/\bGRAND CTRL\b|\bGC\b/g, ['GC']],
  [/\bHULL ?TRA?I?NS\b|\bHULTRNS\b|\bHT\b/g, ['HT']],
];
/** Descriptions that put no condition on a through train ('.' is 01000, the blank route on travelcards). */
const UNCONDITIONAL_ROUTE = /^\.$|^(AP )?ANY PERMITTED$|^ANY TRAIN$|^RAIL ONLY$|^DIRECT$/;

const VIA_DETOUR = { factor: 1.5, miles: 5 }; // avoiding the place must cost more than this to prove the train used it
const NOT_VIA_DETOUR = { factor: 1.5, miles: 5 }; // going through it must cost more than this to prove it did not

async function readLines(dir, suffix, optional = false) {
  const names = (await readdir(dir)).filter((n) => n.toUpperCase().endsWith(`${suffix}.TXT`)).sort();
  if (!names.length) {
    if (optional) return [];
    throw new Error(`validity: no *${suffix}.txt in ${dir}`);
  }
  const text = await readFile(path.join(dir, names[names.length - 1]), 'latin1');
  return text.split(/\r?\n/).filter((l) => l && !l.startsWith('/'));
}

const hhmm = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(2, 4));
const clock = (m) => {
  const t = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
const ddmmyyyy = (s) => s.slice(4, 8) + s.slice(2, 4) + s.slice(0, 2);
const pushTo = (map, key, value) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

function inWindow(minutes, row) {
  if (minutes === null || minutes === undefined) return false;
  const t = ((minutes % 1440) + 1440) % 1440;
  const from = row.from === 1 ? 0 : row.from; // 0001-2359 is the file's "all day"
  return from <= row.to ? t >= from && t <= row.to : t >= from || t <= row.to;
}

/** Does header wording describe a limit that should have produced rows? */
function textImpliesLimit(text) {
  const t = text.toUpperCase().trim();
  if (!t || /^(VALID )?(AT |BY |ON )?ANY ?(TIME|TRAIN)S?\.?$/.test(t)) return false;
  return /\d{3,4}|NOT VALID|INVALID|RESTRICT|PEAK|CERTAIN|ONLY|BARRED|NO (DEP|ARR)/.test(t);
}

function parseRestrictions(lines, date) {
  const ymd = date.replaceAll('-', '');
  const mmdd = ymd.slice(4);
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const inBand = (from, to, days) =>
    (from <= to ? mmdd >= from && mmdd <= to : mmdd >= from || mmdd <= to) && days[weekday] === 'Y';

  let marker = null;
  for (const l of lines) {
    if (l.startsWith('RRD') && ymd >= ddmmyyyy(l.slice(4, 12)) && ymd <= ddmmyyyy(l.slice(12, 20))) marker = l[3];
  }
  if (!marker) throw new Error(`validity: ${date} is outside the RST current and future periods`);

  const headers = new Map();
  const headerBands = new Map(); // code -> boolean[]
  const rowBands = new Map(); // code+seq+dir -> boolean[]
  const rowTocs = new Map();
  const rows = new Map(); // code+dir -> row[]
  const trainBands = new Map(); // code+uid+dir -> boolean[]
  const trains = new Map(); // code+dir -> uid[]
  const calendars = new Map(); // ticket -> { route, open }[]

  for (const l of lines) {
    if (l[3] !== marker) continue;
    const code = l.slice(4, 6);
    switch (l.slice(1, 3)) {
      case 'RH':
        headers.set(code, {
          code, name: l.slice(6, 36).trim(), out: l.slice(36, 86).trim(), ret: l.slice(86, 136).trim(),
          typeOut: l[136], typeRet: l[137],
        });
        break;
      case 'HD': pushTo(headerBands, code, inBand(l.slice(6, 10), l.slice(10, 14), l.slice(14, 21))); break;
      case 'TD': pushTo(rowBands, l.slice(4, 11), inBand(l.slice(11, 15), l.slice(15, 19), l.slice(19, 26))); break;
      case 'TT': pushTo(rowTocs, l.slice(4, 11), l.slice(11, 13)); break;
      case 'TR':
        pushTo(rows, code + l[10], {
          key: l.slice(4, 11), from: hhmm(l.slice(11, 15)), to: hhmm(l.slice(15, 19)), kind: l[19],
          loc: publicCrs(l.slice(20, 23).trim()), tocs: null,
        });
        break;
      case 'SR': pushTo(trains, code + l[12], l.slice(6, 12)); break;
      case 'SD': pushTo(trainBands, l.slice(4, 13), inBand(l.slice(13, 17), l.slice(17, 21), l.slice(21, 28))); break;
      case 'CA':
        pushTo(calendars, l.slice(4, 7), {
          route: l.slice(8, 13).trim(), open: inBand(l.slice(14, 18), l.slice(18, 22), l.slice(22, 29)),
        });
        break;
      default: break; // RR / RC: railcards; SQ: see header; EC, SP, SE: staff travel
    }
  }

  const applies = (bands) => !bands || bands.some(Boolean);
  const side = (code, dir) => {
    const all = rows.get(code + dir) || [];
    const active = all.filter((r) => applies(rowBands.get(r.key)));
    for (const r of active) r.tocs = rowTocs.get(r.key) || null;
    const uids = trains.get(code + dir) || [];
    return {
      active, rowCount: all.length, trainCount: uids.length,
      trains: new Set(uids.filter((uid) => applies(trainBands.get(code + uid + dir)))),
    };
  };
  const codes = new Map();
  for (const [code, h] of headers) {
    codes.set(code, { ...h, applies: applies(headerBands.get(code)), O: side(code, 'O'), R: side(code, 'R') });
  }
  return { codes, calendars };
}

function parseRoutes(rteLines, rgkLines, rgsLines, date) {
  const ymd = date.replaceAll('-', '');
  const routes = new Map();
  const locations = [];
  for (const l of rteLines) {
    const code = l.slice(2, 7);
    if (ymd > ddmmyyyy(l.slice(7, 15))) continue;
    if (l.startsWith('RR')) {
      if (ymd < ddmmyyyy(l.slice(15, 23))) continue;
      routes.set(code, {
        code, name: l.slice(31, 47).trim(), known: false, london: null,
        all: [], any: [], not: [], tocs: [], notTocs: [], modes: [], notModes: [],
      });
    } else if (l.startsWith('RL')) {
      locations.push({ code, crs: publicCrs(l.slice(22, 25).trim()), flag: l[25] });
    }
  }
  const groupOf = new Map();
  const members = new Map();
  for (const l of rgsLines) {
    const f = l.split(',');
    if (f[5]) { groupOf.set(f[0], f[5]); pushTo(members, f[5], f[0]); }
  }
  const place = (crs, grouped) =>
    (grouped === 'Y' && members.get(groupOf.get(crs))) || [publicCrs(crs)];
  for (const l of rgkLines) {
    const [code, record, a, crs, grouped, mode, toc] = l.split(',');
    const r = routes.get(code);
    if (!r) continue;
    r.known = true;
    if (record === 'L') r.london = a;
    else if (a === 'A') r.all.push(place(crs, grouped));
    else if (a === 'I') r.any.push(...place(crs, grouped));
    else if (a === 'E') r.not.push(...place(crs, grouped));
    else if (a === 'T') r.tocs.push(toc);
    else if (a === 'X') r.notTocs.push(toc);
    else if (a === 'L') r.modes.push(Number(mode));
    else if (a === 'N') r.notModes.push(Number(mode));
  }
  // RTE locations: exclusions always count; inclusions only when RGK has none (RTE does not say any-of or all-of).
  for (const { code, crs, flag } of locations) {
    const r = routes.get(code);
    if (!r || !crs) continue;
    if (flag === 'E') { if (!r.not.includes(crs)) r.not.push(crs); }
    else if (!r.known) r.all.push([crs]);
  }
  for (const r of routes.values()) Object.assign(r, operatorsOf(r));
  return routes;
}

/** Which TOCs may be used: { allowed: string[]|null, operatorProblem: string|null } */
function operatorsOf(r) {
  let rest = r.name.toUpperCase();
  const named = new Set();
  const barred = new Set();
  for (const [re, tocs] of ROUTE_TOC_NAMES) {
    rest = rest.replace(re, (...args) => {
      const offset = args.findLast((x) => typeof x === 'number');
      for (const t of tocs) (/\bNOT $/.test(rest.slice(0, offset)) ? barred : named).add(t);
      return '#';
    });
  }
  const notTocs = [...new Set([...r.notTocs, ...barred])];
  if (named.size) {
    const allowed = [...named].filter((t) => !r.tocs.length || r.tocs.includes(t)).sort();
    return { notTocs, allowed, operatorProblem: allowed.length ? null : 'description and RGK operators disagree' };
  }
  if (r.tocs.length) return { notTocs, allowed: [...new Set(r.tocs)].sort(), operatorProblem: null };
  const only = /\bONLY\b/.test(rest) && !UNCONDITIONAL_ROUTE.test(r.name);
  return { notTocs, allowed: null, operatorProblem: only ? 'operator-only route with no known operator' : null };
}

/** Shortest rail distances over the RGD adjacent-station list. */
function buildDistances(rgdLines) {
  const graph = new Map();
  for (const l of rgdLines) {
    const [a, b, miles] = l.split(',');
    const d = Number(miles);
    if (!b || !Number.isFinite(d)) continue;
    pushTo(graph, publicCrs(a), [publicCrs(b), d]);
    pushTo(graph, publicCrs(b), [publicCrs(a), d]);
  }
  const cache = new Map();
  function from(source, avoid = '') {
    const key = `${source}/${avoid}`;
    if (cache.has(key)) return cache.get(key);
    const dist = new Map([[source, 0]]);
    const done = new Set();
    const heap = [[0, source]];
    const swap = (i, j) => { [heap[i], heap[j]] = [heap[j], heap[i]]; };
    while (heap.length) {
      const [d, u] = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
          if (m === i) break;
          swap(i, m);
          i = m;
        }
      }
      if (done.has(u)) continue;
      done.add(u);
      for (const [v, w] of graph.get(u) || []) {
        if (v === avoid || d + w >= (dist.get(v) ?? Infinity)) continue;
        dist.set(v, d + w);
        heap.push([d + w, v]);
        for (let i = heap.length - 1; i > 0;) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= heap[i][0]) break;
          swap(i, p);
          i = p;
        }
      }
    }
    cache.set(key, dist);
    return dist;
  }
  const limit = (base, { factor, miles }) => base * factor + miles;
  return {
    has: (crs) => graph.has(crs),
    /** Must a train running a -> b without stopping go through x? */
    mustPass(a, b, x) {
      if (!graph.has(a) || !graph.has(b) || !graph.has(x)) return false;
      const base = from(a).get(b);
      return base !== undefined && (from(a, x).get(b) ?? Infinity) > limit(base, VIA_DETOUR);
    },
    /** Could it? True when the graph cannot say. */
    mayPass(a, b, x) {
      if (!graph.has(x)) return false; // not on the railway graph (hoverport, bus stop): only a call counts
      const base = from(a).get(b);
      if (base === undefined) return true;
      const viaX = from(x);
      return (viaX.get(a) ?? Infinity) + (viaX.get(b) ?? Infinity) <= limit(base, NOT_VIA_DETOUR);
    },
  };
}

export async function loadValidity({ dirFares, dirRouteing, date }) {
  const [rst, rte, rgk, rgs, rgc, rgd] = await Promise.all([
    readLines(dirFares, 'RST'), readLines(dirFares, 'RTE'), readLines(dirRouteing, 'RGK'),
    readLines(dirRouteing, 'RGS', true), readLines(dirRouteing, 'RGC'), readLines(dirRouteing, 'RGD', true),
  ]);
  const { codes, calendars } = parseRestrictions(rst, date);
  const routes = parseRoutes(rte, rgk, rgs, date);
  const distances = buildDistances(rgd);
  const londonTerminals = new Set(rgc.map((l) => l.split(',')).filter((f) => f[1] === 'Y').map((f) => f[0]));

  const yes = (reason) => ({ ok: true, reason });
  const no = (reason) => ({ ok: false, reason });
  // Could not be judged from the data. Never offered as a saving, but still counts when pricing the ordinary ticket.
  const unsure = (reason) => ({ ok: false, unsure: true, reason });
  const badLeg = (train, fromIdx, toIdx) =>
    !(train?.calls && fromIdx >= 0 && toIdx > fromIdx && toIdx < train.calls.length);

  function barredBy(row, side, train, fromIdx, toIdx) {
    const { calls } = train;
    if (row.kind === 'V') {
      if (!row.loc) return 'VIA rule without a station';
      for (let i = fromIdx; i <= toIdx; i++) {
        const c = calls[i];
        if (c.crs === row.loc && (inWindow(c.arr, row) || inWindow(c.dep, row))) return `via ${row.loc}`;
        const next = calls[i + 1];
        if (i === toIdx || c.crs === row.loc || next.crs === row.loc) continue;
        if (!distances.mayPass(c.crs, next.crs, row.loc)) continue;
        for (let t = c.dep ?? c.arr; t <= (next.arr ?? next.dep); t++) if (inWindow(t, row)) return `may pass ${row.loc}`;
      }
      return null;
    }
    if (row.kind === 'A') {
      for (let i = fromIdx + 1; i < calls.length; i++) {
        const time = calls[i].arr ?? calls[i].dep;
        if ((row.loc ? calls[i].crs === row.loc : i === toIdx) && inWindow(time, row)) return `arrives ${calls[i].crs} ${clock(time)}`;
      }
      return null;
    }
    if (row.kind !== 'D') return `unknown rule type ${row.kind}`;
    const boarding = calls[fromIdx].crs;
    const ownRule = side.active.some((r) =>
      r.kind === 'D' && (!r.loc || r.loc === boarding) && (!r.tocs || r.tocs.includes(train.toc)));
    for (let i = 0; i < toIdx; i++) {
      const time = calls[i].dep ?? calls[i].arr;
      if (!(row.loc ? calls[i].crs === row.loc : i === fromIdx) || !inWindow(time, row)) continue;
      if (i < fromIdx && ownRule && !londonTerminals.has(row.loc)) continue;
      return `departs ${calls[i].crs} ${clock(time)}`;
    }
    return null;
  }

  function ticketValid({ restriction, ticket, route, direction, train, fromIdx, toIdx }) {
    if (badLeg(train, fromIdx, toIdx)) return no('bad leg');
    if (direction !== 'O' && direction !== 'R') return no(`unknown direction ${direction}`);
    const calendar = (calendars.get(ticket) || []).filter((c) => !c.route || !route || c.route === route);
    if (calendar.length && !calendar.some((c) => c.open)) return no(`${ticket} is not available on ${date}`);

    const code = (restriction || '').trim();
    if (!code) return yes('no time restriction');
    const r = codes.get(code);
    if (!r) return unsure(`unknown restriction ${code}`);
    if (/^PAYG/.test(r.name)) return no(`${code} is for pay as you go`);
    if (/(TRAIN|TIME)S? SHOWN|BOOKED SERVICE/i.test(r.out)) return no(`${code} needs a booked train`);
    if (!r.applies) return yes(`${code} does not apply on ${date}`);
    const side = r[direction];
    const text = direction === 'O' ? r.out : r.ret;
    const positive = (direction === 'O' ? r.typeOut : r.typeRet) === 'P';

    if (side.trainCount) {
      if (!train.uid) return unsure(`${code} lists trains and this one has no UID`);
      if (positive && !side.rowCount) return unsure(`${code} is valid only on listed trains (not evaluated)`);
      if (!positive && side.trains.has(train.uid)) return no(`${code} bars train ${train.uid}`);
    }
    if (!side.rowCount && !side.trainCount && textImpliesLimit(text)) {
      return unsure(`${code} has no machine-readable rules for "${text}"`);
    }
    for (const row of side.active) {
      if (row.tocs && train.toc && !row.tocs.includes(train.toc)) continue;
      const why = barredBy(row, side, train, fromIdx, toIdx);
      if (why) return no(`${code} barred ${clock(row.from)}-${clock(row.to)}: ${why}`);
    }
    // Rules at some London terminals but none of any kind at the ones this train uses: the file does not cover it.
    // (Per-kind would be too strict: C4 bars 1600-1900 departures at PAD only, and lists EUS/STP for arrivals.)
    const londonRules = side.active.filter((x) => londonTerminals.has(x.loc));
    if (londonRules.length && side.active.every((x) => x.loc)) {
      const used = train.calls.slice(fromIdx, toIdx + 1).map((c) => c.crs).filter((c) => londonTerminals.has(c));
      if (used.length && !londonRules.some((x) => used.includes(x.loc))) return unsure(`${code} has no rule for ${used.join('/')}`);
    }
    return yes(`valid under ${code}`);
  }

  function routeValid({ route, train, fromIdx, toIdx }) {
    if (badLeg(train, fromIdx, toIdx)) return no('bad leg');
    const r = routes.get(route);
    if (!r) return unsure(`unknown route ${route}`);
    if (r.operatorProblem) return unsure(`${r.name}: ${r.operatorProblem}`);
    const legs = train.calls.slice(fromIdx, toIdx + 1).map((c) => c.crs);
    const hops = legs.slice(1).map((b, i) => [legs[i], b]);
    // The timetable's passing points settle it; the distance estimate is only for trains that come without them.
    const start = train.path ? train.path.indexOf(legs[0]) : -1;
    const end = start < 0 ? -1 : train.path.indexOf(legs.at(-1), start + 1);
    const ridden = end > start && start >= 0 ? new Set(train.path.slice(start, end + 1)) : null;
    const includes = (x) => legs.includes(x) || (ridden ? ridden.has(x) : hops.some(([a, b]) => distances.mustPass(a, b, x)));
    const callsLondon = legs.some((c) => londonTerminals.has(c));

    const operatorRule = Boolean(r.allowed || r.notTocs.length);
    if (operatorRule && !train.toc) return no(`${r.name}: train operator unknown`);
    if (r.allowed && !r.allowed.includes(train.toc)) return no(`${r.name}: ${train.toc} not allowed`);
    if (r.notTocs.includes(train.toc)) return no(`${r.name}: ${train.toc} excluded`);
    if (r.modes.length && !r.modes.every((m) => m === 0)) return no(`${r.name}: needs a non-rail leg`);
    if (r.notModes.includes(0)) return no(`${r.name}: not by train`);

    for (const x of r.not) {
      if (legs.includes(x)) return no(`${r.name}: calls at ${x}`);
      if (ridden ? ridden.has(x) : hops.some(([a, b]) => distances.mayPass(a, b, x))) return no(`${r.name}: may pass ${x}`);
    }
    for (const group of r.all) if (!group.some(includes)) return no(`${r.name}: not via ${group[0]}`);
    if (r.any.length && !r.any.some(includes) && !(r.london === '2' && callsLondon)) return no(`${r.name}: not via ${r.any.join('/')}`);
    if (r.london === '0' && callsLondon) return no(`${r.name}: calls in London`);
    if (r.london === '1' && !callsLondon) return no(`${r.name}: not via London`);

    if (UNCONDITIONAL_ROUTE.test(r.name)) return yes(r.name);
    // The description must be backed by data of the same kind, or we have not really tested it.
    const viaRule = r.all.length || r.any.length || r.london === '1';
    const notRule = r.not.length || r.notTocs.length || r.notModes.length || r.london === '0';
    if (/\bVIA\b/.test(r.name) && !/\bNOT VIA\b/.test(r.name) && !viaRule) return unsure(`${r.name}: no data for the via point`);
    if (/\bNOT\b/.test(r.name) && !notRule) return unsure(`${r.name}: no data for the exclusion`);
    if (!viaRule && !notRule && !operatorRule) return unsure(`${r.name}: no route data`);
    return yes(r.name);
  }

  return {
    ticketValid,
    routeValid,
    /** Must the shortest way from a to b pass x? (TICK-P09-06: a ticket to a station beyond x still covers a to x) */
    mustPass: (a, b, x) => distances.mustPass(a, b, x),
    routeInfo(code) {
      const r = routes.get(code);
      return r ? { code, name: r.name, tocsOnly: r.allowed, tocsNot: r.notTocs.length ? r.notTocs : null } : { code, name: '', tocsOnly: null, tocsNot: null };
    },
    restrictionInfo(code) {
      const r = codes.get(code);
      if (!r) return { code, name: '', out: '', ret: '' };
      // bars: the rules in force on this date, [kind (D depart, A arrive, V via), station, from, to (minutes), operators or null]
      const bars = (side) => side.active.map((x) => [x.kind, x.loc || '', x.from, x.to, x.tocs]);
      return {
        code, name: r.name, out: r.out, ret: r.ret, applies: r.applies,
        bars: { out: bars(r.O), ret: bars(r.R) }, trainRules: Boolean(r.O.trainCount || r.R.trainCount),
      };
    },
  };
}
