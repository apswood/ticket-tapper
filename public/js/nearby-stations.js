// Offline nearby-station discovery & Convenience Cost (£/hr) scoring engine.
// Strictly lazy-loaded: zero DOM, zero network, zero geolocation (ADR-0004, ADR-0009).

import {
  clampWalkMinutes,
  DEFAULT_MAX_WALK_MIN,
  FARE_PROVENANCE,
  round2,
} from './data.js';
import {
  estimateWalk,
  STANDARD_WALK_PACE_MPM,
  STEP_FREE_WALK_PACE_MPM,
  DEFAULT_DETOUR_FACTOR,
} from './walk-barriers.js';

export const MAX_NEARBY_CANDIDATES_CAP = 10;
export const WORTH_WALKING_MIN_SAVING_GBP = 0.5;
export const WORTH_WALKING_MIN_GBP_PER_HR = 5.0;

const VALID_STEP_FREE = new Set(['full', 'partial', 'none', 'unknown']);
const VALID_PROVENANCE = new Set(Object.values(FARE_PROVENANCE));
const OVERGROUND_LINES = new Set(['Liberty', 'Lioness', 'Mildmay', 'Suffragette', 'Weaver', 'Windrush', 'Overground']);
const METRES_PER_DEG_LAT = 111132;
const MIN_METRES_PER_DEG_LON_UK = 62000; // conservative lower bound for UK latitudes so bbox never misses a hit

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const cleanText = (val) => (typeof val === 'string' ? val.replace(CONTROL_CHARS_RE, '').trim() : '');

function hasValidCoords(stn) {
  return (
    Boolean(stn) &&
    Number.isFinite(stn.lat) &&
    Number.isFinite(stn.lon) &&
    stn.lat >= -90 &&
    stn.lat <= 90 &&
    stn.lon >= -180 &&
    stn.lon <= 180
  );
}

/** Strict 4-state step-free normaliser: never coerces 'unknown' to 'full' or 'none'. */
export function normalizeStepFree(raw) {
  return typeof raw === 'string' && VALID_STEP_FREE.has(raw) ? raw : 'unknown';
}

function getStationLines(stn) {
  if (Array.isArray(stn.lines)) return stn.lines.filter((l) => typeof l === 'string' && l);
  if (typeof stn.linesText === 'string' && stn.linesText) {
    return stn.linesText.split(' · ').filter(Boolean);
  }
  return [];
}

function classifyModes(stn) {
  const lines = getStationLines(stn);
  const hasEl = lines.includes('Elizabeth line');
  const hasDlr = lines.includes('DLR');
  const hasOverground = lines.some((l) => OVERGROUND_LINES.has(l));
  const hasTram = lines.includes('Tram');
  const hasTube = Boolean(stn.isTube);
  const hasNr = Boolean(stn.isNr) || lines.includes('National Rail') || lines.includes('Thameslink');
  const hasTfL = hasTube || hasDlr || hasEl || hasOverground || hasTram;

  let mode = 'National Rail';
  if (hasTube) mode = 'Tube';
  else if (hasEl) mode = 'Elizabeth line';
  else if (hasDlr) mode = 'DLR';
  else if (hasOverground) mode = 'Overground';
  else if (hasTram) mode = 'Tram';

  return { mode, hasTube, hasDlr, hasEl, hasOverground, hasTram, hasNr, hasTfL };
}

function parseZoneBounds(zoneStr) {
  const z = cleanText(zoneStr);
  if (!z || z === 'Outside') return null;
  if (z === 'Trams fare zone') return { min: 5, max: 5, key: z };
  const matches = z.match(/\d+/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 9);
  if (nums.length === 0) return null;
  return { min: Math.min(...nums), max: Math.max(...nums), key: z };
}

function stationDisplayName(stn) {
  const name = cleanText(stn.name);
  const qual = cleanText(stn.qualifier);
  return qual ? `${name} (${qual})` : name;
}

function stepFreeWarningText(stepFree, stepFreeMode, stepFreeCaveat) {
  if (!stepFreeMode) return null;
  const notes = [];
  if (stepFree === 'none') notes.push('Not step-free — stairs required.');
  else if (stepFree === 'partial') notes.push('Partially step-free — check platform access before travelling.');
  else if (stepFree === 'unknown') notes.push('Step-free not confirmed — check TfL before travelling.');
  if (stepFreeCaveat) notes.push(stepFreeCaveat);
  return notes.length > 0 ? notes.join(' ') : null;
}

function formatGbp(amount) {
  return `£${amount.toFixed(2)}`;
}

function buildHeadline({ displayName, mode, zone, walkMin, savingPerDay, extraMins, convenienceCostPerHrGbp, direct }) {
  const zoneLabel = zone ? (zone === 'Trams fare zone' ? zone : `Zone ${zone}`) : '';
  const meta = zoneLabel ? ` (${zoneLabel}, ${mode})` : ` (${mode})`;
  const prefix = direct
    ? `Walk ${walkMin} min directly to ${displayName}`
    : `Walk ${walkMin} min to ${displayName}${meta}`;
  const savingPart = `save ${formatGbp(savingPerDay)}/day`;
  if (extraMins <= 0) {
    return `${prefix} to ${savingPart} — no extra journey time`;
  }
  if (convenienceCostPerHrGbp !== null) {
    return `${prefix} to ${savingPart} (${formatGbp(convenienceCostPerHrGbp)}/hr equivalent)`;
  }
  return `${prefix} to ${savingPart}`;
}

function fareProfileKey(stn, modeInfo, zoneInfo) {
  const zKey = zoneInfo ? zoneInfo.key : cleanText(stn.zone) || 'unknown';
  const bucket = modeInfo.hasTfL && modeInfo.hasNr
    ? 'tfl+nr'
    : modeInfo.hasTfL
      ? 'tfl'
      : modeInfo.hasNr
        ? 'nr'
        : 'other';
  return `${zKey}\0${bucket}\0${modeInfo.mode}`;
}

function buildOsiExclusionSet(osiStationIds) {
  const out = new Set();
  if (!osiStationIds) return out;
  for (const item of osiStationIds) {
    if (typeof item === 'string' && item.trim()) out.add(item.trim().toLowerCase());
  }
  return out;
}

function isSameHub(a, b) {
  if (a.id && b.id && a.id === b.id) return true;
  if (
    cleanText(a.name).toLowerCase() === cleanText(b.name).toLowerCase() &&
    cleanText(a.qualifier).toLowerCase() === cleanText(b.qualifier).toLowerCase()
  ) {
    return true;
  }
  return false;
}

function isExcludedOsi(stn, osiSet) {
  if (stn.isOsi === true || stn.osiOnly === true) return true;
  if (osiSet.size === 0) return false;
  if (stn.id && osiSet.has(String(stn.id).trim().toLowerCase())) return true;
  if (stn.name && osiSet.has(String(stn.name).trim().toLowerCase())) return true;
  return false;
}

function resolveCandidateFare(fareResult) {
  if (!fareResult || typeof fareResult !== 'object') return null;
  let savingPerDay = null;
  if (fareResult.savingPerDay !== undefined) {
    savingPerDay = Number.isFinite(fareResult.savingPerDay) ? round2(fareResult.savingPerDay) : null;
  } else if (Number.isFinite(fareResult.baseFare) && Number.isFinite(fareResult.altFare)) {
    savingPerDay = round2(fareResult.baseFare - fareResult.altFare);
  }
  if (savingPerDay === null || !(savingPerDay > 0)) return null;

  const provenance =
    typeof fareResult.provenance === 'string' && VALID_PROVENANCE.has(fareResult.provenance)
      ? fareResult.provenance
      : FARE_PROVENANCE.ZONE_ESTIMATE;

  return {
    savingPerDay,
    savingPerWeek: Number.isFinite(fareResult.savingPerWeek) ? round2(fareResult.savingPerWeek) : null,
    baseFare: Number.isFinite(fareResult.baseFare) ? round2(fareResult.baseFare) : null,
    altFare: Number.isFinite(fareResult.altFare) ? round2(fareResult.altFare) : null,
    provenance,
    avoidsZone1: Boolean(fareResult.avoidsZone1),
    crossesMajorBoundary: Boolean(fareResult.crossesMajorBoundary),
    baseRailMins: Number.isFinite(fareResult.baseRailMins) ? fareResult.baseRailMins : null,
    altRailMins: Number.isFinite(fareResult.altRailMins) ? fareResult.altRailMins : null,
  };
}

function computeTimeAndCost(walkMin, savingPerDay, fareResolved, railTimeResult) {
  const baseRailMins = Number.isFinite(railTimeResult?.baseRailMins)
    ? railTimeResult.baseRailMins
    : fareResolved.baseRailMins;
  const altRailMins = Number.isFinite(railTimeResult?.altRailMins)
    ? railTimeResult.altRailMins
    : fareResolved.altRailMins;

  const extraMins =
    Number.isFinite(baseRailMins) && Number.isFinite(altRailMins)
      ? Math.round(walkMin + (altRailMins - baseRailMins))
      : walkMin;

  const convenienceCostPerHrGbp =
    extraMins > 0 ? round2((savingPerDay / extraMins) * 60) : null;

  return { extraMins, convenienceCostPerHrGbp };
}

function collectEndCandidates({ which, anchor, other, stations, effectiveMaxWalkMin, stepFreeMode, stepFreeDetourMult, paceMpm, osiSet }) {
  if (!hasValidCoords(anchor)) {
    return { candidates: [], blocked: [], skippedInvalid: anchor ? 1 : 0 };
  }
  const maxStraightM = Math.ceil((effectiveMaxWalkMin * paceMpm) / DEFAULT_DETOUR_FACTOR);
  const dLat = maxStraightM / METRES_PER_DEG_LAT;
  const dLon = maxStraightM / MIN_METRES_PER_DEG_LON_UK;

  const rawHits = [];
  const blocked = [];
  let skippedInvalid = 0;

  for (let i = 0; i < stations.length; i++) {
    const stn = stations[i];
    if (!hasValidCoords(stn)) {
      skippedInvalid++;
      continue;
    }
    if (isSameHub(anchor, stn)) continue;
    if (other && isSameHub(other, stn)) continue;
    if (isExcludedOsi(stn, osiSet)) continue;

    if (Math.abs(stn.lat - anchor.lat) > dLat || Math.abs(stn.lon - anchor.lon) > dLon) {
      continue;
    }

    const walk = estimateWalk(anchor, stn, { stepFree: stepFreeMode, stepFreeDetourMult });
    if (walk.barrierBlocked) {
      if (walk.distM !== null && walk.distM <= maxStraightM) {
        blocked.push({
          which,
          id: cleanText(stn.id),
          name: cleanText(stn.name),
          qualifier: cleanText(stn.qualifier),
          displayName: stationDisplayName(stn),
          zone: cleanText(stn.zone),
          distM: walk.distM,
          crossingName: walk.crossingName,
          barrierNote: walk.barrierNote,
        });
      }
      continue;
    }
    if (!walk.ok || walk.distM === 0 || walk.walkMin === null || walk.walkMin > effectiveMaxWalkMin) {
      continue;
    }

    const modeInfo = classifyModes(stn);
    const zoneInfo = parseZoneBounds(stn.zone);
    const stepFree = normalizeStepFree(stn.stepFree);
    rawHits.push({
      which,
      stn,
      walk,
      modeInfo,
      zoneInfo,
      stepFree,
      profileKey: fareProfileKey(stn, modeInfo, zoneInfo),
    });
  }

  // Prefer fully step-free stations when stepFreeMode is active, then shortest walk.
  rawHits.sort((a, b) => {
    if (stepFreeMode) {
      const aFull = a.stepFree === 'full' ? 0 : 1;
      const bFull = b.stepFree === 'full' ? 0 : 1;
      if (aFull !== bFull) return aFull - bFull;
    }
    if (a.walk.walkMin !== b.walk.walkMin) return a.walk.walkMin - b.walk.walkMin;
    if (a.walk.distM !== b.walk.distM) return a.walk.distM - b.walk.distM;
    return cleanText(a.stn.id).localeCompare(cleanText(b.stn.id));
  });

  // Deduplicate by (zone, fare bucket) keeping the best walk in each fare class.
  const byProfile = new Map();
  for (let i = 0; i < rawHits.length; i++) {
    const h = rawHits[i];
    if (!byProfile.has(h.profileKey)) byProfile.set(h.profileKey, h);
  }

  blocked.sort((a, b) => a.distM - b.distM);

  return {
    candidates: [...byProfile.values()],
    blocked: blocked.slice(0, MAX_NEARBY_CANDIDATES_CAP),
    skippedInvalid,
  };
}

function allocateBudget(startList, endList, cap) {
  const half = Math.ceil(cap / 2);
  let takeStart = Math.min(startList.length, half);
  let takeEnd = Math.min(endList.length, cap - takeStart);
  if (takeStart + takeEnd < cap) {
    takeStart = Math.min(startList.length, cap - takeEnd);
  }
  return [...startList.slice(0, takeStart), ...endList.slice(0, takeEnd)];
}

function sortResults(list) {
  list.sort((a, b) => {
    if (b.savingPerDay !== a.savingPerDay) return b.savingPerDay - a.savingPerDay;
    if (a.extraMins !== b.extraMins) return a.extraMins - b.extraMins;
    if (a.distM !== b.distM) return a.distM - b.distM;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Discovers cheaper nearby start/end stations within a clamped walking limit.
 * Strictly separates walkStart / walkEnd from mid-journey OSIs and caps evaluateFare calls (<= 10 total).
 */
export function findNearbyStations({
  origin = null,
  dest = null,
  stations = [],
  maxWalkMin = DEFAULT_MAX_WALK_MIN,
  stepFreeMode = false,
  stepFreeDetourMult = 1,
  evaluateFare = null,
  railTimeFn = null,
  maxCandidates = MAX_NEARBY_CANDIDATES_CAP,
  osiStationIds = null,
} = {}) {
  const sfMode = Boolean(stepFreeMode);
  const paceMpm = sfMode ? STEP_FREE_WALK_PACE_MPM : STANDARD_WALK_PACE_MPM;
  const effectiveMaxWalkMin = clampWalkMinutes(maxWalkMin, DEFAULT_MAX_WALK_MIN);

  const empty = {
    nearby: [],
    suppressedNearby: [],
    directWalk: null,
    blockedBarriers: [],
    effectiveMaxWalkMin,
    stepFreeMode: sfMode,
    paceMpm,
    evaluatedCount: 0,
    skippedInvalidCoords: 0,
  };

  if (effectiveMaxWalkMin === 0 || !Array.isArray(stations) || typeof evaluateFare !== 'function') {
    return empty;
  }

  const rawCap = Number.isInteger(maxCandidates) ? maxCandidates : MAX_NEARBY_CANDIDATES_CAP;
  const cap = Math.min(MAX_NEARBY_CANDIDATES_CAP, Math.max(1, rawCap));
  const osiSet = buildOsiExclusionSet(osiStationIds);
  let evaluatedCount = 0;

  // Direct origin <-> destination walking option (e.g. Euston <-> King's Cross, Covent Garden <-> Leicester Square).
  let directWalk = null;
  if (hasValidCoords(origin) && hasValidCoords(dest) && !isSameHub(origin, dest)) {
    const dw = estimateWalk(origin, dest, { stepFree: sfMode, stepFreeDetourMult });
    if (dw.ok && dw.distM > 0 && dw.walkMin !== null && dw.walkMin <= effectiveMaxWalkMin) {
      const originName = cleanText(origin.name);
      const destName = cleanText(dest.name);
      evaluatedCount++;
      const fareRes = resolveCandidateFare(
        evaluateFare({
          which: 'direct',
          candidate: dest,
          origin,
          dest,
          fromTflName: originName,
          toTflName: destName,
          walkMin: dw.walkMin,
          distM: dw.distM,
          stepFreeMode: sfMode,
        })
      );
      if (fareRes) {
        const railRes = typeof railTimeFn === 'function'
          ? railTimeFn({ which: 'direct', origin, dest, candidate: dest })
          : null;
        const { extraMins, convenienceCostPerHrGbp } = computeTimeAndCost(
          dw.walkMin,
          fareRes.savingPerDay,
          fareRes,
          railRes
        );
        const destSf = normalizeStepFree(dest.stepFree);
        const displayName = stationDisplayName(dest);
        const directWorthWalking =
          fareRes.savingPerDay >= WORTH_WALKING_MIN_SAVING_GBP &&
          (convenienceCostPerHrGbp === null || convenienceCostPerHrGbp >= WORTH_WALKING_MIN_GBP_PER_HR);
        directWalk = {
          which: 'direct',
          id: cleanText(dest.id),
          name: destName,
          qualifier: cleanText(dest.qualifier),
          displayName,
          fromTflName: originName,
          toTflName: destName,
          mode: 'Walk',
          zone: cleanText(dest.zone),
          distM: dw.distM,
          walkDistM: dw.walkDistM,
          walkMin: dw.walkMin,
          extraMins,
          savingPerDay: fareRes.savingPerDay,
          savingPerWeek: fareRes.savingPerWeek,
          convenienceCostPerHrGbp,
          stepFree: destSf,
          stepFreeWarning: stepFreeWarningText(destSf, sfMode, dw.stepFreeCaveat),
          stepFreeCaveat: dw.stepFreeCaveat,
          provenance: fareRes.provenance,
          worthWalking: directWorthWalking,
          barrierApplied: dw.barrierApplied,
          barrierNote: dw.barrierNote,
          headline: buildHeadline({
            displayName,
            mode: 'Walk',
            zone: cleanText(dest.zone),
            walkMin: dw.walkMin,
            savingPerDay: fareRes.savingPerDay,
            extraMins,
            convenienceCostPerHrGbp,
            direct: true,
          }),
        };
      }
    }
  }

  const startRes = origin
    ? collectEndCandidates({
      which: 'walkStart',
      anchor: origin,
      other: dest,
      stations,
      effectiveMaxWalkMin,
      stepFreeMode: sfMode,
      stepFreeDetourMult,
      paceMpm,
      osiSet,
    })
    : { candidates: [], blocked: [], skippedInvalid: 0 };

  const endRes = dest
    ? collectEndCandidates({
      which: 'walkEnd',
      anchor: dest,
      other: origin,
      stations,
      effectiveMaxWalkMin,
      stepFreeMode: sfMode,
      stepFreeDetourMult,
      paceMpm,
      osiSet,
    })
    : { candidates: [], blocked: [], skippedInvalid: 0 };

  const invalidAnchors = (origin && !hasValidCoords(origin) ? 1 : 0) + (dest && !hasValidCoords(dest) ? 1 : 0);
  let invalidStations = 0;
  for (let i = 0; i < stations.length; i++) {
    if (!hasValidCoords(stations[i])) invalidStations++;
  }
  const skippedInvalidCoords = invalidAnchors + invalidStations;

  const remainingBudget = Math.max(0, cap - evaluatedCount);
  const pool = allocateBudget(startRes.candidates, endRes.candidates, remainingBudget);
  pool.sort((a, b) => a.walk.walkMin - b.walk.walkMin || a.walk.distM - b.walk.distM);

  const nearby = [];
  const suppressedNearby = [];
  const seenSavingKey = new Set();

  for (let i = 0; i < pool.length; i++) {
    const entry = pool[i];
    const { which, stn, walk, modeInfo, zoneInfo, stepFree } = entry;
    const anchor = which === 'walkStart' ? origin : dest;
    const candName = cleanText(stn.name);
    const fromTflName = which === 'walkStart' ? candName : cleanText(origin?.name);
    const toTflName = which === 'walkEnd' ? candName : cleanText(dest?.name);

    evaluatedCount++;
    const rawFare = evaluateFare({
      which,
      candidate: stn,
      origin,
      dest,
      fromTflName,
      toTflName,
      walkMin: walk.walkMin,
      distM: walk.distM,
      stepFreeMode: sfMode,
    });
    const fareRes = resolveCandidateFare(rawFare);
    if (!fareRes) continue;

    // Post-evaluation dedupe: collapse duplicate same-fare-class candidates (e.g. Bethnal Green Rail vs Weaver if same fare).
    const zKey = zoneInfo ? zoneInfo.key : cleanText(stn.zone);
    const savingDedupeKey = `${which}\0${zKey}\0${fareRes.savingPerDay.toFixed(2)}`;
    if (seenSavingKey.has(savingDedupeKey)) continue;
    seenSavingKey.add(savingDedupeKey);

    const railRes = typeof railTimeFn === 'function'
      ? railTimeFn({ which, origin, dest, candidate: stn })
      : null;
    const { extraMins, convenienceCostPerHrGbp } = computeTimeAndCost(
      walk.walkMin,
      fareRes.savingPerDay,
      fareRes,
      railRes
    );

    const anchorZone = parseZoneBounds(anchor?.zone);
    const avoidsZone1 =
      fareRes.avoidsZone1 ||
      Boolean(anchorZone && anchorZone.min === 1 && zoneInfo && zoneInfo.min >= 2);
    const crossesMajorBoundary =
      fareRes.crossesMajorBoundary ||
      Boolean(anchorZone && zoneInfo && zoneInfo.max < anchorZone.max);

    const worthWalking =
      fareRes.savingPerDay >= WORTH_WALKING_MIN_SAVING_GBP &&
      (convenienceCostPerHrGbp === null ||
        convenienceCostPerHrGbp >= WORTH_WALKING_MIN_GBP_PER_HR ||
        avoidsZone1 ||
        crossesMajorBoundary);

    const displayName = stationDisplayName(stn);
    const record = {
      which,
      id: cleanText(stn.id),
      name: candName,
      qualifier: cleanText(stn.qualifier),
      displayName,
      fromTflName,
      toTflName,
      mode: modeInfo.mode,
      zone: cleanText(stn.zone),
      distM: walk.distM,
      walkDistM: walk.walkDistM,
      walkMin: walk.walkMin,
      extraMins,
      savingPerDay: fareRes.savingPerDay,
      savingPerWeek: fareRes.savingPerWeek,
      baseFare: fareRes.baseFare,
      altFare: fareRes.altFare,
      convenienceCostPerHrGbp,
      stepFree,
      stepFreeWarning: stepFreeWarningText(stepFree, sfMode, walk.stepFreeCaveat),
      stepFreeCaveat: walk.stepFreeCaveat,
      provenance: fareRes.provenance,
      worthWalking,
      avoidsZone1,
      crossesMajorBoundary,
      barrierApplied: walk.barrierApplied,
      barrierNote: walk.barrierNote,
      crossingName: walk.crossingName,
      headline: buildHeadline({
        displayName,
        mode: modeInfo.mode,
        zone: cleanText(stn.zone),
        walkMin: walk.walkMin,
        savingPerDay: fareRes.savingPerDay,
        extraMins,
        convenienceCostPerHrGbp,
        direct: false,
      }),
    };

    if (worthWalking) nearby.push(record);
    else suppressedNearby.push(record);
  }

  sortResults(nearby);
  sortResults(suppressedNearby);

  const blockedBarriers = [...startRes.blocked, ...endRes.blocked]
    .sort((a, b) => a.distM - b.distM)
    .slice(0, MAX_NEARBY_CANDIDATES_CAP);

  return {
    nearby,
    suppressedNearby,
    directWalk,
    blockedBarriers,
    effectiveMaxWalkMin,
    stepFreeMode: sfMode,
    paceMpm,
    evaluatedCount,
    skippedInvalidCoords,
  };
}
