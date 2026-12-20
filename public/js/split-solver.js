// Stacked ticket solver: for one train's calling points, finds the cheapest legal combination of up to four tickets
// (National Rail singles, contactless pay as you go, and anything else an edge provider adds, such as a bus fare).
//
// Pure and free of the DOM. The data it needs is loaded before the call (`preload`), so `solve` is synchronous.
//
// Model. The journey is a line of nodes: the stops the train calls at, with an optional origin before the first call and an
// optional destination after the last. An edge is one purchase that covers the stretch from one node to a later one. Edges
// come from providers, one per kind of ticket. A split is just two consecutive edges that meet at a stop the train calls at.
// The solver finds the cheapest chain of edges from the first node to the last with at most `maxTickets` edges, by dynamic
// programming over (node, tickets used).
import { checkTier } from './journey-planner.js';
import { priceTicketWithRailcard } from './railcard-splits.js';
import { tflZonalFare, cheapestTflZonePair } from './engine.js';
import { getRdmStationInfo } from './rdm-stations.js';
import { STACK_CORRIDORS, STACK_META, loadStackTiers } from './stack-corridors.js';

// Four tickets never beat three on the 669 sampled trains (scripts/build-stack-oracle.mjs), so the ceiling is three
export const MAX_TICKETS = 3;
// `buses` is true only once a bus provider is registered (see `preload`), so the screen can show a hint until then
export const CAPABILITIES = Object.freeze({
  get buses() {
    return registered.has('bus');
  },
  maxTickets: MAX_TICKETS,
});
/** Nobody should carry three tickets to save 10p: the fewest tickets within this many pence of the cheapest wins "simplest". */
export const SIMPLER_WITHIN_PENCE = 50;
const CONFIDENCE_RANK = { exact: 0, estimate: 1, check: 2 };

/**
 * @typedef {object} Node
 * @property {string} crs
 * @property {string|null} arr   HH:MM
 * @property {string|null} dep   HH:MM
 * @property {number} index
 * @property {boolean} isCall    the train calls here, so a ticket can start or end here
 * @property {boolean} pickUp   passengers can board here
 * @property {boolean} setDown  passengers can alight here
 *
 * @typedef {object} Edge  one purchase covering the stretch from one node to a later one
 * @property {string} from  CRS
 * @property {string} to    CRS
 * @property {number} pence
 * @property {number} [minutes]    extra minutes the passenger spends on this edge (a walk, a wait). Default 0
 * @property {{ok:boolean, reason?:string, nextValidTime?:string|null}} validity  invalid edges are never used
 * @property {'exact'|'estimate'|'check'} confidence
 * @property {string} label
 * @property {string} [type]       'single', 'payg', 'bus', 'walk' ...
 * @property {string} [restriction]
 * @property {number} [tickets]    purchases this edge counts as. Default 1; 0 for something already paid for
 *
 * @typedef {object} EdgeProvider
 * @property {string} id
 * @property {(a: Node, b: Node, ctx: object) => Edge[]} edgesFor  every way of covering a to b (a is before b)
 */

// --- Day context -----------------------------------------------------------------------------------------------------

const parseHHMM = (t) => (/^\d{2}:\d{2}$/.test(t || '') ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);

/** 'weekday' or 'weekend' for a local `YYYY-MM-DDTHH:mm`. Bank holidays follow the weekend rules but are not detected here. */
export function dayTypeOf(departIso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(departIso || '');
  if (!m) return 'weekday';
  const dow = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  return dow === 0 || dow === 6 ? 'weekend' : 'weekday';
}
const monthOf = (departIso) => Number(/^\d{4}-(\d{2})/.exec(departIso || '')?.[1]) || null;

// --- Ticket data -----------------------------------------------------------------------------------------------------

const tierTables = new Map(); // corridor id -> { 'EUS-WFJ': [tier, ...] }
const tierLoads = new Map();

/** Makes a corridor's tickets available to `solve`. The build output does this through `preload`; tests call it directly. */
export function registerTiers(id, tiers) {
  tierTables.set(id, tiers);
}

/** Corridors whose station lists cover both ends of at least one pair of these stops. */
export function corridorsFor(crsList) {
  return Object.entries(STACK_CORRIDORS)
    .filter(([, c]) => crsList.filter((s) => c.stations.includes(s)).length >= 2)
    .map(([id]) => id);
}

// Once the bus module is on main, set this to a function that dynamically imports it. Until then the caller can pass `loadBus`, and buses stay off.
const DEFAULT_BUS_LOADER = null;

/** Loads the ticket tables for the stops. Call, and await, before `solve`. Resolves to the corridor ids it found. */
export async function preload(crsList, { buses = false, busLinks = [], loadBus = DEFAULT_BUS_LOADER } = {}) {
  const ids = corridorsFor(crsList);
  // Bus fares load only when asked for, so the bus code stays out of boot. A missing or failed module leaves buses off.
  const bus =
    buses && loadBus && !registered.has('bus')
      ? Promise.resolve()
          .then(loadBus)
          .then((m) => {
            const create = m.createBusProvider || m.createBusEdgeProvider;
            if (create) registerEdgeProvider('bus', create({ enabled: true, links: busLinks }));
          })
          .catch(() => {})
      : null;
  await bus;
  const zones = tflZones
    ? null
    : import('./tfl-zones.js')
        .then((m) => {
          tflZones = zonesFromTflStations(m.TFL_STATIONS);
        })
        .catch((err) => console.warn('Zone data could not be loaded', err));
  await zones;
  await Promise.all(
    ids.map((id) => {
      if (tierTables.has(id)) return null;
      if (!tierLoads.has(id)) {
        tierLoads.set(
          id,
          loadStackTiers(id)
            .then((mod) => mod && registerTiers(id, mod.STACK_TIERS))
            .catch((err) => {
              tierLoads.delete(id);
              console.warn('Ticket data could not be loaded', err);
            })
        );
      }
      return tierLoads.get(id);
    })
  );
  return ids.filter((id) => tierTables.has(id));
}

function tiersBetween(from, to) {
  for (const table of tierTables.values()) if (table[`${from}-${to}`]) return table[`${from}-${to}`];
  return null;
}

// --- Providers -------------------------------------------------------------------------------------------------------

const railcardNames = () => STACK_META.railcards || [];

/** National Rail single tickets from the corridor tables, tested against the train's departure time and operator. */
export function createRailProvider({ tiersFor = tiersBetween } = {}) {
  return {
    id: 'rail',
    edgesFor(a, b, ctx) {
      if (!a.isCall || !b.isCall) return [];
      const tiers = tiersFor(a.crs, b.crs);
      if (!tiers) return [];
      const out = [];
      for (const tier of tiers) {
        let validity;
        if (tier.tocs && !ctx.operatorCode) {
          // An operator-only ticket cannot be checked without knowing who runs the train
          validity = { ok: false, reason: 'Operator unknown.', nextValidTime: null };
        } else {
          const c = checkTier(tier, a.dep, { dayType: ctx.dayType, operatorCode: ctx.operatorCode });
          validity = { ok: c.valid, reason: c.valid ? undefined : c.reason, nextValidTime: c.nextValidTime };
        }
        let pence = Math.round(tier.price * 100);
        let confidence = 'exact';
        let note = null;
        if (ctx.railcard && ctx.railcard !== 'None') {
          const names = railcardNames();
          const valid = tier.rc == null ? undefined : names.filter((_, i) => tier.rc & (1 << i));
          const priced = priceTicketWithRailcard(tier.price, {
            railcard: ctx.railcard,
            travelWindow: ctx.dayType === 'weekend' ? 'Weekend' : /anytime/i.test(tier.name) ? 'Weekday Peak' : 'Weekday Off-Peak',
            journeyType: 'Single (One-Way)',
            month: ctx.month,
            ticket: tier.name,
            operator: (tier.tocs || []).join('/'),
            kind: 'rail',
            areaOk: true,
            railcards: valid,
          });
          if (priced) {
            pence = Math.round(priced.effectivePrice * 100);
            // Whether a Railcard works on a ticket depends on its area and time rules, which the data only partly holds
            if (priced.railcardApplied) {
              confidence = 'estimate';
              note = priced.reason;
            }
          }
        }
        out.push({
          from: a.crs,
          to: b.crs,
          pence,
          validity,
          confidence,
          label: tier.name,
          type: 'single',
          restriction: tier.code || '',
          ...(note ? { note } : {}),
        });
      }
      return out;
    },
  };
}

/**
 * Contactless pay as you go between two stops in London's fare zones, priced from the TfL zonal fares. It is an estimate:
 * the daily cap, and whether the journey crosses Zone 1, are not modelled here. `zonesOf(crs)` gives the zone numbers a stop
 * is charged in (a boundary station has two), or null when it is outside the zones.
 */
export function createPaygProvider({ zonesOf }) {
  return {
    id: 'payg',
    edgesFor(a, b, ctx) {
      if (!a.isCall || !b.isCall) return [];
      const za = zonesOf(a.crs);
      const zb = zonesOf(b.crs);
      if (!za?.length || !zb?.length) return [];
      const dep = parseHHMM(a.dep);
      const peak = ctx.dayType === 'weekday' && dep != null && ((dep >= 390 && dep < 570) || (dep >= 960 && dep < 1140));
      const pair = cheapestTflZonePair(za, zb, peak ? 'Weekday Peak' : 'Weekday Off-Peak');
      const fare = pair && (tflZonalFare(pair.lo, pair.hi) || pair.fare);
      if (!fare) return [];
      return [
        {
          from: a.crs,
          to: b.crs,
          pence: Math.round(fare[peak ? 'peak' : 'offPeak'] * 100),
          validity: { ok: true },
          confidence: 'estimate',
          label: `Contactless, Zone ${pair.lo === pair.hi ? pair.lo : `${pair.lo} to ${pair.hi}`}`,
          type: 'payg',
          restriction: '',
        },
      ];
    },
  };
}

const registered = new Map();
/** Lets another module offer a provider by name, so the screen never needs to know about it. Buses register as 'bus'. */
export function registerEdgeProvider(id, provider) {
  if (provider) registered.set(id, provider);
  else registered.delete(id);
}

/**
 * Providers the screen can use without building its own: rail, contactless, the bus provider when `buses` is true and one is
 * registered, and `extra`. Pass `zonesOf: null` to leave contactless out.
 */
export function defaultEdgeProviders({ zonesOf = zonesOfCrs, extra = [], buses = false } = {}) {
  return [
    createRailProvider(),
    ...(zonesOf ? [createPaygProvider({ zonesOf })] : []),
    ...(buses && registered.has('bus') ? [registered.get('bus')] : []),
    ...extra,
  ];
}

// --- Step-free -------------------------------------------------------------------------------------------------------

/** Station access from the station data: 'full', 'partial' or 'unknown'. Only 'full' counts as step-free. */
export function stepFreeOfCrs(crs) {
  const v = getRdmStationInfo(crs)?.stepFree;
  return v === 'full' || v === 'partial' ? v : 'unknown';
}
const stepFreeNote = (crs) => {
  const info = getRdmStationInfo(crs);
  if (!info) return `${crs}: no step-free information.`;
  const level = info.stepFree === 'full' ? 'Step-free' : info.stepFree === 'partial' ? 'Partly step-free' : 'Step-free access unknown';
  return `${info.name}: ${level}${info.notes ? `. ${info.notes}` : '.'}`;
};

let tflZones = null; // filled by preload from the TfL zones data

/** Zones a station is charged in, from the TfL zones data once `preload` has run, else the station data ('2/3' gives two). Stations outside the zones give null. */
export function zonesOfCrs(crs) {
  const fromTfl = tflZones?.(crs);
  if (fromTfl) return fromTfl;
  const z = String(getRdmStationInfo(crs)?.zone ?? '');
  return /^[1-6](\/[1-6])?$/.test(z) ? z.split('/').map(Number) : null;
}

// --- Solver ----------------------------------------------------------------------------------------------------------

const worse = (a, b) => CONFIDENCE_RANK[a] > CONFIDENCE_RANK[b];

function buildNodes(calls, origin, destination) {
  const nodes = [];
  const push = (crs, arr, dep, isCall, extra = {}) => nodes.push({ crs, arr, dep, index: nodes.length, isCall, pickUp: true, setDown: true, ...extra });
  if (origin && origin !== calls[0]?.crs) push(origin, null, null, false);
  // pickUp / setDown: false marks a call where passengers cannot board or alight (a driver change, say); absent means they can
  for (const c of calls) push(c.crs, c.arr ?? null, c.dep ?? null, true, { pickUp: c.pickUp !== false, setDown: c.setDown !== false });
  if (destination && destination !== calls.at(-1)?.crs) push(destination, null, null, false);
  return nodes;
}

function pickSimplest(cands) {
  const min = Math.min(...cands.map((c) => c.pence));
  return cands
    .filter((c) => c.pence <= min + SIMPLER_WITHIN_PENCE)
    .reduce((a, b) => (b.tickets < a.tickets || (b.tickets === a.tickets && b.pence < a.pence) ? b : a));
}

/**
 * @param {object} p
 * @param {{crs:string, arr?:string|null, dep?:string|null}[]} p.calls  boarding to alighting, in order
 * @param {string} p.departIso  local YYYY-MM-DDTHH:mm of the boarding departure
 * @param {string} [p.railcard]  'None' or a calculator Railcard id
 * @param {{optimise?:'cheapest'|'fastest'|'simplest', maxTickets?:number, valueOfTimePerHour?:number}} [p.options]
 * @param {EdgeProvider[]} [p.edgeProviders]
 * @param {string|null} [p.operatorCode]  who runs the train (feed code, e.g. 'LM'); operator-only tickets need it
 * @param {string} [p.origin]  where the passenger starts, when not the first call (adds access edges from providers)
 * @param {string} [p.destination]  where the passenger is going, when not the last call
 * @returns {{best: Result|null, alternatives: Result[]}}
 *
 * @typedef {object} Result
 * @property {'single'} journeyType  one-way tickets; savings are against a one-way through fare
 * @property {number} totalPence
 * @property {{from:string,to:string,type:string,pence:number,restriction:string,confidence:string,label:string,minutes:number}[]} tickets
 * @property {number} savingVsThroughPence  against the cheapest single ticket for the whole journey; 0 when there is none
 * @property {number|null} throughPence
 * @property {number} effortMinutes  walking and waiting the plan asks for
 * @property {boolean} effortKnown    false when a ticket's provider could not say how much time it adds
 * @property {number} extraTickets   tickets beyond the first
 * @property {'exact'|'estimate'|'check'} confidence  the least certain ticket
 * @property {string[]} splitAt      CRS where the ticket changes, which the train must call at
 * @property {string[]} notes
 */
export function solve({
  calls,
  departIso,
  railcard = 'None',
  options = {},
  edgeProviders = defaultEdgeProviders(),
  operatorCode = null,
  origin = null,
  destination = null,
}) {
  if (!Array.isArray(calls) || calls.length < 2) return { best: null, alternatives: [] };
  // Tickets here are one-way. A return needs outward and return trains priced together, which is not modelled yet, so it
  // gives no answer rather than a one-way price that would be compared with a return fare.
  const journeyType = options.journeyType === 'return' ? 'return' : 'single';
  if (journeyType === 'return') return { best: null, alternatives: [], journeyType, unsupported: 'Return journeys are not priced yet.' };
  const maxTickets = Math.max(1, Math.min(MAX_TICKETS, Math.floor(options.maxTickets ?? 3)));
  const optimise = options.optimise || 'cheapest';
  const penceOfMinute = ((options.valueOfTimePerHour ?? 0) * 100) / 60;
  const ctx = { dayType: dayTypeOf(departIso), month: monthOf(departIso), railcard, operatorCode, options, departIso };
  const nodes = buildNodes(calls, origin, destination);
  const N = nodes.length;
  // One-tap step-free mode: a ticket whose start or end is not known to be step-free is dropped, never guessed
  const stepFreeOf = options.stepFreeOf || stepFreeOfCrs;
  const needStepFree = Boolean(options.stepFree);
  // Only where the passenger actually gets on or off matters: the ends of the journey and of the train. A split stop is not one,
  // because they stay on board there.
  const firstCall = nodes.findIndex((n) => n.isCall);
  const lastCall = N - 1 - [...nodes].reverse().findIndex((n) => n.isCall);
  const access = new Set([0, N - 1, firstCall, lastCall]);
  const accessCrs = new Set([...access].map((idx) => nodes[idx].crs));
  // A ticket's status counts only the stations where the passenger boards or alights, not a split stop they stay on board at
  const ticketStepFree = (e) => {
    const ends = [e.from, e.to].filter((crs) => accessCrs.has(crs)).map(stepFreeOf);
    return ends.every((v) => v === 'full') ? 'full' : ends.includes('unknown') ? 'unknown' : 'partial';
  };
  const okStepFree = (idx) => !access.has(idx) || stepFreeOf(nodes[idx].crs) === 'full';

  // An unknown time never beats a known one when ranking by speed
  const UNKNOWN_MINUTES = 1e4;
  const score = (e) =>
    optimise === 'fastest' ? (e.minutes ?? UNKNOWN_MINUTES) * 1e7 + e.pence : e.pence + (e.minutes || 0) * penceOfMinute;

  // Every usable edge, cheapest per (pair, ticket count) so that "simplest" can still choose
  const edges = Array.from({ length: N }, () => Array.from({ length: N }, () => []));
  for (let i = 0; i < N - 1; i++) {
    for (let j = i + 1; j < N; j++) {
      const best = new Map();
      // Tickets start where passengers can board and end where they can alight, which is what makes a split stop legal
      if (!nodes[i].pickUp || !nodes[j].setDown) continue;
      const pairCtx = { ...ctx, tapMinute: parseHHMM(nodes[i].arr ?? nodes[i].dep), dayTaps: options.dayTaps || [], stepFree: needStepFree };
      if (needStepFree && !(okStepFree(i) && okStepFree(j))) continue;
      for (const p of edgeProviders) {
        for (const e of p.edgesFor(nodes[i], nodes[j], pairCtx) || []) {
          if (!e?.validity?.ok || !Number.isFinite(e.pence) || e.pence < 0) continue;
          const tickets = e.tickets ?? 1;
          // minutes: null means the provider does not know. It ranks as 0 but the result says the effort is not fully known
          const cost = score(e);
          const cur = best.get(tickets);
          if (!cur || cost < cur.cost) best.set(tickets, { cost, edge: { minutes: 0, tickets, ...e } });
        }
      }
      edges[i][j] = [...best.values()].map((v) => v.edge);
    }
  }

  // Dynamic programme. cost[j][k]: cheapest way to reach node j having bought k tickets.
  // 'fastest' puts walking and waiting first and money second.
  const INF = Infinity;
  const cost = Array.from({ length: N }, () => new Array(maxTickets + 1).fill(INF));
  const back = Array.from({ length: N }, () => new Array(maxTickets + 1).fill(null));
  cost[0][0] = 0;
  for (let j = 1; j < N; j++) {
    for (let i = 0; i < j; i++) {
      for (const e of edges[i][j]) {
        for (let k = 0; k + e.tickets <= maxTickets; k++) {
          if (cost[i][k] === INF) continue;
          const kk = k + e.tickets;
          // A ticket count of zero (something already paid for) must not loop: it still moves forward a node
          const c = cost[i][k] + score(e);
          if (c < cost[j][kk]) {
            cost[j][kk] = c;
            back[j][kk] = { i, k, e };
          }
        }
      }
    }
  }

  const trace = (k) => {
    const legs = [];
    let j = N - 1;
    let kk = k;
    while (j > 0) {
      const b = back[j][kk];
      legs.push(b.e);
      j = b.i;
      kk = b.k;
    }
    return legs.reverse();
  };
  const plans = [];
  for (let k = 0; k <= maxTickets; k++) {
    if (cost[N - 1][k] === INF) continue;
    const legs = trace(k);
    plans.push({ k, legs, pence: legs.reduce((s, e) => s + e.pence, 0), minutes: legs.reduce((s, e) => s + (e.minutes || 0), 0), score: cost[N - 1][k] });
  }
  if (!plans.length) return { best: null, alternatives: [] };

  // The cheapest single purchase for the whole journey is what every saving is measured against
  const through = edges[0][N - 1].filter((e) => e.tickets === 1).reduce((m, e) => (m == null || e.pence < m ? e.pence : m), null);

  const pick = (list) => {
    if (optimise === 'simplest') return pickSimplest(list.map((p) => ({ ...p, tickets: p.legs.reduce((s, e) => s + e.tickets, 0) })));
    return list.reduce((a, b) => (b.score < a.score || (b.score === a.score && b.legs.length < a.legs.length) ? b : a));
  };
  const chosen = pick(plans);
  const result = (p) => {
    const splitAt = p.legs.slice(0, -1).map((e) => e.to).filter((crs) => nodes.some((n) => n.crs === crs && n.isCall));
    const confidence = p.legs.reduce((c, e) => (worse(e.confidence, c) ? e.confidence : c), 'exact');
    const notes = [];
    if (splitAt.length) notes.push(`The train must call at ${splitAt.join(', ')}. Stay on board and keep every ticket.`);
    for (const e of p.legs) if (e.note) notes.push(e.note);
    if (p.legs.some((e) => e.type === 'payg')) notes.push('Contactless prices are estimates. Touch in and out with the same card, and check the fare on the day.');
    if (through == null) notes.push('There is no single ticket for the whole journey to compare with.');
    return {
      journeyType,
      totalPence: p.pence,
      tickets: p.legs.map((e) => ({
        from: e.from,
        to: e.to,
        type: e.type || 'single',
        pence: e.pence,
        restriction: e.restriction || '',
        confidence: e.confidence,
        label: e.label,
        minutes: e.minutes === null ? null : e.minutes || 0,
        stepFree: ticketStepFree(e),
        stepFreeNotes: [stepFreeNote(e.from), stepFreeNote(e.to)],
      })),
      throughPence: through,
      savingVsThroughPence: through == null ? 0 : Math.max(0, through - p.pence),
      effortMinutes: p.minutes,
      effortKnown: p.legs.every((e) => e.minutes !== null),
      extraTickets: Math.max(0, p.legs.length - 1),
      confidence,
      splitAt,
      notes,
    };
  };
  const alternatives = plans
    .filter((p) => p !== chosen && p.legs.length !== chosen.legs.length)
    .sort((a, b) => a.score - b.score)
    .map(result);
  return { best: result(chosen), alternatives };
}

/** Alternative `zonesOf` built from the TfL station list (tuple rows: name, zone, ..., crs at 10). Zone strings such as '2/3' give two zones. */
export function zonesFromTflStations(stations) {
  const byCrs = new Map();
  for (const s of stations || []) {
    const crs = Array.isArray(s) ? s[10] : s.crs;
    const zone = Array.isArray(s) ? s[1] : s.zone;
    if (!crs || !/^[1-6](\/[1-6])?$/.test(String(zone))) continue;
    byCrs.set(crs, String(zone).split('/').map(Number));
  }
  return (crs) => byCrs.get(crs) || null;
}
