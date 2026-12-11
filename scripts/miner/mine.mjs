import { findOneChangeItineraries, journeyRouteValid } from './interchange.mjs';

// Core of the split-ticket / short-start miner (TICK-P07-01). Pure: takes a fare book, trains and validity rules and
// returns ranked rows, so tests can run it on small fakes. Every option is priced on ONE concrete train each way and
// compared with the cheapest ordinary ticket valid on those same trains, so nothing relies on a different departure.

export const WEEKDAY_WINDOWS = [
  // out / ret choose trains by when they leave their first app station; outBy / retBy are the latest the passenger can board
  // and still be in that pay as you go period (peak is 06:30-09:30 and 16:00-19:00)
  { id: 'Weekday Peak', out: [420, 539], ret: [1020, 1109], outBy: 569, retBy: 1139 },
  { id: 'Weekday Off-Peak', out: [600, 689], ret: [870, 929], outBy: 959, retBy: 959 },
  { id: 'Weekday Super Off-Peak', out: [780, 899], ret: [1170, 1290], outBy: 959, retBy: 1439 },
  { id: 'Peak Out, Evening Back', out: [420, 539], ret: [1140, 1290], outBy: 569, retBy: 1439, returnOnly: true },
  { id: 'Off-Peak Out, Peak Back', out: [600, 689], ret: [1020, 1109], outBy: 959, retBy: 1139, returnOnly: true },
];
export const WEEKEND_WINDOWS = [
  { id: 'Weekend', out: [540, 719], ret: [870, 1139], outBy: 1439, retBy: 1439 },
];
export const WINDOWS = [...WEEKDAY_WINDOWS, ...WEEKEND_WINDOWS];
// Rows open in the calculator with their own window (the calculator has the mixed-time days since TICK-P09-07)
export const CALCULATOR_WINDOW = {};
export const RETURN = 'Return (Same Day)';
export const SINGLE = 'Single (One-Way)';
const U12 = '0790';
const ZONES_1_6 = '0035'; // London Zones 1-6, the Day Travelcard destination
const EXTRA_TRIPS = 2; // TICK-P09-12: 'and two more Tube trips that day'
const MIN_SAVING = 10; // pence
const MAX_LEGS = 4;
const TIME_THRESHOLDS = [570, 600, 1141]; // 09:30, 10:00, 19:01

export const hhmm = (m) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const pounds = (p) => Math.round(p) / 100;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const callIdx = (train, crs) => train.calls.findIndex((c) => c.crs === crs);
const bothWays = (c) => c.pickUp && c.setDown;

function sampleEntries(list, [from, to]) {
  list.sort((a, b) => a.dep - b.dep || byText(a.train.uid, b.train.uid));
  const out = [];
  const seen = new Set();
  const add = (entry) => {
    if (entry && !seen.has(entry.train.uid)) {
      seen.add(entry.train.uid);
      out.push(entry.train);
    }
  };
  add(list[0]);
  for (const thr of TIME_THRESHOLDS) {
    if (thr > from && thr <= to) add(list.find((e) => e.dep >= thr));
  }
  add(list[list.length - 1]);
  return out;
}

/** Multiple examples per distinct operator + stopping pattern leaving `i` in the window (earliest, threshold crossings, latest). */
export function representativeTrains(trains, [from, to], anchor) {
  const groups = new Map();
  for (const t of trains) {
    const first = t.calls.find((c) => anchor.has(c.crs) && c.dep != null && c.pickUp);
    if (!first || first.dep < from || first.dep > to) continue;
    const key = `${t.toc}|${t.calls.map((c) => c.crs).join('.')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ train: t, dep: first.dep });
  }
  const picked = [];
  for (const [, list] of [...groups.entries()].sort((a, b) => byText(a[0], b[0]))) {
    picked.push(...sampleEntries(list, [from, to]));
  }
  return picked;
}

/** Return trains in [from, to] covering >= 2 anchor stations of `out` in reverse order, across all operators. */
export function matchReturnTrains(out, trains, [from, to], anchor) {
  const order = new Map(out.calls.map((c, i) => [c.crs, i]));
  const byToc = new Map();
  for (const t of trains) {
    const shared = t.calls.filter((c) => order.has(c.crs));
    const app = shared.filter((c) => anchor.has(c.crs));
    if (app.length < 2) continue;
    if (shared.some((c, k) => k && order.get(c.crs) >= order.get(shared[k - 1].crs))) continue;
    if (app[0].dep == null || app[0].dep < from || app[0].dep > to) continue;
    const score = app.length * 1000 + shared.length;
    const pattern = `${t.toc}|${t.calls.map((c) => c.crs).join('.')}`;
    if (!byToc.has(t.toc)) byToc.set(t.toc, new Map());
    const tocMap = byToc.get(t.toc);
    if (!tocMap.has(pattern)) tocMap.set(pattern, { pattern, appLen: app.length, score, stops: t.calls.length, entries: [] });
    tocMap.get(pattern).entries.push({ train: t, dep: app[0].dep });
  }
  const picked = [];
  for (const [, tocMap] of [...byToc.entries()].sort((a, b) => byText(a[0], b[0]))) {
    const patterns = [...tocMap.values()].sort(
      (a, b) => b.score - a.score || b.stops - a.stops || byText(a.pattern, b.pattern)
    );
    const chosen = [patterns[0]];
    for (const pat of chosen) picked.push(...sampleEntries(pat.entries, [from, to]));
  }
  return picked;
}

/** Return train of the same operator, in the return window, covering the most of the outward train's stations. */
export function matchReturnTrain(out, trains, range, anchor) {
  return matchReturnTrains(out, trains, range, anchor).find((t) => t.toc === out.toc) ?? null;
}

export function createFareMemo() {
  return { fares: new WeakMap(), ok: new WeakMap(), chains: new WeakMap() };
}

/**
 * Prices tickets for a passenger riding `out` from i to j (and `ret` back). `a`/`b` are the stations printed on the ticket,
 * which differ from the boarding/alighting stations for short-starts; the ticket must then be valid over both stretches.
 */
export function createPricer({ book, validity, out, ret, memo = null, extend = null }) {
  const cache = new Map();
  const singleCache = new Map();
  const retOnlyCache = new Map();
  const faresFor = (o, d) => {
    if (!memo) return book.fares(o, d);
    let bMap = memo.fares.get(book);
    if (!bMap) {
      bMap = new Map();
      memo.fares.set(book, bMap);
    }
    const k = `${o}|${d}`;
    if (!bMap.has(k)) bMap.set(k, book.fares(o, d));
    return bMap.get(k);
  };
  // `lenient` also accepts tickets the data cannot rule out. Only the ordinary ticket we compare against is priced that way,
  // so gaps in the data shrink a saving and never invent one.
  const okOn = (f, direction, train, fromIdx, toIdx, lenient = false) => {
    if (!train || fromIdx < 0 || toIdx <= fromIdx) return false;
    const evalOk = () => {
      const pass = (v) => v.ok || (lenient && !!v.unsure);
      return (
        pass(validity.routeValid({ route: f.route, train, fromIdx, toIdx })) &&
        pass(validity.ticketValid({ restriction: f.restriction, ticket: f.ticket, route: f.route, direction, train, fromIdx, toIdx }))
      );
    };
    if (!memo) return evalOk();
    let tMap = memo.ok.get(train);
    if (!tMap) {
      tMap = new Map();
      memo.ok.set(train, tMap);
    }
    const k = `${direction}|${fromIdx}|${toIdx}|${lenient ? 1 : 0}|${f.ticket}|${f.route}|${f.restriction}`;
    if (!tMap.has(k)) tMap.set(k, evalOk());
    return tMap.get(k);
  };
  const min = (list, pred) =>
    list.reduce((m, f) => (pred(f) && (!m || f.pence < m.pence || (f.pence === m.pence && f.ticket < m.ticket)) ? f : m), null);

  function validOn(train, ti, tj, dest, lenient) {
    const k = `${train === out ? 'O' : 'R'}|${ti}|${tj}|${dest || ''}|${lenient ? 1 : 0}`;
    if (singleCache.has(k)) return singleCache.get(k);
    const a = train.calls[ti].crs;
    const to = dest || train.calls[tj].crs;
    const res = faresFor(a, to).filter((f) => f.type === 'S' && okOn(f, 'O', train, ti, tj, lenient));
    singleCache.set(k, res);
    return res;
  }

  function validReturnOnly(oi, oj, ri, rj, dest, lenient) {
    const k = `${oi}|${oj}|${ri}|${rj}|${dest || ''}|${lenient ? 1 : 0}`;
    if (retOnlyCache.has(k)) return retOnlyCache.get(k);
    const a = out.calls[oi].crs;
    const to = dest || out.calls[oj].crs;
    const res = ret
      ? faresFor(a, to).filter((f) => f.type === 'R' && okOn(f, 'O', out, oi, oj, lenient) && okOn(f, 'R', ret, ri, rj, lenient))
      : [];
    retOnlyCache.set(k, res);
    return res;
  }

  /** All valid tickets a -> b, on out calls [i, j]; `dest` overrides the printed destination with an NLC such as 0790. */
  function valid(i, j, dest, lenient) {
    const key = `${i}|${j}|${dest}|${lenient}`;
    if (cache.has(key)) return cache.get(key);
    const a = out.calls[i].crs;
    const b = out.calls[j].crs;
    const to = dest || b;
    const ri = ret ? callIdx(ret, b) : -1;
    const rj = ret ? callIdx(ret, a) : -1;
    const res = {
      singles: validOn(out, i, j, dest, lenient),
      returns: ret ? validReturnOnly(i, j, ri, rj, dest, lenient) : [],
      backs: ret && ri >= 0 && rj > ri ? faresFor(to, a).filter((f) => f.type === 'S' && okOn(f, 'O', ret, ri, rj, lenient)) : [],
    };
    cache.set(key, res);
    return res;
  }

  /** Cheapest single ticket on `train` from `ti` to `tj`: { pence, fares } or null. */
  function cheapestOn(train, ti, tj, { dest = null, accept = () => true, lenient = false } = {}) {
    const s = min(validOn(train, ti, tj, dest, lenient), accept);
    return s && { pence: s.pence, fares: [s] };
  }

  /** Cheapest return ticket covering `out` [oi..oj] and `ret` [ri..rj]: { pence, fares } or null. */
  function cheapestReturnOnly(oi, oj, ri, rj, { dest = null, accept = () => true, lenient = false } = {}) {
    const r = min(validReturnOnly(oi, oj, ri, rj, dest, lenient), accept);
    return r && { pence: r.pence, fares: [r] };
  }

  /** Cheapest way to cover a -> b (and back): { pence, fares } or null. */
  function cheapest(i, j, { journeyType, dest = null, accept = () => true, lenient = false }) {
    const v = valid(i, j, dest, lenient);
    const s = min(v.singles, accept);
    if (journeyType === SINGLE) {
      return s && { pence: s.pence, fares: [s] };
    }
    const r = min(v.returns, accept);
    const back = min(v.backs, accept);
    const two = s && back ? { pence: s.pence + back.pence, fares: [s, back] } : null;
    if (r && (!two || r.pence <= two.pence)) return { pence: r.pence, fares: [r] };
    return two;
  }

  /**
   * TICK-P09-06: the cheapest ticket for riding `train` from p to q, including tickets printed from a station further
   * back, or to one further on (on this train, or a stop or two beyond q on another line, where the ticket must still go
   * via q). Those need break of journey (`extend.boj`) and must be valid on the stretch ridden as well as the one printed.
   */
  function edgeOn(train, p, q) {
    const base = cheapestOn(train, p, q);
    if (!extend) return base;
    let best = base;
    const take = (f, from, to) => {
      if (!best || f.pence < best.pence) best = { pence: f.pence, fares: [f], printed: { from, to } };
    };
    const calls = train.calls;
    const a = calls[p].crs;
    const b = calls[q].crs;
    const singles = (o, d) => faresFor(o, d).filter((f) => f.type === 'S' && extend.boj(f));
    for (let x = Math.max(0, p - 3); x < p; x++) {
      for (const f of singles(calls[x].crs, b)) {
        if (best && f.pence >= best.pence) break;
        if (okOn(f, 'O', train, x, q) && okOn(f, 'O', train, p, q)) take(f, calls[x].crs, b);
      }
    }
    for (let y = q + 1; y <= Math.min(calls.length - 1, q + 3); y++) {
      for (const f of singles(a, calls[y].crs)) {
        if (best && f.pence >= best.pence) break;
        if (okOn(f, 'O', train, p, y) && okOn(f, 'O', train, p, q)) take(f, a, calls[y].crs);
      }
    }
    for (const far of extend.beyond(b)) {
      if (far === a || calls.some((c) => c.crs === far) || !extend.via(a, far, b)) continue;
      for (const f of singles(a, far)) {
        if (best && f.pence >= best.pence) break;
        if (okOn(f, 'O', train, p, q)) take(f, a, far);
      }
    }
    return best;
  }

  function chainsFor(train) {
    if (!memo) return trainSingleChains(train, (a, b) => edgeOn(train, a, b));
    const store = extend ? (memo.extChains ||= new WeakMap()) : memo.chains;
    let c = store.get(train);
    if (!c) {
      c = trainSingleChains(train, (a, b) => edgeOn(train, a, b));
      store.set(train, c);
    }
    return c;
  }

  return { cheapest, cheapestOn, cheapestReturnOnly, chainsFor, okOn, edgeOn };
}

function trainSingleChains(train, priceEdge) {
  const n = train.calls.length;
  const splitStop = train.calls.map((c) => bothWays(c));
  const direct = Array.from({ length: n }, () => Array(n).fill(null));
  const dCost = Array.from({ length: n }, () => new Int32Array(n).fill(-1));
  for (let p = 0; p < n; p++) {
    if (!train.calls[p].pickUp) continue;
    for (let q = p + 1; q < n; q++) {
      if (!train.calls[q].setDown) continue;
      const e = priceEdge(p, q);
      if (e) {
        direct[p][q] = e;
        dCost[p][q] = e.pence;
      }
    }
  }
  const INF = 1e9;
  const cost = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => new Int32Array(MAX_LEGS + 1).fill(INF))
  );
  const mid = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => new Int16Array(MAX_LEGS + 1).fill(-1))
  );
  for (let u = 0; u < n; u++) {
    cost[u][u][0] = 0;
    for (let v = u + 1; v < n; v++) {
      if (dCost[u][v] >= 0) {
        cost[u][v][1] = dCost[u][v];
        mid[u][v][1] = u;
      }
    }
    for (let k = 2; k <= MAX_LEGS; k++) {
      for (let v = u + 1; v < n; v++) {
        let bestC = INF;
        let bestM = -1;
        for (let m = u + 1; m < v; m++) {
          if (!splitStop[m]) continue;
          const prevC = cost[u][m][k - 1];
          const edgeC = dCost[m][v];
          if (prevC >= INF || edgeC < 0) continue;
          const total = prevC + edgeC;
          if (total < bestC) {
            bestC = total;
            bestM = m;
          }
        }
        cost[u][v][k] = bestC;
        mid[u][v][k] = bestM;
      }
    }
  }
  return { direct, cost, mid, INF };
}

function buildChainLegs(chains, u, v, k, train, sharedReturn = false) {
  const res = [];
  let curV = v;
  for (let step = k; step > 0; step--) {
    const m = chains.mid[u][curV][step];
    const edge = chains.direct[m][curV];
    res.push({
      i: m,
      j: curV,
      fromCrs: train.calls[m].crs,
      toCrs: train.calls[curV].crs,
      sharedReturn,
      ...edge,
    });
    curV = m;
  }
  res.reverse();
  return res;
}

// TICK-P09-06: nobody should carry four tickets to save 10p, so the fewest tickets within 50p of the cheapest wins
const SIMPLER_WITHIN = 50; // pence
function pickSimplest(cands) {
  if (!cands.length) return null;
  const min = Math.min(...cands.map((c) => c.pence));
  return cands
    .filter((c) => c.pence <= min + SIMPLER_WITHIN)
    .reduce((a, b) => (b.tickets < a.tickets || (b.tickets === a.tickets && (b.pence < a.pence || (b.pence === a.pence && b.legSum < a.legSum))) ? b : a));
}

const betterCand = (a, b) =>
  !b || a.pence < b.pence || (a.pence === b.pence && (a.tickets < b.tickets || (a.tickets === b.tickets && a.legSum < b.legSum)));

/** Cheapest chain of split tickets over stations where the trains actually call (independent outward/return with shared return tickets). */
export function bestSplit(pricer, out, ret, i, j, journeyType) {
  let hasOutSplit = false;
  for (let k = i + 1; k < j; k++) {
    if (bothWays(out.calls[k])) {
      hasOutSplit = true;
      break;
    }
  }
  const getChains = (train) =>
    pricer.chainsFor ? pricer.chainsFor(train) : trainSingleChains(train, (a, b) => pricer.cheapestOn(train, a, b));

  if (journeyType === SINGLE || !ret) {
    if (!hasOutSplit) return null;
    const chains = getChains(out);
    const cands = Array.from({ length: MAX_LEGS - 1 }, (_, n) => ({ k: n + 2, pence: chains.cost[i][j][n + 2], tickets: n + 2, legSum: n + 2 }))
      .filter((c) => c.pence < chains.INF);
    const pick = cands.reduce((a, c) => (betterCand(c, a) ? c : a), null);
    if (!pick) return null;
    const build = (c) => {
      const legs = buildChainLegs(chains, i, j, c.k, out);
      return { pence: c.pence, legs, symmetric: true, outSplits: legs.slice(0, -1).map((l) => l.toCrs), retSplits: [] };
    };
    const res = build(pick);
    // TICK-P09-06: also the fewest tickets within 50p of the cheapest, offered alongside it
    const simple = pickSimplest(cands);
    if (simple && simple.k < pick.k) res.simpler = build(simple);
    return res;
  }

  const bi = callIdx(ret, out.calls[j].crs);
  const bj = callIdx(ret, out.calls[i].crs);
  if (bi < 0 || bj <= bi) return null;
  let hasRetSplit = false;
  for (let k = bi + 1; k < bj; k++) {
    if (bothWays(ret.calls[k])) {
      hasRetSplit = true;
      break;
    }
  }
  if (!hasOutSplit && !hasRetSplit) return null;

  const outChains = getChains(out);
  const retChains = getChains(ret);

  const retPos = new Map();
  retPos.set(ret.calls[bi].crs, bi);
  for (let k = bi + 1; k < bj; k++) if (bothWays(ret.calls[k])) retPos.set(ret.calls[k].crs, k);
  retPos.set(ret.calls[bj].crs, bj);

  const shared = [];
  shared.push({ oIdx: i, rIdx: bj, crs: out.calls[i].crs });
  for (let k = i + 1; k < j; k++) {
    if (!bothWays(out.calls[k])) continue;
    const crs = out.calls[k].crs;
    if (retPos.has(crs)) shared.push({ oIdx: k, rIdx: retPos.get(crs), crs });
  }
  shared.push({ oIdx: j, rIdx: bi, crs: out.calls[j].crs });

  const M = shared.length;
  const bridgesFrom = Array.from({ length: M }, () => []);
  let hasBridges = false;
  for (let a = 0; a < M - 1; a++) {
    for (let b = a + 1; b < M; b++) {
      if (a === 0 && b === M - 1) continue; // direct return ticket
      if (shared[b].rIdx >= shared[a].rIdx) continue;
      const ticket = pricer.cheapestReturnOnly(shared[a].oIdx, shared[b].oIdx, shared[b].rIdx, shared[a].rIdx);
      if (!ticket) continue;
      const o1 = outChains.cost[shared[a].oIdx][shared[b].oIdx][1];
      const r1 = retChains.cost[shared[b].rIdx][shared[a].rIdx][1];
      if (o1 < outChains.INF && r1 < retChains.INF && ticket.pence > o1 + r1) continue;
      bridgesFrom[a].push({ b, ticket });
      hasBridges = true;
    }
  }

  let best = null;
  const finals = [];
  if (!hasBridges) {
    for (let kO = 1; kO <= MAX_LEGS; kO++) {
      const pO = outChains.cost[i][j][kO];
      if (pO >= outChains.INF) continue;
      for (let kR = 1; kR <= MAX_LEGS; kR++) {
        if (kO === 1 && kR === 1) continue;
        const pR = retChains.cost[bi][bj][kR];
        if (pR >= retChains.INF) continue;
        const cand = {
          pence: pO + pR,
          tickets: kO + kR,
          legSum: kO + kR,
          parent: null,
          prevO: i,
          prevR: bj,
          closeOgK: kO,
          closeRgK: kR,
        };
        finals.push(cand);
      }
    }
  } else {
    const SLOTS = (MAX_LEGS + 1) * (MAX_LEGS + 1);
    const dp = Array.from({ length: M }, () => Array(SLOTS).fill(null));
    dp[0][0] = { pence: 0, tickets: 0, legSum: 0, outL: 0, retL: 0, parent: null };

    for (let a = 0; a < M - 1; a++) {
      if (bridgesFrom[a].length) {
        const aO = shared[a].oIdx;
        const aR = shared[a].rIdx;
        const pre = Array(SLOTS).fill(null);
        for (let prevIdx = 0; prevIdx <= a; prevIdx++) {
          const prevO = shared[prevIdx].oIdx;
          const prevR = shared[prevIdx].rIdx;
          if (aO < prevO || aR > prevR) continue;
          const minOutK = prevO === aO ? 0 : 1;
          const minRetK = prevR === aR ? 0 : 1;
          const row = dp[prevIdx];
          for (let s = 0; s < SLOTS; s++) {
            const st = row[s];
            if (!st) continue;
            const maxOutK = prevO === aO ? 0 : MAX_LEGS - st.outL - 1;
            const maxRetK = prevR === aR ? 0 : MAX_LEGS - st.retL - 1;
            for (let kO = minOutK; kO <= maxOutK; kO++) {
              const pO = kO === 0 ? 0 : outChains.cost[prevO][aO][kO];
              if (pO >= outChains.INF) continue;
              for (let kR = minRetK; kR <= maxRetK; kR++) {
                const pR = kR === 0 ? 0 : retChains.cost[aR][prevR][kR];
                if (pR >= retChains.INF) continue;
                const newOutL = st.outL + kO;
                const newRetL = st.retL + kR;
                const slot = newOutL * (MAX_LEGS + 1) + newRetL;
                const cand = {
                  pence: st.pence + pO + pR,
                  tickets: st.tickets + kO + kR,
                  legSum: newOutL + newRetL,
                  outL: newOutL,
                  retL: newRetL,
                  parent: st,
                  prevO,
                  prevR,
                  ogK: kO,
                  rgK: kR,
                };
                if (betterCand(cand, pre[slot])) pre[slot] = cand;
              }
            }
          }
        }
        for (let s = 0; s < SLOTS; s++) {
          const st = pre[s];
          if (!st || st.outL >= MAX_LEGS || st.retL >= MAX_LEGS) continue;
          const newOutL = st.outL + 1;
          const newRetL = st.retL + 1;
          const nextSlot = newOutL * (MAX_LEGS + 1) + newRetL;
          for (const { b, ticket } of bridgesFrom[a]) {
            const cand = {
              pence: st.pence + ticket.pence,
              tickets: st.tickets + 1,
              legSum: newOutL + newRetL,
              outL: newOutL,
              retL: newRetL,
              parent: st.parent,
              prevO: st.prevO,
              prevR: st.prevR,
              a,
              b,
              ogK: st.ogK,
              rgK: st.rgK,
              ticket,
            };
            if (betterCand(cand, dp[b][nextSlot])) dp[b][nextSlot] = cand;
          }
        }
      }
    }

    for (let prevIdx = 0; prevIdx < M; prevIdx++) {
      const prevO = shared[prevIdx].oIdx;
      const prevR = shared[prevIdx].rIdx;
      const minOutK = prevO === j ? 0 : 1;
      const minRetK = prevR === bi ? 0 : 1;
      const row = dp[prevIdx];
      for (let s = 0; s < SLOTS; s++) {
        const st = row[s];
        if (!st) continue;
        const maxOutK = prevO === j ? 0 : MAX_LEGS - st.outL;
        const maxRetK = prevR === bi ? 0 : MAX_LEGS - st.retL;
        for (let kO = minOutK; kO <= maxOutK; kO++) {
          const totalOutL = st.outL + kO;
          if (totalOutL < 1) continue;
          const pO = kO === 0 ? 0 : outChains.cost[prevO][j][kO];
          if (pO >= outChains.INF) continue;
          for (let kR = minRetK; kR <= maxRetK; kR++) {
            const totalRetL = st.retL + kR;
            if (totalRetL < 1 || (totalOutL === 1 && totalRetL === 1)) continue;
            const pR = kR === 0 ? 0 : retChains.cost[bi][prevR][kR];
            if (pR >= retChains.INF) continue;
            const cand = {
              pence: st.pence + pO + pR,
              tickets: st.tickets + kO + kR,
              legSum: totalOutL + totalRetL,
              parent: st,
              prevO,
              prevR,
              closeOgK: kO,
              closeRgK: kR,
            };
            finals.push(cand);
          }
        }
      }
    }
  }

  best = finals.reduce((a, c) => (betterCand(c, a) ? c : a), null);
  if (!best) return null;
  const cheapest = buildSplit(best);
  // TICK-P09-06: also the fewest tickets within 50p of the cheapest, offered alongside it
  const simple = pickSimplest(finals);
  if (simple && simple.tickets < best.tickets) cheapest.simpler = buildSplit(simple);
  return cheapest;

  function buildSplit(best) {
  // Reconstruct segments for one candidate
  const bridgeNodes = [];
  for (let cur = best.parent; cur?.ticket; cur = cur.parent) bridgeNodes.push(cur);
  bridgeNodes.reverse();

  const outSegs = [];
  for (const node of bridgeNodes) {
    const aO = shared[node.a].oIdx;
    const bO = shared[node.b].oIdx;
    if (node.ogK > 0) outSegs.push(...buildChainLegs(outChains, node.prevO, aO, node.ogK, out));
    outSegs.push({
      i: aO,
      j: bO,
      fromCrs: shared[node.a].crs,
      toCrs: shared[node.b].crs,
      pence: node.ticket.pence,
      fares: node.ticket.fares,
      sharedReturn: true,
    });
  }
  if (best.closeOgK > 0) outSegs.push(...buildChainLegs(outChains, best.prevO, j, best.closeOgK, out));

  const retSegs = [];
  if (best.closeRgK > 0) retSegs.push(...buildChainLegs(retChains, bi, best.prevR, best.closeRgK, ret));
  for (let idx = bridgeNodes.length - 1; idx >= 0; idx--) {
    const node = bridgeNodes[idx];
    const aR = shared[node.a].rIdx;
    const bR = shared[node.b].rIdx;
    retSegs.push({
      i: bR,
      j: aR,
      fromCrs: shared[node.b].crs,
      toCrs: shared[node.a].crs,
      pence: node.ticket.pence,
      fares: node.ticket.fares,
      sharedReturn: true,
    });
    if (node.rgK > 0) retSegs.push(...buildChainLegs(retChains, aR, node.prevR, node.rgK, ret));
  }
  const symmetric =
    outSegs.length === retSegs.length &&
    outSegs.every((ol, t) => {
      const rl = retSegs[retSegs.length - 1 - t];
      return ol.fromCrs === rl.toCrs && ol.toCrs === rl.fromCrs;
    });

  const legs = symmetric
    ? outSegs.map((ol, t) => {
        const rl = retSegs[retSegs.length - 1 - t];
        return ol.sharedReturn
          ? ol
          : { ...ol, pence: ol.pence + rl.pence, fares: [...ol.fares, ...rl.fares] };
      })
    : [...outSegs, ...retSegs.filter((rl) => !rl.sharedReturn)];

  return {
    pence: best.pence,
    legs,
    symmetric,
    outSplits: outSegs.slice(0, -1).map((l) => l.toCrs),
    retSplits: retSegs.slice(0, -1).map((l) => l.toCrs),
  };
  }
}

/**
 * @param {{ book, validity, trains, stations: {name,crs,route,routes,order}[], nameOf, bojByRestriction, calculatorBest, paygPrice, tfl }} ctx
 * `paygPrice(input)` is the contactless price in pence, null where contactless is not accepted at both ends, or undefined
 * where it is accepted but the price is not known.
 * `bojByRestriction[code] === true` means the official restriction page was read and has no break of journey bar.
 */
export function mineAnomalies(ctx) {
  const { book, validity, trains, stations, nameOf, bojByRestriction, calculatorBest, paygPrice, tfl, routeLabels, limit = 25 } = ctx;
  const app = new Map(stations.map((s) => [s.crs, s]));
  const anchor = new Set(app.keys());
  const found = { shortStarts: new Map(), splits: new Map(), operatorGaps: new Map(), superSplits: new Map(), openReturns: new Map() };
  const pairs = new Set();
  const index = new Map(); // "OOO-DDD|window|type" -> cheapest through ticket and cheapest split on any train checked
  const unknownBoj = new Map();
  const memo = createFareMemo();

  const bojOk = (fares) =>
    fares.every((f) => {
      if (!f.boj.out || (f.type === 'R' && !f.boj.ret)) return false;
      if (!f.restriction) return true;
      if (bojByRestriction[f.restriction] === undefined) unknownBoj.set(f.restriction, (unknownBoj.get(f.restriction) || 0) + 1);
      return bojByRestriction[f.restriction] === true;
    });
  // Feed Railcard codes valid on every fare of a ticket, when the fare book knows them (TICK-P09-08)
  const railcardsFor = (fareBook, fares) => {
    const codes = fareBook.railcards;
    if (!codes?.length || !fareBook.railcardDiscount) return {};
    return { railcards: codes.filter((code) => fares.every((f) => fareBook.railcardDiscount(f, code) != null)) };
  };
  const ticketText = (fares) =>
    fares.length === 2 && fares[0].name !== fares[1].name
      ? `${fares[0].name} + ${fares[1].name}`
      : `${fares.length === 2 ? '2 x ' : ''}${fares[0].name} (${fares[0].ticket})`;
  // The feed calls the unrestricted London area route "."
  const ROUTE_TEXT = {
    '': 'Any Permitted', '.': 'Any Permitted', AVANTI: 'Avanti only', 'GTNRTHRN&THMLINK': 'Great Northern & Thameslink only',
  };
  const routeText = (name) =>
    ROUTE_TEXT[name || ''] || name.toLowerCase().replace(/(^|[\s/&])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  // Tapping in is the obvious alternative, so a row must beat it too, and its saving is measured from whichever is cheaper.
  // Where contactless works but its price is unknown we cannot claim a saving at all.
  const paygCache = new Map();
  const paygPriceFor = (input) => {
    const k = JSON.stringify(input);
    if (!paygCache.has(k)) paygCache.set(k, paygPrice(input));
    return paygCache.get(k);
  };
  const againstPayg = (row) => {
    const payg = paygPriceFor(row.input);
    if (payg === undefined) return null;
    const best = Math.round(row.best.price * 100);
    const direct = Math.round(row.direct.price * 100);
    if (payg === null || payg >= direct) return row;
    if (payg - best < MIN_SAVING) return null;
    return {
      ...row,
      direct: { ticket: 'Contactless pay as you go', price: pounds(payg) },
      saving: pounds(payg - best),
      pct: Math.round(((payg - best) / payg) * 10000) / 100,
    };
  };
  // For the calculator: every split, including ones where the contactless price is unknown (the page says to compare)
  const indexSplit = (key, row) => {
    const payg = paygPriceFor(row.input);
    const pence = Math.round(row.best.price * 100);
    if (payg != null && payg - pence < MIN_SAVING) return;
    const entry = index.get(key);
    if (
      !entry.split ||
      pence < entry.split.pence ||
      (pence === entry.split.pence && row.best.legs.length < entry.split.row.best.legs.length)
    ) {
      entry.split = { pence, row, checkPayg: payg === undefined };
    }
  };
  const keep = (bucket, key, found0) => {
    // An operator gap compares two tickets, so contactless only rules it out; it never becomes the dearer side
    let row;
    if (bucket === 'openReturns') {
      // Commuter trips to and from London; elsewhere a single often costs nearly as much as a return, and the calculator
      // still suggests an open return for any pair
      if (app.get(found0.fromCrs)?.order !== 1 && app.get(found0.toCrs)?.order !== 1) return;
      // Against contactless both ways: one pay as you go single each day
      const payg = paygPriceFor({ ...found0.input, journeyType: SINGLE, daysLabel: '1 day' });
      if (payg === undefined || (payg !== null && 2 * payg - Math.round(found0.best.price * 100) < MIN_SAVING)) return;
      row = found0;
    } else row = againstPayg(found0) && (bucket === 'operatorGaps' ? found0 : againstPayg(found0));
    if (!row) return;
    const prev = found[bucket].get(key);
    if (!prev || row.saving > prev.saving || (row.saving === prev.saving && row.best.price < prev.best.price)) {
      found[bucket].set(key, row);
    }
  };
  const corridor = (o, d) => {
    const shared = o.routes.filter((r) => d.routes.includes(r));
    return shared[0] || (o.routes.includes('MML') || d.routes.includes('MML') ? 'TL' : o.route);
  };

  const datasets = ctx.windows
    ? [{ windows: ctx.windows, book, validity, trains }]
    : [
        { windows: WEEKDAY_WINDOWS, book, validity, trains },
        ...(ctx.weekend ? [{ windows: WEEKEND_WINDOWS, ...ctx.weekend }] : []),
      ];

  for (const ds of datasets) {
    const runs = new Map(); // "A|B" -> operators running A to B direct
    for (const t of ds.trains) {
      for (let i = 0; i < t.calls.length; i++) {
        if (!anchor.has(t.calls[i].crs) || !t.calls[i].pickUp) continue;
        for (let j = i + 1; j < t.calls.length; j++) {
          if (!anchor.has(t.calls[j].crs) || !t.calls[j].setDown) continue;
          const k = `${t.calls[i].crs}|${t.calls[j].crs}`;
          if (!runs.has(k)) runs.set(k, new Set());
          runs.get(k).add(t.toc);
        }
      }
    }
    const railLeg = (from, to, c) => ({
      from,
      to,
      ...railcardsFor(ds.book, c.fares),
      ticket: ticketText(c.fares),
      price: pounds(c.pence),
      kind: 'rail',
      restriction: [...new Set(c.fares.map((f) => f.restriction).filter(Boolean))].join(' / '),
      routeName: [...new Set(c.fares.map((f) => routeText(ds.validity.routeInfo(f.route).name)))].join(' / '),
      routeCode: [...new Set(c.fares.map((f) => f.route))].join(' / '),
    });
    // Stations a stop or two beyond each station, on any train (TICK-P09-06: tickets to a station past the split)
    const beyondMap = new Map();
    for (const t of ds.trains) {
      for (let k = 0; k < t.calls.length; k++) {
        const set = beyondMap.get(t.calls[k].crs) || beyondMap.set(t.calls[k].crs, new Set()).get(t.calls[k].crs);
        for (let m = k + 1; m <= Math.min(t.calls.length - 1, k + 2); m++) if (t.calls[m].setDown) set.add(t.calls[m].crs);
      }
    }
    const extend = ctx.extendedTickets === false || !ds.validity.mustPass
      ? null
      : {
          boj: (f) => bojOk([f]),
          beyond: (crs) => beyondMap.get(crs) || [],
          via: (a, b, x) => ds.validity.mustPass(a, b, x),
        };
    const splitLegsFrom = (startCrs, rawLegs) => {
      let prevTo = startCrs;
      return rawLegs.map((l) => {
        const leg = railLeg(nameOf(l.fromCrs), nameOf(l.toCrs), l);
        if (l.printed) {
          leg.printed = { from: nameOf(l.printed.from), to: nameOf(l.printed.to) };
          leg.ticket = `${leg.ticket} (ticket ${leg.printed.from} to ${leg.printed.to})`;
        }
        if (prevTo !== l.fromCrs) leg.ticket = `${leg.ticket} (from ${nameOf(l.fromCrs)})`;
        prevTo = l.toCrs;
        return leg;
      });
    };

    // Pairs no single train runs between (TICK-P09-09), with the trains that could start or finish such a journey
    const changePairs = [];
    if (ctx.oneChange !== false) {
      const boarding = new Map();
      const alighting = new Map();
      for (const t of ds.trains) {
        for (const c of t.calls) {
          if (!anchor.has(c.crs)) continue;
          if (c.pickUp) (boarding.get(c.crs) || boarding.set(c.crs, new Set()).get(c.crs)).add(t);
          if (c.setDown) (alighting.get(c.crs) || alighting.set(c.crs, new Set()).get(c.crs)).add(t);
        }
      }
      for (const o of stations) {
        for (const d of stations) {
          if (o.crs === d.crs || (o.order === 1 && d.order === 1) || runs.has(`${o.crs}|${d.crs}`)) continue;
          if (!boarding.has(o.crs) || !alighting.has(d.crs)) continue;
          changePairs.push([o, d, [...new Set([...boarding.get(o.crs), ...alighting.get(d.crs)])]]);
        }
      }
    }

    for (const win of ds.windows) {
      const retPool = ds.trains.filter((t) =>
        t.calls.some((c) => anchor.has(c.crs) && c.dep != null && c.pickUp && c.dep >= win.ret[0] && c.dep <= win.ret[1])
      );
      for (const out of representativeTrains(ds.trains, win.out, anchor)) {
        const matchedRets = matchReturnTrains(out, retPool, win.ret, anchor);
        const runsToCheck = [
          ...(!win.returnOnly ? [{ journeyType: SINGLE, back: null }] : []),
          ...matchedRets.map((ret) => ({ journeyType: RETURN, back: ret })),
        ];
        for (const { journeyType, back } of runsToCheck) {
          const pricer = createPricer({ book: ds.book, validity: ds.validity, out, ret: back, memo, extend });
          for (let i = 0; i < out.calls.length; i++) {
            const o = app.get(out.calls[i].crs);
            if (!o || !out.calls[i].pickUp || out.calls[i].dep == null || out.calls[i].dep > win.outBy) continue;
            for (let j = i + 1; j < out.calls.length; j++) {
              const d = app.get(out.calls[j].crs);
              if (!d || !out.calls[j].setDown || (o.order === 1 && d.order === 1)) continue;
              const bi = back ? callIdx(back, d.crs) : -1;
              const bj = back ? callIdx(back, o.crs) : -1;
              if (back && !(bi >= 0 && bj > bi && back.calls[bi].pickUp && back.calls[bj].setDown)) continue;
              if (back && !(back.calls[bi].dep <= win.retBy)) continue;
              const direct = pricer.cheapest(i, j, { journeyType, lenient: true });
              if (!direct) continue;
              pairs.add(`${o.crs}|${d.crs}`);

              const route = corridor(o, d);
              const operatorName =
                back && back.toc !== out.toc ? `${tfl.tocName(out.toc)} / ${tfl.tocName(back.toc)}` : tfl.tocName(out.toc);
              const base = (to, directPence, directTicket, best, rules, bestPence) => ({
                from: o.name,
                to,
                fromCrs: o.crs,
                toCrs: d.crs,
                routeLabel: routeLabels[route] || route,
                window: win.id,
                journeyType,
                operator: operatorName,
                exampleTrain: {
                  dep: hhmm(out.calls[i].dep),
                  from: o.crs,
                  to: d.crs,
                  returnDep: back ? hhmm(back.calls[bi].dep) : null,
                },
                direct: { ticket: directTicket, price: pounds(directPence) },
                best: { price: pounds(bestPence), legs: best },
                saving: pounds(directPence - bestPence),
                pct: Math.round(((directPence - bestPence) / directPence) * 10000) / 100,
                rules,
                input: {
                  from: o.name,
                  to,
                  railcard: 'None',
                  travelWindow: CALCULATOR_WINDOW[win.id] || win.id,
                  journeyType,
                  londonZones: 'None (Terminus only)',
                  daysLabel: '1 day',
                },
              });
              const key = (extra) => `${o.crs}|${d.crs}|${win.id}|${journeyType}|${extra}`;

              // 0. Out on one day and back on another (TICK-P09-10): one open return against a single each way.
              // Checked on these two trains as if on different days; day returns cannot be used.
              if (back) {
                const open = pricer.cheapestReturnOnly(i, j, bi, bj, { accept: (f) => !f.dayOnly });
                const outSingle = pricer.cheapestOn(out, i, j, { lenient: true });
                const backSingle = pricer.cheapestOn(back, bi, bj, { lenient: true });
                if (open && outSingle && backSingle && outSingle.pence + backSingle.pence - open.pence >= MIN_SAVING) {
                  const twoSingles = outSingle.pence + backSingle.pence;
                  const row = base(
                    d.name, twoSingles, `${ticketText(outSingle.fares)} + ${ticketText(backSingle.fares)} on another day`,
                    [{ ...railLeg(o.name, d.name, open), ticket: `${ticketText(open.fares)}, back on another day` }],
                    [
                      'An open return lets you come back on another day within its validity (usually 1 month).',
                      'Only cheaper if you really do come back by train; if you only need one way, buy the single.',
                    ],
                    open.pence
                  );
                  keep('openReturns', key('open'), { ...row, journeyType: 'Open Return (1 Month)', input: { ...row.input, journeyType: 'Open Return (1 Month)' } });
                }
              }

              // 1. Short-start / finish-short: same train, ticket printed from further out or to further on
              const shorts = [];
              const consider = (a, b, dest, ref, shortKind, toName) => {
                if (dest && !out.calls[b].setDown) return;
                const alt = pricer.cheapest(a, b, { journeyType, dest, accept: (f) => bojOk([f]) });
                if (!alt || ref.pence - alt.pence < MIN_SAVING) return;
                // The time bar must also be met at the stations actually used, not only those printed
                const actual = alt.fares.every((f, k) =>
                  k === 0
                    ? pricer.okOn(f, 'O', out, i, j) && (f.type !== 'R' || pricer.okOn(f, 'R', back, bi, bj))
                    : pricer.okOn(f, 'O', back, bi, bj)
                );
                if (actual) shorts.push({ a, b, alt, ref, shortKind, toName });
              };
              for (let x = 0; x < i; x++) consider(x, j, null, direct, 'start', d.name);
              for (let y = j + 1; y < out.calls.length; y++) consider(i, y, null, direct, 'finish', d.name);
              const zonal = d.order === 1 ? pricer.cheapest(i, j, { journeyType, dest: U12, lenient: true }) : null;
              if (d.order === 1) {
                consider(i, j, U12, direct, 'finish', d.name);
                if (zonal) for (let x = 0; x < i; x++) consider(x, j, U12, zonal, 'start', 'TfL Zone 2');
              }
              shorts.sort((p, q) => q.ref.pence - q.alt.pence - (p.ref.pence - p.alt.pence) || q.a - p.a || p.b - q.b);
              for (const s of shorts.filter((v, k, all) => all.findIndex((w) => w.toName === v.toName) === k)) {
                const u12 = s.toName === 'TfL Zone 2' || (s.shortKind === 'finish' && s.a === i && s.b === j);
                const pa = nameOf(out.calls[s.a].crs);
                const pb = u12 ? 'Zones 1-2 Tube/DLR' : nameOf(out.calls[s.b].crs);
                const row = base(
                  s.toName, s.ref.pence, ticketText(s.ref.fares), [railLeg(pa, pb, s.alt)],
                  [
                    s.shortKind === 'start'
                      ? `Buy from ${pa} but board at ${o.name}. Break of journey is allowed on this ticket, so starting late is fine.`
                      : `Buy to ${pb} but leave at ${d.name}. Break of journey is allowed on this ticket, so finishing early is fine.`,
                    ...(back ? ['The same applies in reverse on the way back.'] : []),
                    ...(s.alt.fares.some((f) => f.restriction)
                      ? ['Time limits also count from the station printed on the ticket; the example trains meet them at both.']
                      : []),
                  ],
                  s.alt.pence
                );
                keep('shortStarts', key(s.toName), { ...row, shortKind: s.shortKind, boj: { out: true, ret: !!back } });
              }

              // 2. Splits at stations trains call at (symmetric or independent outward/return)
              const indexKey = `${o.crs}-${d.crs}|${win.id}|${journeyType}`;
              if (!(index.get(indexKey)?.through <= direct.pence)) {
                index.set(indexKey, {
                  ...index.get(indexKey),
                  through: direct.pence,
                  throughTicket: ticketText(direct.fares),
                  throughRailcards: railcardsFor(ds.book, direct.fares).railcards ?? null,
                });
              }
              const split = bestSplit(pricer, out, back, i, j, journeyType);
              if (split && direct.pence - split.pence >= MIN_SAVING) {
                const outAt = split.outSplits.map(nameOf);
                const retAt = split.retSplits.map(nameOf);
                const callRule = split.symmetric
                  ? `Your train must call at ${outAt.join(', ')} (National Rail Conditions of Travel 14.2). You can stay in your seat.`
                  : outAt.length && retAt.length
                    ? `Outward train must call at ${outAt.join(', ')}; return train must call at ${retAt.join(', ')} (National Rail Conditions of Travel 14.2). You can stay in your seat.`
                    : outAt.length
                      ? `Outward train must call at ${outAt.join(', ')} (National Rail Conditions of Travel 14.2). Return uses a direct ticket. You can stay in your seat.`
                      : `Return train must call at ${retAt.join(', ')} (National Rail Conditions of Travel 14.2). Outward uses a direct ticket. You can stay in your seat.`;
                const row = base(
                  d.name, direct.pence, ticketText(direct.fares),
                  splitLegsFrom(o.crs, split.legs),
                  [
                    callRule,
                    ...(split.legs.some((l) => l.printed)
                      ? ['Some tickets are printed from a station further back or to one further on. Break of journey is allowed on them, so starting late or getting off early is fine.']
                      : []),
                    'Carry every ticket and check each one is valid on your train.',
                    ...(split.legs.some((l) => l.fares.some((f) => f.restriction))
                      ? ['If you miss this train, some of these tickets have time limits and may not be valid on the next one.']
                      : []),
                  ],
                  split.pence
                );
                if (split.simpler && direct.pence - split.simpler.pence >= MIN_SAVING) {
                  const n = split.simpler.legs.length;
                  row.simpler = { price: pounds(split.simpler.pence), legs: splitLegsFrom(o.crs, split.simpler.legs) };
                  row.rules.push(`Or ${n} tickets for £${pounds(split.simpler.pence).toFixed(2)}, within 50p of the cheapest.`);
                }
                keep('splits', key(''), row);
                indexSplit(indexKey, row);
              }

              // 3. Operator-only ticket against the cheapest ticket any operator accepts
              if (!back || back.toc === out.toc) {
                const tocs = (f) => ds.validity.routeInfo(f.route).tocsOnly;
                const anyOp = pricer.cheapest(i, j, { journeyType, accept: (f) => !tocs(f), lenient: true });
                const only = pricer.cheapest(i, j, { journeyType, accept: (f) => !!tocs(f) });
                const running = [...(runs.get(`${o.crs}|${d.crs}`) || [])].sort();
                if (anyOp && only && anyOp.pence - only.pence >= MIN_SAVING) {
                  const cheap = tocs(only.fares[0]).filter((t) => only.fares.every((f) => tocs(f).includes(t)));
                  const dear = running.filter((t) => !cheap.includes(t));
                  if (dear.length) {
                    const names = cheap.filter((t) => running.includes(t)).map(tfl.tocName);
                    const dearNames = dear.map(tfl.tocName);
                    keep('operatorGaps', key(''), {
                      ...base(
                        d.name, anyOp.pence, ticketText(anyOp.fares), [railLeg(o.name, d.name, only)],
                        [`Only valid on ${names.join(' and ')} trains. Do not board ${dearNames.join(' or ')} with it.`],
                        only.pence
                      ),
                      operatorsCheap: names,
                      operatorsDear: dearNames,
                    });
                  }
                }
              }

              // 4. Cheapest combination into Zone 1-2: rail ticket(s), then pay as you go, with OSIs
              if (d.order === 1 && o.order > 1) {
                const peakOut = win.id === 'Weekday Peak' || win.id === 'Peak Out, Evening Back';
                const peakRet = win.id === 'Weekday Peak' || win.id === 'Off-Peak Out, Peak Back';
                for (const target of ['TfL Zone 1', 'TfL Zone 2']) {
                  const z = target === 'TfL Zone 1' ? 1 : 2;
                  const tube = (zone) =>
                    back ? tfl.tube(zone, z, peakOut, 1) + tfl.tube(zone, z, peakRet, 1) : tfl.tube(zone, z, peakOut, 1);
                  const mixedFare = (zone) => {
                    if (!back) return tfl.mixed(zone, peakOut, 1);
                    const mo = tfl.mixed(zone, peakOut, 1);
                    const mr = tfl.mixed(zone, peakRet, 1);
                    return mo != null && mr != null ? mo + mr : null;
                  };
                  const normal = [{ pence: direct.pence + tube(1), text: `${ticketText(direct.fares)} + Tube` }];
                  if (zonal) normal.push({ pence: zonal.pence, text: `${ticketText(zonal.fares)} incl. Zones 1-2` });
                  normal.sort((p, q) => p.pence - q.pence);
                  const railTo = (k, precomputed = undefined) => {
                    const one = pricer.cheapest(i, k, { journeyType });
                    const many = precomputed !== undefined ? precomputed : bestSplit(pricer, out, back, i, k, journeyType);
                    if (!one && !many) return null;
                    if (many && (!one || many.pence < one.pence)) return many;
                    return {
                      pence: one.pence,
                      legs: [{ i, j: k, fromCrs: out.calls[i].crs, toCrs: out.calls[k].crs, ...one }],
                    };
                  };
                  const options = [];
                  // Extra Tube trips in Zones 1-2 later that day (TICK-P09-12). A Day Travelcard covers them. For anything else
                  // this is the least they could cost: pay as you go already spent counts towards the Zones 1-2 daily cap
                  // (a wider-zone cap is never lower), so a Travelcard is only suggested when it beats even that.
                  const tubeTrip = tfl.tube(1, 1, peakOut, 1);
                  const cap = tfl.cap12 ? tfl.cap12(peakOut || peakRet) : Infinity;
                  const extraAtLeast = (spent) => (n) => Math.min(n * tubeTrip, Math.max(0, cap - spent));
                  const add = (rail, legs, pence, rules, extra = extraAtLeast(pence), travelcard = false) => options.push({
                    pence: rail.pence + pence,
                    legs: [...splitLegsFrom(o.crs, rail.legs), ...legs],
                    rules: rail.legs.length > 1 ? [...rules, 'The train must call at each split station.'] : rules,
                    extra,
                    travelcard,
                  });
                  const payg = (from, pence, ticket) => ({
                    from, to: target, ticket, price: pounds(pence), kind: 'payg', restriction: '', routeName: 'Contactless or Oyster',
                  });
                  const full = railTo(j, split);
                  if (full) add(full, [payg(d.name, tube(1), 'Tube pay as you go')], tube(1), [`Touch in for the Tube at ${d.name}.`]);
                  for (let k = i + 1; k < j; k++) {
                    const c = out.calls[k];
                    if (!bothWays(c)) continue;
                    if (back && !back.calls.some((r) => r.crs === c.crs && bothWays(r))) continue;
                    const hub = tfl.hubs[c.crs];
                    // TICK-P09-06: a Zones 1-2 ticket (rail to London plus Tube) as the last part, from any station the train calls at
                    const zonalLast = pricer.cheapest(k, j, { journeyType, dest: U12 });
                    // TICK-P09-12: a Day Travelcard (Zones 1-6) as the last part, valid on these trains both ways
                    const bd = back ? callIdx(back, d.crs) : -1;
                    const bk = back ? callIdx(back, c.crs) : -1;
                    const travelcard = ds.book.fares(c.crs, d.crs, { dest: ZONES_1_6 })
                      .filter((f) => f.type === 'R' && /Travelcard/i.test(f.name) && pricer.okOn(f, 'O', out, k, j) &&
                        (!back || (bd >= 0 && bk > bd && pricer.okOn(f, 'R', back, bd, bk))))
                      .reduce((m, f) => (!m || f.pence < m.pence ? f : m), null);
                    // TICK-P09-12: contactless from a station outside the zones where it is accepted
                    const kStn = app.get(c.crs);
                    const paygFrom = kStn && kStn.order > 1 && !hub
                      ? paygPriceFor({ ...base(target, 0, '', [], [], 0).input, from: kStn.name, to: target })
                      : null;
                    if (!hub && !zonalLast && !travelcard && !(paygFrom > 0)) continue;
                    const rail = railTo(k);
                    if (!rail) continue;
                    const stn = nameOf(c.crs);
                    if (travelcard) {
                      add(rail, [{
                        ...railLeg(stn, target, { pence: travelcard.pence, fares: [travelcard] }),
                        ticket: `${ticketText([travelcard])}, Zones 1-6`,
                      }], travelcard.pence, [
                        `Your train must call at ${stn}. From there a Day Travelcard covers the rest of the way and any Tube or bus in Zones 1-6 that day.`,
                      ], () => 0, true);
                    }
                    if (paygFrom > 0) {
                      add(rail, [payg(stn, paygFrom, 'Contactless pay as you go, rail and Tube')], paygFrom, [
                        `Get off at ${stn} and touch in with contactless (you have to leave the train to reach a reader), then take the next train to ${d.name}${back ? ', and touch out there on the way back' : ''}.`,
                        'Touching out and into the Tube in time keeps it one pay as you go journey.',
                      ]);
                    }
                    if (zonalLast) {
                      add(rail, [{
                        ...railLeg(stn, 'Zones 1-2 Tube/DLR', zonalLast),
                        ticket: `${ticketText(zonalLast.fares)} incl. Zones 1-2`,
                      }], zonalLast.pence, [`Your train must call at ${stn}. From there one ticket covers the rest of the way to London and the Tube in Zones 1-2.`], () => 0);
                    }
                    if (!hub) continue;
                    if (hub.tube) {
                      const p = tube(hub.zone);
                      add(rail, [payg(hub.tube, p, 'Tube pay as you go')], p,
                        [`Change to the Tube at ${hub.tube === stn ? stn : `${hub.tube}, a short walk from ${stn}`}.`]);
                    }
                    const mixed = mixedFare(hub.zone);
                    if (mixed != null) {
                      const osi = tfl.osi(d.crs);
                      add(rail, [
                        payg(stn, mixed, 'National Rail + Tube through fare'),
                        ...(osi ? [{ from: osi.from, to: osi.to, ticket: `Walk within ${osi.mins} minutes`, price: 0, kind: 'osi', restriction: '', routeName: 'Out-of-station interchange' }] : []),
                      ], mixed, [
                        `Leave the train at ${stn}, touch in, and catch a later one to ${d.name}.`,
                        'Touching out and into the Tube in time keeps it one pay as you go journey.',
                      ]);
                    }
                  }
                  options.sort((p, q) => p.pence - q.pence || p.legs.length - q.legs.length);
                  // The fewest tickets within 50p of the cheapest (TICK-P09-06)
                  const best = options[0];
                  const simpler = options.filter((o) => o.pence <= best?.pence + SIMPLER_WITHIN && o.legs.length >= 2)
                    .reduce((a, o) => (!a || o.legs.length < a.legs.length ? o : a), null);
                  if (!best || best.legs.length < 2 || normal[0].pence - best.pence < MIN_SAVING) continue;
                  const rules = [
                    ...best.rules,
                    ...(simpler && simpler.legs.length < best.legs.length && normal[0].pence - simpler.pence >= MIN_SAVING
                      ? [`Or ${simpler.legs.length} tickets for £${pounds(simpler.pence).toFixed(2)}, within 50p of the cheapest.`]
                      : []),
                    'If you miss the train you planned, check each ticket is still valid on the next one: some have time limits.',
                  ];
                  // Several London trips in a day (TICK-P09-12): with two more Tube trips, does a Travelcard option win?
                  // Least the ordinary options could cost with those trips: direct ticket + Tube counts its Tube fares to the cap;
                  // a ticket including Zones 1-2 is taken as covering them
                  const normalAtLeast = Math.min(...normal.map((n) => n.pence + (/incl\. Zones/.test(n.text) ? 0 : extraAtLeast(tube(1))(EXTRA_TRIPS))));
                  const card = options.filter((opt) => opt.travelcard).reduce((a, opt) => (!a || opt.pence < a.pence ? opt : a), null);
                  if (card && card !== best && card.pence < best.pence + best.extra(EXTRA_TRIPS) - MIN_SAVING &&
                      card.pence < normalAtLeast - MIN_SAVING) {
                    rules.push(
                      `Making ${EXTRA_TRIPS} more Tube trips that day? Then ${card.legs.map((l) => l.ticket).join(' + ')} works out cheaper at £${pounds(card.pence).toFixed(2)} in all, as the Travelcard covers them.`
                    );
                  }
                  const row = base(target, normal[0].pence, normal[0].text, best.legs, rules, best.pence);
                  const calc = calculatorBest(row.input);
                  if (calc != null && best.pence >= calc) continue; // the calculator already knows something as cheap
                  keep('superSplits', key(target), row);
                }
              }
            }
          }
        }
      }

      // 5. Journeys with one change (TICK-P09-09). No train runs the whole way, so the through ticket covers two trains:
      // its routeing is checked on the joined journey (not each train alone) and its time rules on each train. The split is
      // one ticket per train, to and from the change station, where the passenger changes anyway.
      if (!win.returnOnly) {
        const lenientOk = (v) => v.ok || !!v.unsure;
        for (const [o, d, cands] of changePairs) {
          const itins = findOneChangeItineraries({
            trains: cands,
            fromCrs: o.crs,
            toCrs: d.crs,
            minTransferMinutes: ctx.connectionTimes,
            maxTransferMinutes: 45,
            windowCheck: (x) => x.dep >= win.out[0] && x.dep <= win.out[1],
          });
          const hubs = new Set();
          for (const it of itins) {
            if (hubs.has(it.hubCrs) || hubs.size >= 4) continue;
            hubs.add(it.hubCrs);
            const { leg1, leg2 } = it;
            const first = createPricer({ book: ds.book, validity: ds.validity, out: leg1.train, memo })
              .cheapestOn(leg1.train, leg1.fromIdx, leg1.toIdx);
            const second = createPricer({ book: ds.book, validity: ds.validity, out: leg2.train, memo })
              .cheapestOn(leg2.train, leg2.fromIdx, leg2.toIdx);
            if (!first || !second) continue;
            const through = ds.book.fares(o.crs, d.crs).filter((f) => {
              if (f.type !== 'S') return false;
              const onLeg = (leg) => ds.validity.ticketValid({
                restriction: f.restriction, ticket: f.ticket, route: f.route, direction: 'O',
                train: leg.train, fromIdx: leg.fromIdx, toIdx: leg.toIdx,
              });
              return lenientOk(onLeg(leg1)) && lenientOk(onLeg(leg2)) && lenientOk(journeyRouteValid(ds.validity, f.route, it));
            }).reduce((m, f) => (!m || f.pence < m.pence || (f.pence === m.pence && f.ticket < m.ticket) ? f : m), null);
            if (!through) continue;
            pairs.add(`${o.crs}|${d.crs}`);
            const splitPence = first.pence + second.pence;
            if (through.pence - splitPence < MIN_SAVING) continue;
            const hub = nameOf(it.hubCrs);
            const route = corridor(o, d);
            const operators = [...new Set([leg1.toc, leg2.toc])].map((t) => tfl.tocName(t));
            const changeRow = {
              from: o.name,
              to: d.name,
              fromCrs: o.crs,
              toCrs: d.crs,
              routeLabel: routeLabels[route] || route,
              window: win.id,
              journeyType: SINGLE,
              operator: operators.join(' / '),
              exampleTrain: {
                dep: hhmm(it.dep), from: o.crs, to: d.crs, returnDep: null,
                change: { at: it.hubCrs, arr: hhmm(leg1.arr), dep: hhmm(leg2.dep) },
              },
              direct: { ticket: ticketText([through]), price: pounds(through.pence) },
              best: { price: pounds(splitPence), legs: [railLeg(o.name, hub, first), railLeg(hub, d.name, second)] },
              saving: pounds(through.pence - splitPence),
              pct: Math.round(((through.pence - splitPence) / through.pence) * 10000) / 100,
              rules: [
                `Change trains at ${hub} (arrive ${hhmm(leg1.arr)}, leave ${hhmm(leg2.dep)}). One ticket covers each train.`,
                'Carry both tickets and check each one is valid on its train.',
              ],
              input: {
                from: o.name, to: d.name, railcard: 'None', travelWindow: CALCULATOR_WINDOW[win.id] || win.id,
                journeyType: SINGLE, londonZones: 'None (Terminus only)', daysLabel: '1 day',
              },
              change: it.hubCrs,
            };
            keep('splits', `${o.crs}|${d.crs}|${win.id}|${SINGLE}|change`, changeRow);
            // For the calculator's Split tickets panel too (TICK-P09-11)
            const changeKey = `${o.crs}-${d.crs}|${win.id}|${SINGLE}`;
            if (!(index.get(changeKey)?.through <= through.pence)) {
              index.set(changeKey, {
                ...index.get(changeKey),
                through: through.pence,
                throughTicket: ticketText([through]),
                throughRailcards: railcardsFor(ds.book, [through]).railcards ?? null,
              });
            }
            indexSplit(changeKey, changeRow);
          }
        }
      }
    }
  }

  const rank = (map, trick) => {
    const rows = [...map.entries()].sort(
      (a, b) => b[1].saving - a[1].saving || b[1].pct - a[1].pct || byText(a[0], b[0])
    );
    const seen = new Set();
    const picked = [];
    for (const [, r] of rows) {
      const k = trick(r);
      if (seen.has(k)) continue;
      seen.add(k);
      picked.push(r);
    }
    return { total: rows.length, rows: picked.slice(0, limit).map((r, n) => ({ rank: n + 1, ...r })) };
  };
  // One row per journey, whichever way round it is travelled
  const trick = (r) => `${[r.from, r.to].sort().join('|')}`;
  const ranked = Object.fromEntries(Object.entries(found).map(([k, m]) => [k, rank(m, trick)]));
  return {
    totals: Object.fromEntries(Object.entries(ranked).map(([k, v]) => [k, v.total])),
    pairs: pairs.size,
    unknownBoj: Object.fromEntries([...unknownBoj].sort((a, b) => byText(a[0], b[0]))),
    ...Object.fromEntries(Object.entries(ranked).map(([k, v]) => [k, v.rows])),
    splitIndex: [...index.entries()]
      .filter(([, e]) => e.split && e.through - e.split.pence >= MIN_SAVING)
      .sort((a, b) => byText(a[0], b[0])),
    all: Object.fromEntries(Object.entries(found).map(([k, m]) => [k, [...m.values()]])),
  };
}
