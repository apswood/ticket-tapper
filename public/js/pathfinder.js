/**
 * Multi-Objective Cross-London Dijkstra Pathfinding Engine (TICK-P06-05).
 *
 * Computes Pareto-optimal cross-London routes comparing:
 *   1. Fastest Path (classic Dijkstra minimising travel + interchange minutes)
 *   2. Cheapest Path (state-space Dijkstra exploring Zone-1-avoiding Overground
 *      orbital routes, Pure TfL vs NR+Tube mixed-mode tariffs, and walking ends)
 *
 * Uses canonical March 2026 TfL Zones 1–6 tariffs and exact 5p railcard rounding from data.js (ADR-0002).
 */
import {
  DEFAULT_MAX_WALK_MIN,
  FARE_PROVENANCE,
  MAX_WALK_CLAMP_MIN,
  clampWalkMinutes,
  isOysterDiscountRailcard,
  lookupTflZonalFare,
  lookupTflZoneCaps,
  normalizeRailcardId,
  oysterDiscountSingle,
  round2,
} from './data.js';
import { LONDON_NODES, getStaticAdjacency } from './london-graph.js';
import {
  NODE_TO_OSI_NAMES,
  OSI_RULES,
  expandOsiRule,
  getOsiWindowMins,
  isBetterOsi,
} from './osi-data.js';

const INTERCHANGE_PENALTY_MINS = 4;
const MAX_HEAP_POPS = 10_000;
const MAX_CACHE_ENTRIES = 256;
const INTERNAL_COMPLEX_WALKS = new Set([
  'BNK|MON',
  'KGX|STP',
]);
const LINE_TOKENS_CACHE = new Map();
let cachedOsiPairIndex = null;
let cachedModeTransferIndex = null;
let cachedCompiledGraph = null;
const INF_MINS = 0x3fffffff;

function getCompiledGraph() {
  const adj = getStaticAdjacency();
  if (cachedCompiledGraph && cachedCompiledGraph.adj === adj) return cachedCompiledGraph;

  const nodeIds = Array.from(adj.keys());
  const nodeIndex = new Map();
  const strictlyZ1 = new Uint8Array(nodeIds.length);
  for (let i = 0; i < nodeIds.length; i++) {
    const id = nodeIds[i];
    nodeIndex.set(id, i);
    const node = getNode(id);
    if (node && node.zones.length === 1 && node.zones[0] === 1) strictlyZ1[i] = 1;
  }

  // Assign compact integer IDs to each unique (mode, line) pair; 0 is reserved for START
  const lineKeyToId = new Map();
  const lineMeta = [{ mode: 'WALK', line: 'START' }];
  const getLineId = (mode, line) => {
    const key = `${mode}\0${line}`;
    let id = lineKeyToId.get(key);
    if (id === undefined) {
      id = lineMeta.length;
      lineKeyToId.set(key, id);
      lineMeta.push({ mode, line });
    }
    return id;
  };

  const adjLists = new Array(nodeIds.length);
  const allEdges = [];
  for (let u = 0; u < nodeIds.length; u++) {
    const from = nodeIds[u];
    const rawList = adj.get(from) || [];
    const list = new Array(rawList.length);
    for (let j = 0; j < rawList.length; j++) {
      const e = rawList[j];
      const v = nodeIndex.get(e.to);
      const isWalk = e.mode === 'WALK';
      const isNR = e.mode === 'NR';
      const lineId = getLineId(e.mode, e.line);
      const edgeIdx = allEdges.length;
      const compiledEdge = {
        from,
        to: e.to,
        toIdx: v,
        mins: e.mins,
        mode: e.mode,
        line: e.line,
        lineId,
        isWalk,
        isNR,
        isInternalWalk: isWalk && isInternalComplexWalk(from, e.to),
        touchesStrictZ1: strictlyZ1[u] === 1 || strictlyZ1[v] === 1,
        edgeIdx,
      };
      list[j] = compiledEdge;
      allEdges.push(compiledEdge);
    }
    adjLists[u] = list;
  }

  // Precompute interchange penalty table [prevLineId * lineStride + nextLineId]
  const lineStride = lineMeta.length;
  const penaltyTable = new Uint8Array(lineStride * lineStride);
  for (let a = 1; a < lineStride; a++) {
    const ma = lineMeta[a];
    if (ma.mode === 'WALK') continue;
    for (let b = 1; b < lineStride; b++) {
      const mb = lineMeta[b];
      if (mb.mode === 'WALK') continue;
      if (isChangeOfTrain(ma, mb)) {
        penaltyTable[a * lineStride + b] = INTERCHANGE_PENALTY_MINS;
      }
    }
  }

  cachedCompiledGraph = {
    adj,
    nodeIds,
    nodeIndex,
    adjLists,
    allEdges,
    lineStride,
    stateCount: nodeIds.length * lineStride,
    penaltyTable,
  };
  return cachedCompiledGraph;
}

function normOsiName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/['.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getOsiPairIndex() {
  if (cachedOsiPairIndex) return cachedOsiPairIndex;
  const idx = new Map();
  for (const tuple of OSI_RULES) {
    if (tuple[2] === 0) continue; // Same-NLC handled separately
    const exp = expandOsiRule(tuple);
    const kA = normOsiName(exp.nameA);
    const kB = normOsiName(exp.nameB);
    const fwdKey = `${kA}\0${kB}`;
    const revKey = `${kB}\0${kA}`;
    let fwd = idx.get(fwdKey);
    if (!fwd) { fwd = []; idx.set(fwdKey, fwd); }
    fwd.push({
      ...exp,
      mins: exp.minsAB,
      reverseMins: exp.minsBA,
      maxMins: Math.max(exp.minsAB, exp.minsBA),
      direction: 'AB',
    });
    let rev = idx.get(revKey);
    if (!rev) { rev = []; idx.set(revKey, rev); }
    rev.push({
      ...exp,
      mins: exp.minsBA,
      reverseMins: exp.minsAB,
      maxMins: Math.max(exp.minsAB, exp.minsBA),
      direction: 'BA',
    });
  }
  cachedOsiPairIndex = idx;
  return idx;
}

function candidateOsiKeys(station) {
  if (station == null) return [];
  const raw = String(station).trim();
  if (!raw) return [];
  const upper = raw.toUpperCase();
  const mapped = Object.hasOwn(NODE_TO_OSI_NAMES, upper) ? NODE_TO_OSI_NAMES[upper] : null;
  const list = mapped ? [...mapped, raw] : [raw];
  return [...new Set(list.map(normOsiName).filter(Boolean))];
}

function lookupOsiFast(stationA, stationB, { requirePaper = false, excludeContactlessOnly = false, excludeNonOyster = false } = {}) {
  const keysA = candidateOsiKeys(stationA);
  const keysB = candidateOsiKeys(stationB);
  if (!keysA.length || !keysB.length) return null;
  const idx = getOsiPairIndex();
  let best = null;
  for (const a of keysA) {
    for (const b of keysB) {
      const bucket = idx.get(`${a}\0${b}`);
      if (!bucket) continue;
      for (const match of bucket) {
        if (requirePaper && !match.paperAllowed) continue;
        if (excludeContactlessOnly && match.contactlessOnly) continue;
        if (excludeNonOyster && /contactless/i.test(match.type) && !/payg/i.test(match.type)) continue;
        if (isBetterOsi(match, best)) best = match;
      }
    }
  }
  return best;
}

function getNode(nodeId) {
  if (typeof nodeId !== 'string') return null;
  return Object.hasOwn(LONDON_NODES, nodeId) ? LONDON_NODES[nodeId] : null;
}

function isInternalComplexWalk(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return INTERNAL_COMPLEX_WALKS.has(a < b ? `${a}|${b}` : `${b}|${a}`);
}

function normalizeTicketMedia(raw) {
  if (raw === 'paper' || raw === 'oyster' || raw === 'contactless') return raw;
  return 'contactless';
}

function resolveMaxPops(raw) {
  if (raw === undefined) return MAX_HEAP_POPS;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return MAX_HEAP_POPS;
  return Math.min(MAX_HEAP_POPS, n);
}

function compareHeapItems(a, b) {
  if (a.mins !== b.mins) return a.mins - b.mins;
  if (a.walkMins !== b.walkMins) return a.walkMins - b.walkMins;
  if (a.edgeIdx !== b.edgeIdx) return a.edgeIdx - b.edgeIdx;
  return a.state - b.state;
}

class MinHeap {
  constructor(compare) {
    this._items = [];
    this._compare = compare;
  }

  get size() {
    return this._items.length;
  }

  push(item) {
    const items = this._items;
    items.push(item);
    let idx = items.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this._compare(items[idx], items[parent]) >= 0) break;
      const tmp = items[idx];
      items[idx] = items[parent];
      items[parent] = tmp;
      idx = parent;
    }
  }

  pop() {
    const items = this._items;
    if (items.length === 0) return undefined;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0) {
      items[0] = last;
      let idx = 0;
      const len = items.length;
      while (true) {
        const left = (idx << 1) + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && this._compare(items[left], items[smallest]) < 0) smallest = left;
        if (right < len && this._compare(items[right], items[smallest]) < 0) smallest = right;
        if (smallest === idx) break;
        const tmp = items[idx];
        items[idx] = items[smallest];
        items[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  }
}

function normalizeWindow(raw) {
  if (raw === 'peak' || raw === 'Weekday Peak' || raw === 'Peak Out, Evening Back' || raw === 'Off-Peak Out, Peak Back') {
    return 'peak';
  }
  return 'offpeak';
}

/**
 * Price a cross-London PAYG journey using canonical Zone 1–6 tables in data.js.
 * Returns explicit provenance and cap context; never clamps Z5–6 or falls back to '1-3'.
 */
export function priceCrossLondonPathDetailed({ minZone, maxZone, enteredZone1, usedNR, usedTfL, window = 'offpeak', railcard = 'None' } = {}) {
  const win = normalizeWindow(window);
  const rc = normalizeRailcardId(railcard);
  const isPeak = win === 'peak';
  const entry = lookupTflZonalFare({ minZone, maxZone, enteredZone1, usedNR, usedTfL });
  const caps = lookupTflZoneCaps({ minZone, maxZone, enteredZone1 });
  if (!entry) {
    return {
      fareGbp: null,
      provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
      zoneKey: null,
      viaZone1: caps ? caps.viaZone1 : null,
      isMixed: Boolean(usedNR && usedTfL),
      window: win,
      railcard: rc,
      caps,
    };
  }
  const baseFare = isPeak ? entry.peak : entry.offPeak;
  const zoneKey = `${entry.zLow}-${entry.zHigh}`;
  if (baseFare == null) {
    return {
      fareGbp: null,
      provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
      zoneKey,
      viaZone1: entry.viaZone1,
      isMixed: entry.isMixed,
      window: win,
      railcard: rc,
      caps,
    };
  }
  const fare = !isPeak && isOysterDiscountRailcard(rc) ? oysterDiscountSingle(baseFare) : baseFare;
  return {
    fareGbp: round2(fare),
    provenance: entry.provenance,
    zoneKey,
    viaZone1: entry.viaZone1,
    isMixed: entry.isMixed,
    window: win,
    railcard: rc,
    caps,
  };
}

/**
 * Price a cross-London PAYG journey based on zones traversed and mode mix.
 * Returns null when the zone pair / tariff cell is not verified in data.js.
 */
export function priceCrossLondonPath(params) {
  return priceCrossLondonPathDetailed(params).fareGbp;
}

// Effective single zone of a node for boundary-optimistic TfL fare calculation
function bestZoneForNode(nodeId, targetPreferHigher = true) {
  const node = Object.hasOwn(LONDON_NODES, nodeId) ? LONDON_NODES[nodeId] : null;
  const z = node?.zones || [2];
  return targetPreferHigher ? Math.max(...z) : Math.min(...z);
}

function summarizeZoneUsage(edges) {
  let usedNR = false;
  let usedTfL = false;
  let enteredZone1 = false;
  let minZone = 6;
  let maxZone = 1;
  const paidNodes = new Set();

  for (const e of edges) {
    if (e.mode === 'WALK') continue;
    paidNodes.add(e.from);
    paidNodes.add(e.to);
    if (e.mode === 'NR') usedNR = true;
    else usedTfL = true;
  }

  for (const nid of paidNodes) {
    const node = getNode(nid);
    if (!node) continue;
    // Boundary stations like VXH (1/2), ECT (1/2), or PUT (2/3) get passenger-friendly zone treatment:
    // only mark Zone 1 entered if a paid node is strictly Zone 1 (not Zone 1/2 boundary when staying out of Z1)
    if (node.zones.length === 1 && node.zones[0] === 1) {
      enteredZone1 = true;
      minZone = 1;
    } else {
      const zNon1 = node.zones.filter((z) => z > 1);
      const z = zNon1.length ? Math.min(...zNon1) : 1;
      if (z < minZone) minZone = z;
      if (z > maxZone) maxZone = z;
    }
  }

  return { paidNodes, usedNR, usedTfL, enteredZone1, minZone, maxZone };
}

function priceSegmentEdges(edges, window, railcard) {
  const { paidNodes, usedNR, usedTfL, enteredZone1, minZone, maxZone } = summarizeZoneUsage(edges);
  if (paidNodes.size === 0) return 0;
  return priceCrossLondonPath({ minZone, maxZone, enteredZone1, usedNR, usedTfL, window, railcard });
}

function sumSegmentFares(segments, window, railcard) {
  const prices = segments.map((segEdges) => priceSegmentEdges(segEdges, window, railcard));
  if (prices.some((p) => p == null)) return null;
  return round2(prices.reduce((sum, p) => sum + p, 0));
}

function findModeTransferOsi(nodeId, prevMode, nextMode, osiOpts) {
  if ((prevMode === 'NR') === (nextMode === 'NR')) return null;
  const key = String(nodeId || '').toUpperCase();
  if (!cachedModeTransferIndex) cachedModeTransferIndex = new Map();
  const cacheKey = `${key}\0${prevMode === 'NR' ? 'N' : 'T'}\0${osiOpts?.requirePaper ? 1 : 0}${osiOpts?.excludeContactlessOnly ? 1 : 0}${osiOpts?.excludeNonOyster ? 1 : 0}`;
  if (cachedModeTransferIndex.has(cacheKey)) return cachedModeTransferIndex.get(cacheKey);

  const aliases = Object.hasOwn(NODE_TO_OSI_NAMES, key) ? NODE_TO_OSI_NAMES[key] : null;
  let result = null;
  if (aliases && aliases.length >= 2) {
    const nrNames = aliases.filter((n) => /\b(nr|tlnk)\b/i.test(n));
    const tflNames = aliases.filter((n) => !/\b(nr|tlnk)\b/i.test(n));
    if (nrNames.length && tflNames.length) {
      const fromList = prevMode === 'NR' ? nrNames : tflNames;
      const toList = nextMode === 'NR' ? nrNames : tflNames;
      for (const a of fromList) {
        for (const b of toList) {
          const match = lookupOsiFast(a, b, osiOpts);
          if (match && isBetterOsi(match, result)) result = match;
        }
      }
    }
  }
  if (cachedModeTransferIndex.size < MAX_CACHE_ENTRIES * 4) {
    cachedModeTransferIndex.set(cacheKey, result);
  }
  return result;
}

function lineTokens(line) {
  const key = String(line || '');
  const cached = LINE_TOKENS_CACHE.get(key);
  if (cached) return cached;
  const tokens = key
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\bline\b/g, '')
    .split('/')
    .map((t) => t.trim())
    .filter(Boolean);
  if (LINE_TOKENS_CACHE.size < MAX_CACHE_ENTRIES) {
    LINE_TOKENS_CACHE.set(key, tokens);
  }
  return tokens;
}

/**
 * True when two consecutive edges are different trains: a change of mode, or of
 * line where the line labels share no line name ("District line" and
 * "District / Piccadilly line" are the same District train).
 */
export function isChangeOfTrain(a, b) {
  if (!a || !b) return false;
  if (a.mode !== b.mode) return true;
  if (a.line === b.line) return false;
  const ta = lineTokens(a.line);
  const tb = lineTokens(b.line);
  for (let i = 0; i < ta.length; i++) {
    if (tb.includes(ta[i])) return false;
  }
  return true;
}

function buildRouteSignature(legs, totalMins, fareGbp) {
  const legSig = legs.map((l) => `${l.from}>${l.to}:${l.mode}:${l.line}`).join('|');
  return `${legSig}#${totalMins}#${fareGbp ?? 'null'}`;
}

function lookupStepFree(nodeId, stepFreeByNode) {
  if (stepFreeByNode instanceof Map && stepFreeByNode.has(nodeId)) {
    return stepFreeByNode.get(nodeId);
  }
  if (stepFreeByNode && typeof stepFreeByNode === 'object' && Object.hasOwn(stepFreeByNode, nodeId)) {
    return stepFreeByNode[nodeId];
  }
  const node = getNode(nodeId);
  return node && typeof node.stepFree === 'string' ? node.stepFree : undefined;
}

function computeStepFreeInfo(pathEdges, fromId, stepFreeByNode) {
  const visitedIds = new Set();
  if (pathEdges.length === 0) {
    visitedIds.add(fromId);
  } else {
    visitedIds.add(pathEdges[0].from);
    for (const e of pathEdges) visitedIds.add(e.to);
  }
  let sawAny = false;
  let allFull = true;
  const nonStepFreeStations = [];
  for (const id of visitedIds) {
    const status = lookupStepFree(id, stepFreeByNode);
    if (typeof status !== 'string') continue;
    sawAny = true;
    if (status !== 'full') {
      allFull = false;
      if (status === 'none' || status === 'unknown' || status === 'partial') {
        nonStepFreeStations.push(getNode(id)?.name || id);
      }
    }
  }
  if (!sawAny) return null;
  return { stepFree: allFull, nonStepFreeStations };
}

function extractRouteSummary(pathEdges, fromId, toId, { window, railcard, ticketMedia = 'contactless', stepFreeByNode } = {}) {
  const paper = ticketMedia === 'paper';
  const osiOpts = {
    requirePaper: paper,
    excludeContactlessOnly: ticketMedia !== 'contactless',
    excludeNonOyster: ticketMedia === 'oyster',
  };

  let totalMins = 0;
  let walkMins = 0;
  for (let i = 0; i < pathEdges.length; i++) {
    const e = pathEdges[i];
    totalMins += e.mins;
    if (e.mode === 'WALK') {
      walkMins += e.mins;
    } else if (i > 0 && pathEdges[i - 1].mode !== 'WALK' && isChangeOfTrain(pathEdges[i - 1], e)) {
      totalMins += INTERCHANGE_PENALTY_MINS;
    }
  }

  const { paidNodes, usedNR, usedTfL, enteredZone1, minZone, maxZone } = summarizeZoneUsage(pathEdges);

  // Identify Pink Card Reader taps: only at stations where the passenger actually
  // changes trains on a Zone 1-avoiding route. A train that merely runs through a
  // pink-reader station (e.g. the District through West Brompton to Earl's Court)
  // needs no tap there.
  const pinkReaders = [];
  if (!enteredZone1) {
    for (let i = 0; i < pathEdges.length - 1; i++) {
      const mid = pathEdges[i].to;
      const node = getNode(mid);
      if (
        node?.pinkReader &&
        pathEdges[i].mode !== 'WALK' &&
        pathEdges[i + 1].mode !== 'WALK' &&
        isChangeOfTrain(pathEdges[i], pathEdges[i + 1])
      ) {
        if (!pinkReaders.includes(node.name)) pinkReaders.push(node.name);
      }
    }
  }

  // O(E) backward pass: whether any paid rail edge exists after index i
  const hasLaterPaidEdge = new Array(pathEdges.length).fill(false);
  let seenPaidAfter = false;
  for (let i = pathEdges.length - 1; i >= 0; i--) {
    hasLaterPaidEdge[i] = seenPaidAfter;
    if (pathEdges[i].mode !== 'WALK') seenPaidAfter = true;
  }

  // Evaluate paid rail segments separated by mid-journey WALK edges for TfL OSI merging vs split charging.
  // Walk-start (before first paid edge) and walk-end (after last paid edge) are strictly excluded from OSIs.
  const paidSegments = [];
  const walkBridges = []; // mid-journey WALK bridge(s) sitting between two paid segments
  let curSeg = [];
  let activeBridge = null;
  for (let i = 0; i < pathEdges.length; i++) {
    const e = pathEdges[i];
    if (e.mode !== 'WALK') {
      if (activeBridge) {
        walkBridges.push(activeBridge);
        activeBridge = null;
      }
      curSeg.push(e);
    } else if (curSeg.length > 0 && hasLaterPaidEdge[i]) {
      paidSegments.push(curSeg);
      curSeg = [];
      activeBridge = { from: e.from, to: e.to, mins: e.mins, edgeIndices: [i] };
    } else if (activeBridge && hasLaterPaidEdge[i]) {
      activeBridge.to = e.to;
      activeBridge.mins += e.mins;
      activeBridge.edgeIndices.push(i);
    }
  }
  if (curSeg.length > 0) paidSegments.push(curSeg);

  const osiInterchanges = [];
  const validOsiWalkEdgeIndices = new Set();
  let nonOsiSplit = false;

  // Group contiguous paid segments bridged by valid OSIs into single charged PAYG journeys
  const mergedJourneys = paidSegments.length > 0 ? [[...paidSegments[0]]] : [];
  const validOsiBridges = [];
  for (let i = 0; i < walkBridges.length; i++) {
    const bridge = walkBridges[i];
    const nextSeg = paidSegments[i + 1] || [];
    const internal = bridge.edgeIndices.length === 1 && isInternalComplexWalk(bridge.from, bridge.to);
    const osi = lookupOsiFast(bridge.from, bridge.to, osiOpts);
    const windowMins = osi ? getOsiWindowMins(osi, { paper }) : null;
    if (osi && windowMins != null && bridge.mins <= windowMins) {
      mergedJourneys[mergedJourneys.length - 1].push(...nextSeg);
      validOsiBridges.push({ bridge, osi, windowMins, internal, segBefore: paidSegments[i], segAfter: nextSeg });
      for (const idx of bridge.edgeIndices) validOsiWalkEdgeIndices.add(idx);
    } else if (internal) {
      // Physically linked complex (e.g. Bank-Monument underground passage) stays one paid journey
      // even when paper tickets do not have a separate street-OSI entry.
      mergedJourneys[mergedJourneys.length - 1].push(...nextSeg);
    } else {
      nonOsiSplit = true;
      mergedJourneys.push([...nextSeg]);
    }
  }

  const fareGbp = paidNodes.size === 0
    ? 0
    : sumSegmentFares(mergedJourneys, window, railcard);
  const provenance = fareGbp == null ? FARE_PROVENANCE.CHECK_CONTACTLESS : FARE_PROVENANCE.ZONE_ESTIMATE;
  const caps = paidNodes.size === 0 ? null : lookupTflZoneCaps({ minZone, maxZone, enteredZone1 });
  const isPeak = window === 'peak';
  const dailyCapGbp = caps
    ? (isPeak ? caps.dailyPeakCap : isOysterDiscountRailcard(railcard) ? caps.railcardOffPeakDailyCap : caps.dailyOffPeakCap)
    : null;
  const weeklyCapGbp = caps ? caps.weeklyCap : null;

  let totalOsiSaving = 0;
  if (validOsiBridges.length > 0 && !nonOsiSplit && fareGbp != null) {
    const splitCost = sumSegmentFares(paidSegments, window, railcard);
    if (splitCost != null) totalOsiSaving = Math.max(0, round2(splitCost - fareGbp));
  }

  for (let i = 0; i < validOsiBridges.length; i++) {
    const { bridge, osi, windowMins, internal, segBefore, segAfter } = validOsiBridges[i];
    let pairSplitSaving = 0;
    if (validOsiBridges.length === 1 && !nonOsiSplit) {
      pairSplitSaving = totalOsiSaving;
    } else {
      const pBefore = priceSegmentEdges(segBefore, window, railcard);
      const pAfter = priceSegmentEdges(segAfter, window, railcard);
      const pMerged = priceSegmentEdges([...segBefore, ...segAfter], window, railcard);
      if (pBefore != null && pAfter != null && pMerged != null) {
        pairSplitSaving = Math.max(0, round2(pBefore + pAfter - pMerged));
      }
    }
    osiInterchanges.push({
      kind: 'walk-osi',
      transferType: internal ? 'same-station' : 'free-out-of-station',
      from: bridge.from,
      to: bridge.to,
      fromName: getNode(bridge.from)?.name || bridge.from,
      toName: getNode(bridge.to)?.name || bridge.to,
      ruleNameA: osi.nameA,
      ruleNameB: osi.nameB,
      walkMins: bridge.mins,
      maxMins: windowMins,
      magMins: osi.magMins || 0,
      type: osi.type,
      paperAllowed: osi.paperAllowed,
      contactlessOnly: osi.contactlessOnly,
      notes: osi.notes,
      savedVsSplitGbp: pairSplitSaving,
    });
  }

  // Detect same-station NR <-> TfL gateline OSIs on mode transfers
  const seenStationOsi = new Set();
  for (let i = 0; i < pathEdges.length - 1; i++) {
    const a = pathEdges[i];
    const b = pathEdges[i + 1];
    if (a.mode === 'WALK' || b.mode === 'WALK') continue;
    const nodeId = a.to;
    if (seenStationOsi.has(nodeId)) continue;
    const txOsi = findModeTransferOsi(nodeId, a.mode, b.mode, osiOpts);
    if (txOsi) {
      const windowMins = getOsiWindowMins(txOsi, { paper });
      if (windowMins == null) continue;
      seenStationOsi.add(nodeId);
      const name = getNode(nodeId)?.name || nodeId;
      osiInterchanges.push({
        kind: 'station-osi',
        transferType: 'same-station',
        from: nodeId,
        to: nodeId,
        fromName: name,
        toName: name,
        ruleNameA: txOsi.nameA,
        ruleNameB: txOsi.nameB,
        walkMins: INTERCHANGE_PENALTY_MINS,
        maxMins: windowMins,
        magMins: txOsi.magMins || 0,
        type: txOsi.type,
        paperAllowed: txOsi.paperAllowed,
        contactlessOnly: txOsi.contactlessOnly,
        notes: txOsi.notes,
        savedVsSplitGbp: 0,
      });
    }
  }

  // Collapse consecutive rail legs on the same line; preserve distinct WALK legs with transferType
  const legs = [];
  let hasStreetWalk = false;
  for (let i = 0; i < pathEdges.length; i++) {
    const e = pathEdges[i];
    const toName = getNode(e.to)?.name || e.to;
    const prev = legs[legs.length - 1];
    if (prev && e.mode !== 'WALK' && prev.line === e.line && prev.mode === e.mode) {
      prev.to = e.to;
      prev.toName = toName;
      prev.mins += e.mins;
      prev.stops += 1;
    } else {
      const leg = {
        from: e.from,
        fromName: getNode(e.from)?.name || e.from,
        to: e.to,
        toName,
        mode: e.mode,
        line: e.line,
        mins: e.mins,
        stops: 1,
      };
      if (e.mode === 'WALK') {
        if (isInternalComplexWalk(e.from, e.to)) {
          leg.transferType = 'same-station';
        } else if (validOsiWalkEdgeIndices.has(i)) {
          leg.transferType = 'free-out-of-station';
          hasStreetWalk = true;
        } else {
          leg.transferType = 'walk-transfer';
          hasStreetWalk = true;
        }
      }
      legs.push(leg);
    }
  }

  const hasFreeOsi = osiInterchanges.some((o) => o.transferType === 'free-out-of-station');
  const transferType = hasFreeOsi
    ? 'free-out-of-station'
    : hasStreetWalk
      ? 'walk-transfer'
      : 'same-station';

  const summary = {
    from: fromId,
    to: toId,
    totalMins,
    walkMins,
    fareGbp,
    provenance,
    dailyCapGbp,
    weeklyCapGbp,
    caps,
    avoidsZone1: !enteredZone1,
    modeMix: usedNR && usedTfL ? 'NR+TfL Mixed' : usedNR ? 'National Rail' : 'TfL Only',
    transferType,
    pinkCardReaderStations: pinkReaders,
    osiInterchanges,
    osiSavingGbp: totalOsiSaving,
    nonOsiSplit,
    valuePerHourGbp: null,
    legs,
    signature: buildRouteSignature(legs, totalMins, fareGbp),
  };

  const stepFreeInfo = computeStepFreeInfo(pathEdges, fromId, stepFreeByNode);
  if (stepFreeInfo) {
    summary.stepFree = stepFreeInfo.stepFree;
    summary.nonStepFreeStations = stepFreeInfo.nonStepFreeStations;
  }

  return summary;
}

/**
 * Bounded binary min-heap Dijkstra for Fastest Path (minimises total travel + interchange minutes).
 */
function runFastestDijkstra(
  graph,
  fromIdx,
  toIdx,
  { avoidZone1Only = false, forbidNR = false, maxWalkMin = MAX_WALK_CLAMP_MIN, maxPops = MAX_HEAP_POPS } = {}
) {
  const { adjLists, allEdges, lineStride, stateCount, penaltyTable } = graph;
  const dist = new Int32Array(stateCount);
  dist.fill(INF_MINS);
  const prevState = new Int32Array(stateCount);
  prevState.fill(-1);
  const prevEdge = new Int32Array(stateCount);
  prevEdge.fill(-1);

  const startState = fromIdx * lineStride; // lineId === 0 (START)
  dist[startState] = 0;

  const heap = new MinHeap(compareHeapItems);
  heap.push({
    state: startState,
    nodeIdx: fromIdx,
    lineId: 0,
    mins: 0,
    walkMins: 0,
    edgeIdx: -1,
  });

  let bestEndState = -1;
  let pops = 0;

  while (heap.size > 0) {
    const cur = heap.pop();
    if (cur.mins > dist[cur.state]) continue;
    pops += 1;
    if (pops > maxPops) {
      return {
        ok: false,
        code: 'ITERATION_LIMIT_EXCEEDED',
        error: 'Route search exceeded the maximum expansion limit.',
        pops,
      };
    }
    if (cur.nodeIdx === toIdx) {
      bestEndState = cur.state;
      break;
    }

    const neighbours = adjLists[cur.nodeIdx];
    const penaltyRow = cur.lineId * lineStride;
    for (let i = 0; i < neighbours.length; i++) {
      const edge = neighbours[i];
      if (forbidNR && edge.isNR) continue;
      if (edge.isWalk && !edge.isInternalWalk) {
        if (maxWalkMin === 0 || edge.mins > maxWalkMin) continue;
      }
      if (avoidZone1Only && !edge.isWalk && edge.touchesStrictZ1) continue;
      const penalty = penaltyTable[penaltyRow + edge.lineId];
      const nextMins = cur.mins + edge.mins + penalty;
      const nextState = edge.toIdx * lineStride + edge.lineId;
      if (nextMins < dist[nextState]) {
        dist[nextState] = nextMins;
        prevState[nextState] = cur.state;
        prevEdge[nextState] = edge.edgeIdx;
        heap.push({
          state: nextState,
          nodeIdx: edge.toIdx,
          lineId: edge.lineId,
          mins: nextMins,
          walkMins: cur.walkMins + (edge.isWalk ? edge.mins : 0),
          edgeIdx: edge.edgeIdx,
        });
      }
    }
  }

  if (bestEndState < 0) return { ok: true, edges: null, pops };
  const pathEdges = [];
  let s = bestEndState;
  while (prevEdge[s] >= 0) {
    const ce = allEdges[prevEdge[s]];
    pathEdges.push({ from: ce.from, to: ce.to, mins: ce.mins, mode: ce.mode, line: ce.line });
    s = prevState[s];
  }
  pathEdges.reverse();
  return { ok: true, edges: pathEdges, pops };
}

function safeNodeLabel(id) {
  return /^[A-Z]{2,5}$/.test(id) ? id : 'invalid';
}

function computeValuePerHour(fastest, route) {
  if (!Number.isFinite(fastest?.fareGbp) || !Number.isFinite(route?.fareGbp)) return null;
  const saving = round2(fastest.fareGbp - route.fareGbp);
  const extraMins = route.totalMins - fastest.totalMins;
  return extraMins > 0 && saving > 0 ? round2(saving / (extraMins / 60)) : null;
}

/**
 * Find Pareto-optimal Fastest vs Cheapest Cross-London routes using bounded min-heap Dijkstra.
 *
 * @param {string} fromId - Origin node ID (e.g. 'PUT')
 * @param {string} toId - Destination node ID (e.g. 'EUS')
 * @param {{
 *   window?: 'peak'|'offpeak',
 *   railcard?: string,
 *   ticketMedia?: 'contactless'|'oyster'|'paper',
 *   maxWalkMin?: number,
 *   maxIterations?: number,
 *   stepFreeByNode?: Map<string, string>|Record<string, string>,
 * }} [opts]
 */
export function findCrossLondonRoutes(fromId, toId, opts = {}) {
  const safeOpts = opts && typeof opts === 'object' ? opts : {};
  const from = String(fromId || '').toUpperCase();
  const to = String(toId || '').toUpperCase();
  if (!getNode(from) || !getNode(to)) {
    return { ok: false, error: `Unknown London graph node(s): ${safeNodeLabel(from)} -> ${safeNodeLabel(to)}` };
  }

  const window = normalizeWindow(safeOpts.window);
  const railcard = normalizeRailcardId(safeOpts.railcard);
  const ticketMedia = normalizeTicketMedia(safeOpts.ticketMedia);
  const maxWalkMin = safeOpts.maxWalkMin !== undefined
    ? clampWalkMinutes(safeOpts.maxWalkMin, DEFAULT_MAX_WALK_MIN)
    : MAX_WALK_CLAMP_MIN;
  const maxPops = resolveMaxPops(safeOpts.maxIterations);
  const graph = getCompiledGraph();
  const fromIdx = graph.nodeIndex.get(from);
  const toIdx = graph.nodeIndex.get(to);
  if (fromIdx === undefined || toIdx === undefined) {
    return { ok: false, error: `Unknown London graph node(s): ${safeNodeLabel(from)} -> ${safeNodeLabel(to)}` };
  }
  const summaryOpts = { window, railcard, ticketMedia, stepFreeByNode: safeOpts.stepFreeByNode };

  let totalPops = 0;

  // 1. Fastest overall path (within maxWalkMin)
  const fastestRun = runFastestDijkstra(graph, fromIdx, toIdx, { maxWalkMin, maxPops: maxPops - totalPops });
  if (!fastestRun.ok) return { ok: false, code: fastestRun.code, error: fastestRun.error };
  totalPops += fastestRun.pops;
  if (!fastestRun.edges) {
    return { ok: false, error: `No route found between ${safeNodeLabel(from)} and ${safeNodeLabel(to)}` };
  }
  const fastest = extractRouteSummary(fastestRun.edges, from, to, summaryOpts);

  // 2. Candidate lower-cost paths via constrained Dijkstra passes:
  //    (a) Avoiding Zone 1 completely (Overground orbital + walking end if destination is Zone 1)
  //    (b) Pure TfL only (avoiding NR+Tube mixed-mode surcharge)
  //    (c) Pure TfL + Avoiding Zone 1
  const passConfigs = [
    { avoidZone1Only: true, forbidNR: false },
    { avoidZone1Only: false, forbidNR: true },
    { avoidZone1Only: true, forbidNR: true },
  ];
  const candidatePasses = [];
  for (const cfg of passConfigs) {
    const remaining = maxPops - totalPops;
    if (remaining <= 0) {
      return {
        ok: false,
        code: 'ITERATION_LIMIT_EXCEEDED',
        error: 'Route search exceeded the maximum expansion limit.',
      };
    }
    const run = runFastestDijkstra(graph, fromIdx, toIdx, { ...cfg, maxWalkMin, maxPops: remaining });
    if (!run.ok) return { ok: false, code: run.code, error: run.error };
    totalPops += run.pops;
    if (run.edges) {
      const summary = extractRouteSummary(run.edges, from, to, summaryOpts);
      summary.valuePerHourGbp = computeValuePerHour(fastest, summary);
      candidatePasses.push(summary);
    }
  }

  // Deduplicate candidates by signature (excluding fastest), keeping cheapest-then-fastest ordering
  const seenSigs = new Set([fastest.signature]);
  const distinctAlternatives = [];
  candidatePasses.sort((a, b) => (a.fareGbp ?? Infinity) - (b.fareGbp ?? Infinity) || a.totalMins - b.totalMins || a.walkMins - b.walkMins);
  for (const cand of candidatePasses) {
    if (seenSigs.has(cand.signature)) continue;
    seenSigs.add(cand.signature);
    distinctAlternatives.push(cand);
  }

  const allOptions = [fastest, ...distinctAlternatives];
  allOptions.sort((a, b) => (a.fareGbp ?? Infinity) - (b.fareGbp ?? Infinity) || a.totalMins - b.totalMins || a.walkMins - b.walkMins);
  const cheapest = allOptions[0];
  const sameRoute = fastest.signature === cheapest.signature;

  const cheapestWithWalk = distinctAlternatives.find((opt) => opt.signature !== cheapest.signature && opt.walkMins > 0) || null;

  const comparable = Number.isFinite(fastest.fareGbp) && Number.isFinite(cheapest.fareGbp);
  const costSavingGbp = comparable ? Math.max(0, round2(fastest.fareGbp - cheapest.fareGbp)) : 0;
  const timeDiffMins = cheapest.totalMins - fastest.totalMins;
  const valuePerHourGbp = timeDiffMins > 0 && costSavingGbp > 0
    ? round2(costSavingGbp / (timeDiffMins / 60))
    : null;

  const osiBannerSaving = Math.max(
    Number.isFinite(fastest.osiSavingGbp) ? fastest.osiSavingGbp : 0,
    Number.isFinite(cheapest.osiSavingGbp) ? cheapest.osiSavingGbp : 0
  );
  const tradeoff =
    !comparable
      ? {
          costSavingGbp: 0,
          timeDiffMins,
          valuePerHourGbp: null,
          summary: 'Check contactless / TfL Single Fare Finder — exact mixed-mode fare is not modelled for this route.',
        }
      : costSavingGbp > 0
      ? {
          costSavingGbp,
          timeDiffMins,
          valuePerHourGbp,
          summary: `Save £${costSavingGbp.toFixed(2)} for +${timeDiffMins} min (${cheapest.avoidsZone1 ? 'avoids Zone 1' : cheapest.modeMix}).`,
        }
      : osiBannerSaving > 0
        ? {
            costSavingGbp: 0,
            timeDiffMins: 0,
            valuePerHourGbp: null,
            summary: `Single through-fare via Out-of-Station Interchange (saves £${osiBannerSaving.toFixed(2)} vs 2 separate journeys).`,
          }
        : {
            costSavingGbp: 0,
            timeDiffMins: 0,
            valuePerHourGbp: null,
            summary: 'Fastest route is also the cheapest PAYG option.',
          };

  const options = sameRoute ? [fastest] : [fastest, cheapest];
  if (cheapestWithWalk && !options.some((o) => o.signature === cheapestWithWalk.signature)) {
    options.push(cheapestWithWalk);
  }

  return {
    ok: true,
    from,
    to,
    window,
    railcard,
    ticketMedia,
    maxWalkMin,
    provenance: sameRoute
      ? fastest.provenance
      : comparable
        ? FARE_PROVENANCE.ZONE_ESTIMATE
        : FARE_PROVENANCE.CHECK_CONTACTLESS,
    sameRoute,
    fastest,
    cheapest,
    cheapestWithWalk,
    options,
    tradeoff,
    alternatives: distinctAlternatives,
  };
}
