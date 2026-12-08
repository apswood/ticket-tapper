/**
 * Multi-Objective Cross-London Dijkstra Pathfinding Engine (TICK-P06-05).
 *
 * Computes Pareto-optimal cross-London routes comparing:
 *   1. Fastest Path (classic Dijkstra minimising travel + interchange minutes)
 *   2. Cheapest Path (state-space Dijkstra exploring Zone-1-avoiding Overground
 *      orbital routes, Pure TfL vs NR+Tube mixed-mode tariffs, and walking ends)
 *
 * Uses exact 5p railcard rounding (ADR-0002) and March 2026 TfL PAYG single fares.
 */
import { LONDON_NODES, buildAdjacency } from './london-graph.js';
import { NODE_TO_OSI_NAMES, findOsiBetween } from './osi-data.js';

const INTERCHANGE_PENALTY_MINS = 4;

// March 2026 TfL Single PAYG Fares (GBP)
// Pure TfL (LU / LO / EL / DLR) vs NR+TfL Mixed Mode
const TFL_ONLY_FARES = {
  // Including Zone 1
  '1-1': { peak: 2.90, offpeak: 2.80 },
  '1-2': { peak: 3.50, offpeak: 2.90 },
  '1-3': { peak: 3.80, offpeak: 3.10 },
  '1-4': { peak: 4.60, offpeak: 3.40 },
  // Avoiding Zone 1 (Orbital Overground / District / Jubilee)
  '2-2': { peak: 2.10, offpeak: 2.00 },
  '2-3': { peak: 2.20, offpeak: 2.00 },
  '2-4': { peak: 2.90, offpeak: 2.10 },
  '3-4': { peak: 2.20, offpeak: 2.00 },
};

const NR_MIXED_FARES = {
  // NR + Tube/TfL through Zone 1
  '1-1': { peak: 4.20, offpeak: 3.60 },
  '1-2': { peak: 5.20, offpeak: 4.10 },
  '1-3': { peak: 6.10, offpeak: 4.90 },
  '1-4': { peak: 7.20, offpeak: 5.50 },
  // NR + Overground avoiding Zone 1 (with Pink Card Reader validation)
  '2-2': { peak: 2.80, offpeak: 2.30 },
  '2-3': { peak: 3.10, offpeak: 2.50 },
  '2-4': { peak: 3.90, offpeak: 2.90 },
  '3-4': { peak: 3.10, offpeak: 2.50 },
};

function floorTo5p(val) {
  return Math.floor(Math.round(val * 1e6) / 5e4) * 0.05;
}

function isOysterDiscountRailcard(rc) {
  return ['16-25', '26-30', 'Senior', 'Disabled Persons', 'HM Forces', 'Veterans'].includes(rc);
}

/**
 * Price a cross-London PAYG journey based on zones traversed and mode mix.
 */
export function priceCrossLondonPath({ minZone, maxZone, enteredZone1, usedNR, usedTfL, window = 'offpeak', railcard = 'None' }) {
  const zLow = enteredZone1 ? 1 : Math.max(2, minZone);
  const zHigh = Math.max(zLow, Math.min(4, maxZone));
  const key = `${zLow}-${zHigh}`;
  const isMixed = usedNR && usedTfL;
  const table = isMixed ? NR_MIXED_FARES : TFL_ONLY_FARES;
  const row = table[key] || table['1-3'];
  const isPeak = window === 'peak';
  let fare = isPeak ? row.peak : row.offpeak;

  // Linked Oyster railcards receive 34% off off-peak TfL PAYG fares (floored to 5p)
  if (!isPeak && isOysterDiscountRailcard(railcard)) {
    fare = floorTo5p(fare * (2 / 3));
  }
  return Math.round(fare * 100) / 100;
}

// Effective single zone of a node for boundary-optimistic TfL fare calculation
function bestZoneForNode(nodeId, targetPreferHigher = true) {
  const z = LONDON_NODES[nodeId]?.zones || [2];
  return targetPreferHigher ? Math.max(...z) : Math.min(...z);
}

function round2(val) {
  return Math.round(val * 100) / 100;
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
    const node = LONDON_NODES[nid];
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

function findModeTransferOsi(nodeId, prevMode, nextMode) {
  if ((prevMode === 'NR') === (nextMode === 'NR')) return null;
  const aliases = NODE_TO_OSI_NAMES[String(nodeId || '').toUpperCase()];
  if (!aliases || aliases.length < 2) return null;
  const nrNames = aliases.filter((n) => /\b(nr|tlnk)\b/i.test(n));
  const tflNames = aliases.filter((n) => !/\b(nr|tlnk)\b/i.test(n));
  if (!nrNames.length || !tflNames.length) return null;

  const fromList = prevMode === 'NR' ? nrNames : tflNames;
  const toList = nextMode === 'NR' ? nrNames : tflNames;
  for (const a of fromList) {
    for (const b of toList) {
      const match = findOsiBetween(a, b);
      if (match) return match;
    }
  }
  return null;
}

function lineTokens(line) {
  return String(line || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\bline\b/g, '')
    .split('/')
    .map((t) => t.trim())
    .filter(Boolean);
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
  const tb = new Set(lineTokens(b.line));
  return !ta.some((t) => tb.has(t));
}

function extractRouteSummary(pathEdges, fromId, toId, { window, railcard }) {
  let totalMins = 0;
  for (let i = 0; i < pathEdges.length; i++) {
    const e = pathEdges[i];
    totalMins += e.mins;
    if (i > 0 && pathEdges[i - 1].line !== e.line && e.mode !== 'WALK' && pathEdges[i - 1].mode !== 'WALK') {
      totalMins += INTERCHANGE_PENALTY_MINS;
    }
  }

  const { paidNodes, usedNR, usedTfL, enteredZone1 } = summarizeZoneUsage(pathEdges);

  // Identify Pink Card Reader taps: only at stations where the passenger actually
  // changes trains on a Zone 1-avoiding route. A train that merely runs through a
  // pink-reader station (e.g. the District through West Brompton to Earl's Court)
  // needs no tap there.
  const pinkReaders = [];
  if (!enteredZone1) {
    for (let i = 0; i < pathEdges.length - 1; i++) {
      const mid = pathEdges[i].to;
      const node = LONDON_NODES[mid];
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

  // Evaluate paid rail segments separated by mid-journey WALK edges for TfL OSI merging vs split charging
  const paidSegments = [];
  const walkBridges = []; // mid-journey WALK edges sitting between two paid segments
  let curSeg = [];
  for (let i = 0; i < pathEdges.length; i++) {
    const e = pathEdges[i];
    if (e.mode !== 'WALK') {
      curSeg.push(e);
    } else if (curSeg.length > 0 && pathEdges.slice(i + 1).some((later) => later.mode !== 'WALK')) {
      paidSegments.push(curSeg);
      curSeg = [];
      walkBridges.push(e);
    }
  }
  if (curSeg.length > 0) paidSegments.push(curSeg);

  const osiInterchanges = [];
  let nonOsiSplit = false;

  // Group contiguous paid segments bridged by valid OSIs into single charged PAYG journeys
  const mergedJourneys = paidSegments.length > 0 ? [[...paidSegments[0]]] : [];
  const validOsiBridges = [];
  for (let i = 0; i < walkBridges.length; i++) {
    const bridge = walkBridges[i];
    const nextSeg = paidSegments[i + 1] || [];
    const osi = findOsiBetween(bridge.from, bridge.to);
    if (osi && bridge.mins <= osi.mins) {
      mergedJourneys[mergedJourneys.length - 1].push(...nextSeg);
      validOsiBridges.push({ bridge, osi, segBefore: paidSegments[i], segAfter: nextSeg });
    } else {
      nonOsiSplit = true;
      mergedJourneys.push([...nextSeg]);
    }
  }

  const fareGbp = paidNodes.size === 0
    ? 0
    : round2(mergedJourneys.reduce((sum, segEdges) => sum + priceSegmentEdges(segEdges, window, railcard), 0));

  let totalOsiSaving = 0;
  if (validOsiBridges.length > 0 && !nonOsiSplit) {
    const splitCost = round2(
      paidSegments.reduce((sum, segEdges) => sum + priceSegmentEdges(segEdges, window, railcard), 0)
    );
    totalOsiSaving = Math.max(0, round2(splitCost - fareGbp));
  }

  for (let i = 0; i < validOsiBridges.length; i++) {
    const { bridge, osi, segBefore, segAfter } = validOsiBridges[i];
    const pairSplitSaving =
      validOsiBridges.length === 1 && !nonOsiSplit
        ? totalOsiSaving
        : Math.max(
            0,
            round2(
              priceSegmentEdges(segBefore, window, railcard) +
                priceSegmentEdges(segAfter, window, railcard) -
                priceSegmentEdges([...segBefore, ...segAfter], window, railcard)
            )
          );
    osiInterchanges.push({
      kind: 'walk-osi',
      from: bridge.from,
      to: bridge.to,
      fromName: LONDON_NODES[bridge.from]?.name || bridge.from,
      toName: LONDON_NODES[bridge.to]?.name || bridge.to,
      ruleNameA: osi.nameA,
      ruleNameB: osi.nameB,
      walkMins: bridge.mins,
      maxMins: osi.mins,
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
    const txOsi = findModeTransferOsi(nodeId, a.mode, b.mode);
    if (txOsi) {
      seenStationOsi.add(nodeId);
      osiInterchanges.push({
        kind: 'station-osi',
        from: nodeId,
        to: nodeId,
        fromName: LONDON_NODES[nodeId]?.name || nodeId,
        toName: LONDON_NODES[nodeId]?.name || nodeId,
        ruleNameA: txOsi.nameA,
        ruleNameB: txOsi.nameB,
        walkMins: INTERCHANGE_PENALTY_MINS,
        maxMins: txOsi.mins,
        type: txOsi.type,
        paperAllowed: txOsi.paperAllowed,
        contactlessOnly: txOsi.contactlessOnly,
        notes: txOsi.notes,
        savedVsSplitGbp: 0,
      });
    }
  }

  // Collapse consecutive legs on the same line
  const legs = [];
  for (const e of pathEdges) {
    const prev = legs[legs.length - 1];
    if (prev && prev.line === e.line && prev.mode === e.mode) {
      prev.to = e.to;
      prev.toName = LONDON_NODES[e.to]?.name || e.to;
      prev.mins += e.mins;
      prev.stops += 1;
    } else {
      legs.push({
        from: e.from,
        fromName: LONDON_NODES[e.from]?.name || e.from,
        to: e.to,
        toName: LONDON_NODES[e.to]?.name || e.to,
        mode: e.mode,
        line: e.line,
        mins: e.mins,
        stops: 1,
      });
    }
  }

  return {
    from: fromId,
    to: toId,
    totalMins,
    fareGbp,
    avoidsZone1: !enteredZone1,
    modeMix: usedNR && usedTfL ? 'NR+TfL Mixed' : usedNR ? 'National Rail' : 'TfL Only',
    pinkCardReaderStations: pinkReaders,
    osiInterchanges,
    osiSavingGbp: totalOsiSaving,
    nonOsiSplit,
    legs,
  };
}

/**
 * Classic Dijkstra for Fastest Path (minimises total travel + interchange minutes).
 */
function runFastestDijkstra(adj, fromId, toId, { avoidZone1Only = false, forbidNR = false } = {}) {
  // State key: `${node}|${lastLine}`
  const dist = new Map();
  const prev = new Map();
  const startKey = `${fromId}|START`;
  dist.set(startKey, 0);
  const queue = [{ key: startKey, node: fromId, lastLine: 'START', lastMode: 'WALK', mins: 0 }];

  let bestEndKey = null;
  let bestEndMins = Infinity;

  while (queue.length > 0) {
    queue.sort((a, b) => a.mins - b.mins);
    const cur = queue.shift();
    if (cur.mins > (dist.get(cur.key) ?? Infinity)) continue;
    if (cur.node === toId) {
      bestEndKey = cur.key;
      bestEndMins = cur.mins;
      break;
    }

    for (const edge of adj.get(cur.node) || []) {
      if (forbidNR && edge.mode === 'NR') continue;
      if (avoidZone1Only && edge.mode !== 'WALK') {
        const destNode = LONDON_NODES[edge.to];
        const origNode = LONDON_NODES[cur.node];
        if ((destNode?.zones.length === 1 && destNode.zones[0] === 1) || (origNode?.zones.length === 1 && origNode.zones[0] === 1)) {
          continue;
        }
      }
      const penalty =
        cur.lastLine !== 'START' && cur.lastLine !== edge.line && edge.mode !== 'WALK' && cur.lastMode !== 'WALK'
          ? INTERCHANGE_PENALTY_MINS
          : 0;
      const nextMins = cur.mins + edge.mins + penalty;
      const nextKey = `${edge.to}|${edge.line}`;
      if (nextMins < (dist.get(nextKey) ?? Infinity)) {
        dist.set(nextKey, nextMins);
        prev.set(nextKey, { prevKey: cur.key, edge: { from: cur.node, ...edge } });
        queue.push({ key: nextKey, node: edge.to, lastLine: edge.line, lastMode: edge.mode, mins: nextMins });
      }
    }
  }

  if (!bestEndKey || bestEndMins === Infinity) return null;
  const pathEdges = [];
  let k = bestEndKey;
  while (prev.has(k)) {
    const step = prev.get(k);
    pathEdges.push(step.edge);
    k = step.prevKey;
  }
  pathEdges.reverse();
  return pathEdges;
}

/**
 * Find Pareto-optimal Fastest vs Cheapest Cross-London routes using Dijkstra's algorithm.
 *
 * @param {string} fromId - Origin node ID (e.g. 'PUT')
 * @param {string} toId - Destination node ID (e.g. 'EUS')
 * @param {{ window?: 'peak'|'offpeak', railcard?: string }} [opts]
 */
export function findCrossLondonRoutes(fromId, toId, opts = {}) {
  const from = String(fromId || '').toUpperCase();
  const to = String(toId || '').toUpperCase();
  if (!LONDON_NODES[from] || !LONDON_NODES[to]) {
    return { ok: false, error: `Unknown London graph node(s): ${from} -> ${to}` };
  }
  const window = opts.window || 'offpeak';
  const railcard = opts.railcard || 'None';
  const adj = buildAdjacency();

  // 1. Fastest overall path (unconstrained Dijkstra)
  const fastestEdges = runFastestDijkstra(adj, from, to);
  if (!fastestEdges) {
    return { ok: false, error: `No route found between ${from} and ${to}` };
  }
  const fastest = extractRouteSummary(fastestEdges, from, to, { window, railcard });

  // 2. Candidate lower-cost paths via constrained Dijkstra passes:
  //    (a) Avoiding Zone 1 completely (Overground orbital + walking end if destination is Zone 1)
  //    (b) Pure TfL only (avoiding NR+Tube mixed-mode surcharge)
  //    (c) Pure TfL + Avoiding Zone 1
  const candidatePasses = [
    runFastestDijkstra(adj, from, to, { avoidZone1Only: true, forbidNR: false }),
    runFastestDijkstra(adj, from, to, { avoidZone1Only: false, forbidNR: true }),
    runFastestDijkstra(adj, from, to, { avoidZone1Only: true, forbidNR: true }),
  ]
    .filter(Boolean)
    .map((edges) => extractRouteSummary(edges, from, to, { window, railcard }));

  // Deduplicate and pick cheapest (breaking ties by fastest time)
  const allOptions = [fastest, ...candidatePasses];
  allOptions.sort((a, b) => a.fareGbp - b.fareGbp || a.totalMins - b.totalMins);
  const cheapest = allOptions[0];

  const costSavingGbp = Math.round((fastest.fareGbp - cheapest.fareGbp) * 100) / 100;
  const timeDiffMins = cheapest.totalMins - fastest.totalMins;
  const valuePerHourGbp = timeDiffMins > 0 && costSavingGbp > 0
    ? Math.round((costSavingGbp / (timeDiffMins / 60)) * 100) / 100
    : null;

  const osiBannerSaving = Math.max(fastest.osiSavingGbp || 0, cheapest.osiSavingGbp || 0);
  const tradeoff =
    costSavingGbp > 0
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

  return {
    ok: true,
    from,
    to,
    window,
    railcard,
    fastest,
    cheapest,
    tradeoff,
    alternatives: candidatePasses,
  };
}
