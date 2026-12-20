/**
 * Cross-corridor multi-leg journey composer (TICK-P13-08, ADR-0009).
 *
 * Strictly lazy-loaded outside the calculator boot bundle (do NOT statically import
 * this module in engine.js, app.js, or index.html).
 *
 * Composes Leg A (origin corridor -> London hub) + Cross-London connector
 * (via pathfinder.js with explicit maxWalkMin) + Leg B (London hub -> destination corridor)
 * without fabricating through fares. Intra-London pairs delegate directly to pathfinder.js.
 */
import {
  DEFAULT_MAX_WALK_MIN,
  FARE_PROVENANCE,
  ROUTE_META,
  STATION_BY_NAME,
  clampWalkMinutes,
  normalizeRailcardId,
  pricingWindow,
  round2,
  stationRoutes,
} from './data.js';
import { LONDON_NODES } from './london-graph.js';
import { findCrossLondonRoutes } from './pathfinder.js';
import { resolveStation } from './tfl-lookup.js';
import { evaluateJourney } from './engine.js';

const MAX_HUB_PAIRS = 6;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;

const CORRIDOR_HUBS = Object.freeze({
  WCML: Object.freeze([{ station: 'London Euston', node: 'EUS' }]),
  ECML: Object.freeze([
    { station: "London King's Cross", node: 'KGX' },
    { station: 'London St Pancras', node: 'STP' },
  ]),
  MML: Object.freeze([
    { station: 'London St Pancras', node: 'STP' },
    { station: 'London Bridge', node: 'LBG' },
  ]),
  BML: Object.freeze([
    { station: 'London Victoria', node: 'VIC' },
    { station: 'London Bridge', node: 'LBG' },
    { station: 'London St Pancras', node: 'STP' },
  ]),
  SWML: Object.freeze([{ station: 'London Waterloo', node: 'WAT' }]),
  PDL: Object.freeze([{ station: 'London Waterloo', node: 'WAT' }]),
  WRL: Object.freeze([{ station: 'London Waterloo', node: 'WAT' }]),
  GWML: Object.freeze([{ station: 'London Paddington', node: 'PAD' }]),
  GEML: Object.freeze([{ station: 'London Liverpool Street', node: 'LST' }]),
  SEML: Object.freeze([
    { station: 'London Charing Cross', node: 'CHX' },
    { station: 'London Bridge', node: 'LBG' },
  ]),
  HS1: Object.freeze([{ station: 'London St Pancras', node: 'STP' }]),
});

const FOLD_NAME = (s) =>
  String(s || '')
    .replace(CONTROL_CHAR_RE, '')
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/^london\s+/, '')
    .replace(/[.\-\u2013\u2014_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const NODE_ID_BY_NAME = (() => {
  const map = new Map();
  for (const [id, node] of Object.entries(LONDON_NODES)) {
    const key = FOLD_NAME(node.name);
    if (key && !map.has(key)) map.set(key, id);
  }
  // Common TfL/NR alias variants
  if (Object.hasOwn(LONDON_NODES, 'KGX')) map.set('kings cross', 'KGX');
  if (Object.hasOwn(LONDON_NODES, 'STP')) map.set('st pancras', 'STP');
  if (Object.hasOwn(LONDON_NODES, 'HMD')) map.set('hammersmith', 'HMD');
  return map;
})();

const ROUTE_RAIL_LABEL = Object.freeze({
  WCML: 'WCML National Rail',
  ECML: 'ECML National Rail',
  MML: 'Thameslink / EMR',
  BML: 'Southern / Thameslink',
  SWML: 'South Western Railway',
  PDL: 'South Western Railway',
  WRL: 'South Western Railway',
  GWML: 'GWR / Elizabeth line',
  GEML: 'Greater Anglia / Elizabeth line',
  SEML: 'Southeastern',
  HS1: 'Southeastern High Speed',
  TL: 'Thameslink',
  XR: 'Elizabeth line',
});

const cleanName = (s) => String(s || '').replace(CONTROL_CHAR_RE, '').trim();

const isKnownNode = (id) => typeof id === 'string' && Object.hasOwn(LONDON_NODES, id);

/** Resolves a station object or ID string to a node ID in london-graph.js, or null. */
export function resolveCrossCorridorNodeId(stn) {
  if (!stn) return null;
  if (typeof stn === 'string') {
    const upper = stn.trim().toUpperCase();
    if (isKnownNode(upper)) return upper;
    const resolved = resolveStation(stn);
    if (resolved) return resolveCrossCorridorNodeId(resolved);
    return NODE_ID_BY_NAME.get(FOLD_NAME(stn)) || null;
  }
  if (typeof stn.crs === 'string' && isKnownNode(stn.crs.toUpperCase())) {
    return stn.crs.toUpperCase();
  }
  const byName = NODE_ID_BY_NAME.get(FOLD_NAME(stn.name));
  if (byName) return byName;
  if (stn.nearestTube?.name) {
    const byTube = NODE_ID_BY_NAME.get(FOLD_NAME(stn.nearestTube.name));
    if (byTube && stn.nearestTube.distM === 0) return byTube;
  }
  return null;
}

/** Lists London interchange hubs serving a station's corridor(s). */
export function corridorTerminals(stn) {
  if (!stn) return [];
  const nodeId = resolveCrossCorridorNodeId(stn);
  if (stn.route === 'CROSS') {
    return nodeId ? [{ station: stn.id || stn.name, node: nodeId, isStationDirect: true }] : [];
  }
  if (stn.order === 1 && nodeId) {
    return [{ station: stn.name, node: nodeId, isStationDirect: true }];
  }
  const seen = new Set();
  const out = [];
  for (const r of stationRoutes(stn)) {
    const hubs = Object.hasOwn(CORRIDOR_HUBS, r) ? CORRIDOR_HUBS[r] : [];
    for (const h of hubs) {
      if (seen.has(h.node)) continue;
      seen.add(h.node);
      out.push({ ...h, route: r, isStationDirect: false });
    }
  }
  return out;
}

function normalizeInputStation(raw) {
  if (!raw) return null;
  if (typeof raw === 'object' && raw.name && raw.route) return raw;
  if (typeof raw === 'string') return resolveStation(raw);
  return null;
}

function makeRailLeg(fromStn, toStn, evalRes) {
  const route = evalRes?.route || toStn.route || fromStn.route;
  const operator = evalRes?.winner?.operator || '';
  const line =
    route === 'HS1' && /not valid on hs1/i.test(operator)
      ? 'Southeastern (classic, not HS1)'
      : ROUTE_RAIL_LABEL[route] || ROUTE_META[route]?.label || 'National Rail';
  const mode = route === 'XR' ? 'EL' : 'NR';
  const fareGbp = evalRes?.winner?.daily != null && Number.isFinite(evalRes.winner.daily)
    ? round2(evalRes.winner.daily)
    : null;
  const provenance =
    fareGbp == null
      ? FARE_PROVENANCE.CHECK_CONTACTLESS
      : evalRes?.provenance || evalRes?.winner?.provenance || FARE_PROVENANCE.VERIFIED;
  return {
    from: fromStn.crs || fromStn.name,
    fromName: cleanName(fromStn.name),
    to: toStn.crs || toStn.name,
    toName: cleanName(toStn.name),
    mode,
    line,
    mins: null,
    stops: Math.max(1, Math.abs((fromStn.order ?? 1) - (toStn.order ?? 1))),
    fareGbp,
    provenance,
    ticket: evalRes?.winner?.ticket || (fareGbp == null ? 'Check contactless / BR Fares' : ''),
    operator,
    route,
    singleLegWarning: Boolean(evalRes?.singleLegWarning),
  };
}

function mapPathWindow(rawWindow) {
  const w = pricingWindow(rawWindow);
  return w === 'Weekday Peak' ? 'peak' : 'offPeak';
}

function formatTransferNote(osi) {
  const mins = Number.isFinite(osi.maxMins) ? ` within ${osi.maxMins} min` : '';
  if (osi.transferType === 'same-station') {
    return `Change at ${cleanName(osi.fromName)} (inside the station).`;
  }
  if (osi.transferType === 'free-out-of-station') {
    return `Free transfer outside barriers: ${cleanName(osi.fromName)} to ${cleanName(osi.toName)} — tap back in${mins}.`;
  }
  return `Walk between ${cleanName(osi.fromName)} and ${cleanName(osi.toName)} (${osi.walkMins} min).`;
}

function buildOptionSignature(legs, totalGbp, crossMins) {
  const legSig = legs.map((l) => `${l.from}>${l.to}:${l.mode}:${l.line}`).join('|');
  const farePart = totalGbp == null ? 'null' : totalGbp.toFixed(2);
  return `${legSig}#${farePart}#${crossMins}`;
}

function combineProvenance(legs, isDirectThrough) {
  if (legs.some((l) => l.fareGbp == null || l.provenance === FARE_PROVENANCE.CHECK_CONTACTLESS)) {
    return FARE_PROVENANCE.CHECK_CONTACTLESS;
  }
  if (isDirectThrough && legs.length === 1 && legs[0].provenance === FARE_PROVENANCE.VERIFIED) {
    return FARE_PROVENANCE.VERIFIED;
  }
  return FARE_PROVENANCE.ZONE_ESTIMATE;
}

function extractStepFreeNotes(crossSummary, fromStn, toStn) {
  const notes = [];
  if (crossSummary?.stepFree === false && Array.isArray(crossSummary.nonStepFreeStations) && crossSummary.nonStepFreeStations.length) {
    const list = crossSummary.nonStepFreeStations.map((s) => cleanName(s.name || s.id)).join(', ');
    notes.push(`Check step-free access at: ${list}.`);
  }
  for (const stn of [fromStn, toStn]) {
    if (stn?.stepFree === 'none') {
      notes.push(`${cleanName(stn.name)} is not step-free — check alternative stations or assistance.`);
    } else if (stn?.stepFree === 'partial') {
      notes.push(`${cleanName(stn.name)} has partial step-free access — check platform details before travelling.`);
    } else if (stn?.stepFree === 'unknown' && stn?.isNr) {
      notes.push(`Step-free access at ${cleanName(stn.name)} is not confirmed.`);
    }
  }
  return notes;
}

function summarizeTransferNotes(crossSummary, startHubNode, endHubNode) {
  const notes = [];
  const osis = Array.isArray(crossSummary?.osiInterchanges) ? crossSummary.osiInterchanges : [];
  for (const osi of osis) notes.push(formatTransferNote(osi));
  const pinks = Array.isArray(crossSummary?.pinkCardReaderStations) ? crossSummary.pinkCardReaderStations : [];
  if (pinks.length > 0) {
    notes.push(`Touch a pink card reader at ${pinks.map(cleanName).join(', ')} to confirm your route avoids Zone 1.`);
  }
  if (!notes.length) {
    const crossLegs = Array.isArray(crossSummary?.legs) ? crossSummary.legs : [];
    const seenChanges = new Set();
    let pendingChanges = [];
    const flushChanges = () => {
      if (pendingChanges.length > 0) {
        notes.push(`Change at ${pendingChanges.join(', ')}.`);
        pendingChanges = [];
      }
    };
    for (let i = 0; i < crossLegs.length; i++) {
      const leg = crossLegs[i];
      if (leg.mode === 'WALK') {
        flushChanges();
        const fromName = cleanName(leg.fromName || leg.from);
        const toName = cleanName(leg.toName || leg.to);
        const minsPart = leg.mins > 0 ? ` (${leg.mins} min)` : '';
        notes.push(`Walk from ${fromName} to ${toName}${minsPart}.`);
      } else if (i > 0 && crossLegs[i - 1].mode !== 'WALK') {
        const via = cleanName(leg.fromName || leg.from);
        if (via && !seenChanges.has(via)) {
          seenChanges.add(via);
          pendingChanges.push(via);
        }
      }
    }
    flushChanges();
    if (!notes.length && crossLegs.length === 0 && startHubNode && endHubNode && startHubNode !== endHubNode) {
      const a = LONDON_NODES[startHubNode]?.name || startHubNode;
      const b = LONDON_NODES[endHubNode]?.name || endHubNode;
      const walk = crossSummary?.walkMins > 0 ? ` (${crossSummary.walkMins} min walk)` : '';
      notes.push(`Change in London between ${cleanName(a)} and ${cleanName(b)}${walk}.`);
    }
  }
  return notes;
}

function buildPlainSummary({ fastest, cheapest, sameRoute, provenance, isIntraLondon, isDirectThrough }) {
  if (isDirectThrough) {
    return fastest.totalGbp != null
      ? `Direct through-route available — £${fastest.totalGbp.toFixed(2)} (${provenance === FARE_PROVENANCE.VERIFIED ? 'verified fare' : 'check details'}).`
      : 'Direct route — check contactless or BR Fares for exact fare.';
  }
  if (provenance === FARE_PROVENANCE.CHECK_CONTACTLESS || fastest.totalGbp == null || cheapest.totalGbp == null) {
    return isIntraLondon
      ? 'Check contactless / TfL Single Fare Finder — exact fare is not stored locally.'
      : 'Split across London hubs — check contactless for this leg before travelling.';
  }
  if (sameRoute) {
    const via = fastest.viaLabel ? ` via ${fastest.viaLabel}` : '';
    return `Combined estimate${via}: £${fastest.totalGbp.toFixed(2)} (${fastest.crossMins} min across London).`;
  }
  const saving = round2(fastest.totalGbp - cheapest.totalGbp);
  const extraMins = cheapest.crossMins - fastest.crossMins;
  if (saving > 0) {
    const timePart = extraMins > 0 ? ` for +${extraMins} min` : '';
    const via = cheapest.viaLabel ? ` via ${cheapest.viaLabel}` : '';
    return `Save £${saving.toFixed(2)}${timePart}${via} (combined estimate £${cheapest.totalGbp.toFixed(2)} vs £${fastest.totalGbp.toFixed(2)}).`;
  }
  return `Fastest option via ${fastest.viaLabel || 'London'} (£${fastest.totalGbp.toFixed(2)}, ${fastest.crossMins} min across London).`;
}

function buildLegInput(baseInput, fromId, toId) {
  return {
    ...baseInput,
    from: fromId,
    to: toId,
    fromTflName: undefined,
    toTflName: undefined,
    londonZones: 'None (Terminus only)',
  };
}

function wrapIntraLondonResult(fromNode, toNode, fromStn, toStn, pfRes, maxWalkMin) {
  if (!pfRes || !pfRes.ok) {
    return {
      ok: false,
      from: cleanName(fromStn.name),
      to: cleanName(toStn.name),
      isCrossCorridor: false,
      isIntraLondon: true,
      isDirectThrough: false,
      maxWalkMin,
      provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
      error: pfRes?.error || 'Could not compute an intra-London route for this pair.',
    };
  }
  const wrap = (summary) => {
    const legs = (summary.legs || []).map((l) => ({
      ...l,
      fareGbp: summary.fareGbp ?? null,
      provenance: summary.provenance || FARE_PROVENANCE.ZONE_ESTIMATE,
    }));
    const transferNotes = summarizeTransferNotes(summary, fromNode, toNode);
    const stepFreeNotes = extractStepFreeNotes(summary, fromStn, toStn);
    const viaLabel = summary.avoidsZone1 ? 'orbital route (avoids Zone 1)' : summary.modeMix;
    return {
      viaLabel,
      fromHub: fromNode,
      toHub: toNode,
      totalGbp: summary.fareGbp != null && Number.isFinite(summary.fareGbp) ? round2(summary.fareGbp) : null,
      crossFareGbp: summary.fareGbp != null && Number.isFinite(summary.fareGbp) ? round2(summary.fareGbp) : null,
      crossMins: summary.totalMins ?? 0,
      walkMins: summary.walkMins ?? 0,
      avoidsZone1: Boolean(summary.avoidsZone1),
      transferType: summary.transferType || 'same-station',
      provenance: summary.provenance || FARE_PROVENANCE.ZONE_ESTIMATE,
      pinkCardReaderStations: summary.pinkCardReaderStations || [],
      osiInterchanges: summary.osiInterchanges || [],
      transferNotes,
      stepFreeNotes,
      legs,
      singleLegWarning: false,
      signature: buildOptionSignature(legs, summary.fareGbp ?? null, summary.totalMins ?? 0),
    };
  };

  const fastest = wrap(pfRes.fastest);
  const cheapest = wrap(pfRes.cheapest);
  const cheapestWithWalk = pfRes.cheapestWithWalk ? wrap(pfRes.cheapestWithWalk) : null;
  const sameRoute = Boolean(pfRes.sameRoute || fastest.signature === cheapest.signature);
  const options = sameRoute ? [fastest] : [fastest, cheapest];
  if (cheapestWithWalk && !options.some((o) => o.signature === cheapestWithWalk.signature)) {
    options.push(cheapestWithWalk);
  }
  const provenance = pfRes.provenance || fastest.provenance;
  return {
    ok: true,
    from: cleanName(fromStn.name),
    to: cleanName(toStn.name),
    isCrossCorridor: false,
    isIntraLondon: true,
    isDirectThrough: false,
    maxWalkMin,
    provenance,
    sameRoute,
    summary: buildPlainSummary({ fastest, cheapest, sameRoute, provenance, isIntraLondon: true, isDirectThrough: false }),
    fastest,
    cheapest,
    cheapestWithWalk,
    options,
    legs: cheapest.legs,
    pinkCardReaderStations: cheapest.pinkCardReaderStations,
    osiInterchanges: cheapest.osiInterchanges,
    transferNotes: cheapest.transferNotes,
    stepFreeNotes: cheapest.stepFreeNotes,
    throughTicketNote: null,
    singleLegWarning: false,
  };
}

/**
 * Composes cross-corridor (or intra-London / direct through) station-to-station itineraries.
 *
 * @param {object|string} fromRaw - Station object or station ID string
 * @param {object|string} toRaw - Station object or station ID string
 * @param {object} [input] - Journey input options (railcard, travelWindow, daysLabel, journeyType, maxWalkMin, ticketMedia)
 * @param {object} [deps] - Optional injected collaborators { evalLeg, findCrossRoute, stepFreeByNode }
 */
export function composeCrossCorridorJourney(fromRaw, toRaw, input = {}, deps = {}) {
  const fromStn = normalizeInputStation(fromRaw);
  const toStn = normalizeInputStation(toRaw);
  const maxWalkMin = clampWalkMinutes(input.maxWalkMin ?? deps.maxWalkMin, DEFAULT_MAX_WALK_MIN);

  if (!fromStn || !toStn) {
    return {
      ok: false,
      from: cleanName(typeof fromRaw === 'string' ? fromRaw : fromRaw?.name),
      to: cleanName(typeof toRaw === 'string' ? toRaw : toRaw?.name),
      isCrossCorridor: false,
      isIntraLondon: false,
      isDirectThrough: false,
      maxWalkMin,
      provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
      error: 'One or both stations are not in the bundled rail or London dataset.',
    };
  }

  const baseInput = {
    railcard: normalizeRailcardId(input.railcard),
    travelWindow: pricingWindow(input.travelWindow || 'Weekday Off-Peak'),
    londonZones: 'None (Terminus only)',
    daysLabel: input.daysLabel || '1 day',
    journeyType: input.journeyType || 'Return (Same Day)',
    ticketFormat: input.ticketFormat || 'all',
    avoidShortStart: Boolean(input.avoidShortStart),
    stepFree: Boolean(input.stepFree),
    maxWalkMin,
  };
  const evalLeg =
    typeof deps.evalLeg === 'function'
      ? deps.evalLeg
      : (legInput) =>
          evaluateJourney(legInput, {
            skipNearbyTip: true,
            skipBreakeven: true,
            skipOpenReturnTip: true,
            includePricedFares: false,
            maxWalkMin,
          });
  const findCrossRoute = typeof deps.findCrossRoute === 'function' ? deps.findCrossRoute : findCrossLondonRoutes;
  const pfOpts = {
    window: mapPathWindow(baseInput.travelWindow),
    railcard: baseInput.railcard,
    ticketMedia: input.ticketMedia || 'contactless',
    maxWalkMin, // ALWAYS pass explicit maxWalkMin (pathfinder defaults omitted value to 30)
    stepFreeByNode: deps.stepFreeByNode,
  };

  const fromId = fromStn.id || fromStn.name;
  const toId = toStn.id || toStn.name;
  if (fromId === toId) {
    return {
      ok: false,
      from: cleanName(fromStn.name),
      to: cleanName(toStn.name),
      isCrossCorridor: false,
      isIntraLondon: false,
      isDirectThrough: false,
      maxWalkMin,
      provenance: FARE_PROVENANCE.VERIFIED,
      error: 'Select two different stations to compare routes.',
    };
  }

  // 1. Intra-London pairs delegate directly to pathfinder.js
  if (fromStn.route === 'CROSS' && toStn.route === 'CROSS') {
    const fromNode = resolveCrossCorridorNodeId(fromStn);
    const toNode = resolveCrossCorridorNodeId(toStn);
    if (!fromNode || !toNode) {
      return {
        ok: false,
        from: cleanName(fromStn.name),
        to: cleanName(toStn.name),
        isCrossCorridor: false,
        isIntraLondon: true,
        isDirectThrough: false,
        maxWalkMin,
        provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
        error: 'Exact London routing node is not mapped for one or both stations — check TfL Single Fare Finder.',
      };
    }
    return wrapIntraLondonResult(fromNode, toNode, fromStn, toStn, findCrossRoute(fromNode, toNode, pfOpts), maxWalkMin);
  }

  // 2. Direct single-corridor or verified through-route (e.g. Reading -> Shenfield XR, Luton -> Brighton TL)
  const bothOuterOrTerminus = fromStn.route !== 'CROSS' && toStn.route !== 'CROSS';
  if (bothOuterOrTerminus) {
    const directEval = evalLeg({ ...baseInput, from: fromId, to: toId });
    if (directEval && directEval.route !== 'MISMATCH' && directEval.winner?.daily != null) {
      const leg = makeRailLeg(fromStn, toStn, directEval);
      const provenance = directEval.provenance || FARE_PROVENANCE.VERIFIED;
      const opt = {
        viaLabel: directEval.route,
        fromHub: null,
        toHub: null,
        totalGbp: leg.fareGbp,
        crossFareGbp: 0,
        crossMins: 0,
        walkMins: 0,
        avoidsZone1: false,
        transferType: 'same-station',
        provenance,
        pinkCardReaderStations: [],
        osiInterchanges: [],
        transferNotes: [],
        stepFreeNotes: extractStepFreeNotes(null, fromStn, toStn),
        legs: [leg],
        singleLegWarning: leg.singleLegWarning,
        signature: buildOptionSignature([leg], leg.fareGbp, 0),
      };
      return {
        ok: true,
        from: cleanName(fromStn.name),
        to: cleanName(toStn.name),
        isCrossCorridor: false,
        isIntraLondon: false,
        isDirectThrough: true,
        maxWalkMin,
        provenance,
        sameRoute: true,
        summary: buildPlainSummary({
          fastest: opt,
          cheapest: opt,
          sameRoute: true,
          provenance,
          isIntraLondon: false,
          isDirectThrough: true,
        }),
        fastest: opt,
        cheapest: opt,
        cheapestWithWalk: null,
        options: [opt],
        legs: [leg],
        pinkCardReaderStations: [],
        osiInterchanges: [],
        transferNotes: [],
        stepFreeNotes: opt.stepFreeNotes,
        throughTicketNote: null,
        singleLegWarning: leg.singleLegWarning,
      };
    }
  }

  // 3. Multi-leg cross-corridor composition via corridor hubs + pathfinder.js
  const startHubs = corridorTerminals(fromStn);
  const endHubs = corridorTerminals(toStn);
  if (!startHubs.length || !endHubs.length) {
    return {
      ok: false,
      from: cleanName(fromStn.name),
      to: cleanName(toStn.name),
      isCrossCorridor: true,
      isIntraLondon: false,
      isDirectThrough: false,
      maxWalkMin,
      provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
      error: 'No London interchange hub is mapped for one or both stations.',
    };
  }

  const railLegCache = new Map();
  const evalRailCached = (fId, tId) => {
    const k = `${fId}\0${tId}`;
    if (railLegCache.has(k)) return railLegCache.get(k);
    const res = evalLeg(buildLegInput(baseInput, fId, tId));
    railLegCache.set(k, res);
    return res;
  };

  const candidates = [];
  const seenSigs = new Set();
  const pairLimit = [];
  for (const sHub of startHubs) {
    for (const eHub of endHubs) {
      pairLimit.push([sHub, eHub]);
      if (pairLimit.length >= MAX_HUB_PAIRS) break;
    }
    if (pairLimit.length >= MAX_HUB_PAIRS) break;
  }

  const isReturnTrip = baseInput.journeyType !== 'Single (One-Way)';
  const legMult = isReturnTrip ? 2 : 1;

  for (const [sHub, eHub] of pairLimit) {
    const legA = sHub.isStationDirect ? null : makeRailLeg(fromStn, STATION_BY_NAME.get(sHub.station) || { name: sHub.station, crs: sHub.node }, evalRailCached(fromId, sHub.station));
    const legB = eHub.isStationDirect ? null : makeRailLeg(STATION_BY_NAME.get(eHub.station) || { name: eHub.station, crs: eHub.node }, toStn, evalRailCached(eHub.station, toId));

    const crossSummaries = [];
    if (sHub.node === eHub.node) {
      crossSummaries.push({
        totalMins: 0,
        walkMins: 0,
        fareGbp: 0,
        provenance: FARE_PROVENANCE.VERIFIED,
        avoidsZone1: false,
        modeMix: 'Same hub',
        transferType: 'same-station',
        pinkCardReaderStations: [],
        osiInterchanges: [],
        legs: [],
      });
    } else {
      const pf = findCrossRoute(sHub.node, eHub.node, pfOpts);
      if (!pf || !pf.ok) continue;
      if (pf.fastest) crossSummaries.push(pf.fastest);
      if (pf.cheapest && pf.cheapest.signature !== pf.fastest?.signature) crossSummaries.push(pf.cheapest);
      if (
        pf.cheapestWithWalk &&
        pf.cheapestWithWalk.signature !== pf.fastest?.signature &&
        pf.cheapestWithWalk.signature !== pf.cheapest?.signature
      ) {
        crossSummaries.push(pf.cheapestWithWalk);
      }
    }

    for (const cross of crossSummaries) {
      const crossSingle = cross.fareGbp != null && Number.isFinite(cross.fareGbp) ? cross.fareGbp : null;
      const crossFareGbp = crossSingle != null ? round2(crossSingle * legMult) : null;
      const crossProv = cross.fareGbp == null ? FARE_PROVENANCE.CHECK_CONTACTLESS : cross.provenance || FARE_PROVENANCE.ZONE_ESTIMATE;
      const crossLegs = (cross.legs || []).map((l) => ({
        ...l,
        fareGbp: crossSingle,
        provenance: crossProv,
      }));
      const legs = [...(legA ? [legA] : []), ...crossLegs, ...(legB ? [legB] : [])];
      const allFaresFinite =
        (!legA || Number.isFinite(legA.fareGbp)) &&
        (!legB || Number.isFinite(legB.fareGbp)) &&
        Number.isFinite(crossFareGbp);
      const totalGbp = allFaresFinite
        ? round2((legA?.fareGbp || 0) + (crossFareGbp || 0) + (legB?.fareGbp || 0))
        : null;
      const provenance = combineProvenance(legs, false);
      const sig = buildOptionSignature(legs, totalGbp, cross.totalMins ?? 0);
      if (seenSigs.has(sig)) continue;
      seenSigs.add(sig);

      const hubAName = cleanName(LONDON_NODES[sHub.node]?.name || sHub.station);
      const hubBName = cleanName(LONDON_NODES[eHub.node]?.name || eHub.station);
      const viaLabel = sHub.node === eHub.node ? hubAName : `${hubAName} → ${hubBName}`;
      candidates.push({
        viaLabel,
        fromHub: sHub.node,
        toHub: eHub.node,
        totalGbp,
        crossFareGbp,
        legAFareGbp: legA?.fareGbp ?? 0,
        legBFareGbp: legB?.fareGbp ?? 0,
        crossMins: cross.totalMins ?? 0,
        crossLegCount: crossLegs.length,
        walkMins: cross.walkMins ?? 0,
        avoidsZone1: Boolean(cross.avoidsZone1),
        transferType: cross.transferType || 'same-station',
        provenance,
        pinkCardReaderStations: cross.pinkCardReaderStations || [],
        osiInterchanges: cross.osiInterchanges || [],
        transferNotes: summarizeTransferNotes(cross, sHub.node, eHub.node),
        stepFreeNotes: extractStepFreeNotes(cross, fromStn, toStn),
        legs,
        singleLegWarning: Boolean(legA?.singleLegWarning || legB?.singleLegWarning),
        signature: sig,
      });
    }
  }

  if (!candidates.length) {
    return {
      ok: false,
      from: cleanName(fromStn.name),
      to: cleanName(toStn.name),
      isCrossCorridor: true,
      isIntraLondon: false,
      isDirectThrough: false,
      maxWalkMin,
      provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
      error: 'Could not compose a cross-London connection for this station pair.',
    };
  }

  const byFastest = [...candidates].sort(
    (a, b) =>
      a.crossMins - b.crossMins ||
      a.crossLegCount - b.crossLegCount ||
      (a.totalGbp ?? Infinity) - (b.totalGbp ?? Infinity) ||
      a.walkMins - b.walkMins
  );
  const byCheapest = [...candidates].sort(
    (a, b) => (a.totalGbp ?? Infinity) - (b.totalGbp ?? Infinity) || a.crossMins - b.crossMins || a.walkMins - b.walkMins
  );
  const fastest = byFastest[0];
  const cheapest = byCheapest[0];
  const cheapestWithWalk = byCheapest.find((c) => c.signature !== cheapest.signature && c.walkMins > 0) || null;
  const sameRoute = fastest.signature === cheapest.signature;
  const options = sameRoute ? [fastest] : [fastest, cheapest];
  if (cheapestWithWalk && !options.some((o) => o.signature === cheapestWithWalk.signature)) {
    options.push(cheapestWithWalk);
  }
  const provenance =
    fastest.provenance === FARE_PROVENANCE.CHECK_CONTACTLESS || cheapest.provenance === FARE_PROVENANCE.CHECK_CONTACTLESS
      ? FARE_PROVENANCE.CHECK_CONTACTLESS
      : FARE_PROVENANCE.ZONE_ESTIMATE;

  return {
    ok: true,
    from: cleanName(fromStn.name),
    to: cleanName(toStn.name),
    isCrossCorridor: true,
    isIntraLondon: false,
    isDirectThrough: false,
    maxWalkMin,
    provenance,
    sameRoute,
    summary: buildPlainSummary({ fastest, cheapest, sameRoute, provenance, isIntraLondon: false, isDirectThrough: false }),
    fastest,
    cheapest,
    cheapestWithWalk,
    options,
    legs: cheapest.legs,
    pinkCardReaderStations: cheapest.pinkCardReaderStations,
    osiInterchanges: cheapest.osiInterchanges,
    transferNotes: cheapest.transferNotes,
    stepFreeNotes: cheapest.stepFreeNotes,
    throughTicketNote:
      'Combined estimate from separate corridor tickets and a London connector — a single through-ticket (valid via London) may be cheaper or have different restrictions. Check BR Fares before buying.',
    singleLegWarning: options.some((o) => o.singleLegWarning),
  };
}
