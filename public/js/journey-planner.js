/**
 * Multi-Terminus "Next Valid Train" & Quickest Journey Planner (TICK-P06-04).
 *
 * Compares multiple London termini simultaneously (e.g. (STP | KGX | MOG) -> WGC)
 * either right now (via cached /api/departures Darwin LDBWS) or at a user-selected
 * departure time, ranking Quickest Arrival vs Cheapest Valid Ticket using National Rail
 * restriction-code windows (public/js/rdm-restrictions.js) and station metadata
 * (public/js/rdm-stations.js).
 */
import { isRestrictionValidAt } from './rdm-restrictions.js';
import { getRdmStationInfo, RDM_STATIONS_META } from './rdm-stations.js';

export const PLANNER_LICENCE = Object.freeze({
  publisher: RDM_STATIONS_META.publisher,
  attribution: 'Powered by National Rail via Rail Data Marketplace',
  nonEndorsement: RDM_STATIONS_META.nonEndorsement,
  disclaimer: RDM_STATIONS_META.disclaimer,
});

export const MULTI_TERMINUS_GROUPS = Object.freeze({
  WGC: {
    destination: 'WGC',
    label: 'Welwyn Garden City',
    origins: ['KGX', 'MOG', 'STP'],
    defaultWalkMins: { KGX: 0, STP: 4, MOG: 0 },
    typicalJourneyMins: { KGX: 25, MOG: 43, STP: 33 },
    defaultFareTiers: [
      { id: 'super-offpeak', label: 'Super Off-Peak Day Return', restrictionCode: 'US', price: 12.10 },
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: 'C4', price: 14.90 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 21.80 },
    ],
    // Representative hourly departure minutes past the hour for offline/chosen-time planning
    typicalDepartMinutes: {
      KGX: [6, 22, 36, 52],
      MOG: [8, 28, 48],
      STP: [14, 44],
    },
  },
  SVG: {
    destination: 'SVG',
    label: 'Stevenage',
    origins: ['KGX', 'MOG', 'STP'],
    defaultWalkMins: { KGX: 0, STP: 4, MOG: 0 },
    typicalJourneyMins: { KGX: 23, MOG: 51, STP: 38 },
    defaultFareTiers: [
      { id: 'super-offpeak', label: 'Super Off-Peak Day Return', restrictionCode: 'US', price: 15.60 },
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: 'C4', price: 19.40 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 29.20 },
    ],
    typicalDepartMinutes: {
      KGX: [5, 22, 35, 52],
      MOG: [12, 42],
      STP: [14, 44],
    },
  },
  BTN: {
    destination: 'BTN',
    label: 'Brighton',
    origins: ['VIC', 'LBG', 'BFR', 'STP'],
    defaultWalkMins: { VIC: 0, LBG: 0, BFR: 0, STP: 0 },
    typicalJourneyMins: { VIC: 58, LBG: 63, BFR: 70, STP: 82 },
    defaultFareTiers: [
      { id: 'thameslink-offpeak', label: 'Thameslink Only Off-Peak', restrictionCode: 'B1', price: 22.80, operatorFilter: 'TL' },
      { id: 'any-offpeak', label: 'Any Permitted Off-Peak', restrictionCode: 'B1', price: 29.50 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 48.90 },
    ],
    typicalDepartMinutes: {
      VIC: [0, 15, 30, 45],
      LBG: [7, 22, 37, 52],
      BFR: [1, 16, 31, 46],
      STP: [25, 55],
    },
  },
  SAC: {
    destination: 'SAC',
    label: 'St Albans City',
    origins: ['STP', 'ZFD', 'BFR'],
    defaultWalkMins: { STP: 0, ZFD: 0, BFR: 0 },
    typicalJourneyMins: { STP: 20, ZFD: 25, BFR: 29 },
    defaultFareTiers: [
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: '8A', price: 14.30 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 21.00 },
    ],
    typicalDepartMinutes: {
      STP: [3, 12, 23, 32, 43, 52],
      ZFD: [8, 17, 28, 37, 48, 57],
      BFR: [4, 13, 24, 33, 44, 53],
    },
  },
});

function parseHHMM(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatHHMM(totalMinutes) {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Generate representative scheduled boards for a chosen departure time (when planning
 * ahead or when live Darwin LDBWS is offline/unconfigured).
 */
export function buildScheduledBoards(destinationCrs, { origins, departTime = '09:00', horizonMinutes = 90 } = {}) {
  const preset = MULTI_TERMINUS_GROUPS[String(destinationCrs || '').toUpperCase()];
  if (!preset) return [];
  const startMin = parseHHMM(departTime) ?? 540;
  const targetOrigins = origins?.length ? origins.map((c) => c.toUpperCase()) : preset.origins;

  return targetOrigins.map((crs) => {
    const minsList = preset.typicalDepartMinutes[crs] || [10, 40];
    const journeyMins = preset.typicalJourneyMins[crs] || 30;
    const services = [];
    const startHour = Math.floor(startMin / 60);

    for (let h = startHour; h <= startHour + Math.ceil(horizonMinutes / 60) + 1; h++) {
      for (const mm of minsList) {
        const depMin = h * 60 + mm;
        if (depMin < startMin || depMin > startMin + horizonMinutes) continue;
        const std = formatHHMM(depMin);
        const arr = formatHHMM(depMin + journeyMins);
        services.push({
          serviceId: `sched-${crs}-${std}`,
          originCrs: crs,
          destinationCrs: preset.destination,
          std,
          etd: 'On time',
          effectiveDep: std,
          isCancelled: false,
          platform: null,
          operator: crs === 'STP' || crs === 'ZFD' || crs === 'BFR' ? 'Thameslink' : 'Great Northern',
          operatorCode: crs === 'STP' || crs === 'ZFD' || crs === 'BFR' ? 'TL' : 'GN',
          callingPoints: [{ crs: preset.destination, name: preset.label, st: arr, et: 'On time', isCancelled: false }],
          estimatedArrival: arr,
          journeyMinutes: journeyMins,
        });
      }
    }

    return {
      originCrs: crs,
      locationName: getRdmStationInfo(crs)?.name || crs,
      filterToCrs: preset.destination,
      generatedAt: new Date().toISOString(),
      services,
    };
  });
}

/**
 * Rank departures across multiple origins (e.g. STP, KGX, MOG -> WGC) by:
 * 1. Quickest Arrival (effective arrival minutes accounting for walk offset)
 * 2. Cheapest Valid Ticket (evaluating National Rail restriction codes + split-station calls)
 */
export function rankMultiTerminusDepartures({
  origins,
  destination,
  boards = [],
  departTime = null,
  dayType = 'weekday',
  direction = 'fromLondon',
  fareTiers = null,
  walkMinutesByOrigin = {},
  requiredSplitCrs = null,
} = {}) {
  const destCrs = String(destination || '').toUpperCase();
  const preset = MULTI_TERMINUS_GROUPS[destCrs] || null;
  const tiers = (fareTiers && fareTiers.length ? fareTiers : preset?.defaultFareTiers || [
    { id: 'anytime', label: 'Anytime', restrictionCode: 'ANY', price: 0 },
  ]).slice().sort((a, b) => a.price - b.price);

  const activeBoards =
    boards && boards.length
      ? boards
      : buildScheduledBoards(destCrs, { origins: origins || preset?.origins, departTime: departTime || '09:00' });

  const baseClockMin = departTime ? parseHHMM(departTime) : null;
  const splitTarget = requiredSplitCrs ? String(requiredSplitCrs).toUpperCase() : null;

  const candidates = [];
  for (const board of activeBoards) {
    const origCrs = String(board.originCrs || '').toUpperCase();
    const walkMins = Number(walkMinutesByOrigin[origCrs] ?? preset?.defaultWalkMins?.[origCrs] ?? 0);
    const stationMeta = getRdmStationInfo(origCrs);

    for (const svc of board.services || []) {
      const depHHMM = svc.effectiveDep || svc.std;
      const depMin = parseHHMM(depHHMM);
      if (depMin === null) continue;

      // Must be reachable given departTime + walk offset
      if (baseClockMin !== null && depMin < baseClockMin + walkMins) {
        continue;
      }

      const fallbackDur = preset?.typicalJourneyMins?.[origCrs] || 30;
      const journeyMins = typeof svc.journeyMinutes === 'number' ? svc.journeyMinutes : fallbackDur;
      let arrMin = svc.estimatedArrival ? parseHHMM(svc.estimatedArrival) : depMin + journeyMins;
      if (arrMin !== null && arrMin < depMin) arrMin += 1440; // midnight rollover
      const arrHHMM = svc.estimatedArrival || formatHHMM(arrMin);

      const callingCrs = (svc.callingPoints || []).map((c) => String(c.crs || '').toUpperCase());
      const callsAtSplit = splitTarget ? callingCrs.includes(splitTarget) : true;

      // Evaluate every fare tier against this specific departure
      const tierEvaluations = tiers.map((tier) => {
        if (tier.operatorFilter && svc.operatorCode && tier.operatorFilter !== svc.operatorCode) {
          return {
            ...tier,
            valid: false,
            reason: `Restricted to ${tier.operatorFilter} services only.`,
            nextValidTime: null,
          };
        }
        const check = isRestrictionValidAt(tier.restrictionCode, svc.std || depHHMM, {
          dayType,
          direction,
          arriveHHMM: arrHHMM,
        });
        return { ...tier, ...check };
      });

      const cheapestValidTier = tierEvaluations.find((t) => t.valid) || null;
      const totalDoorToDoorMins = baseClockMin !== null ? arrMin - baseClockMin : journeyMins + walkMins;

      candidates.push({
        serviceId: svc.serviceId,
        originCrs: origCrs,
        originName: stationMeta?.name || board.locationName || origCrs,
        destinationCrs: destCrs,
        std: svc.std,
        etd: svc.etd,
        effectiveDep: depHHMM,
        estimatedArrival: arrHHMM,
        arrivalMinutes: arrMin,
        journeyMinutes: journeyMins,
        walkMinutes: walkMins,
        totalDoorToDoorMins,
        isCancelled: Boolean(svc.isCancelled),
        cancelReason: svc.cancelReason || null,
        platform: svc.platform || null,
        operator: svc.operator || 'National Rail',
        operatorCode: svc.operatorCode || null,
        callsAtSplit,
        stepFree: stationMeta?.stepFree || 'unknown',
        cheapestValidTier,
        tierEvaluations,
      });
    }
  }

  const runnable = candidates.filter((c) => !c.isCancelled && c.callsAtSplit);
  const byArrival = [...runnable].sort(
    (a, b) => a.arrivalMinutes - b.arrivalMinutes || (a.cheapestValidTier?.price ?? Infinity) - (b.cheapestValidTier?.price ?? Infinity)
  );
  const byCheapest = [...runnable]
    .filter((c) => c.cheapestValidTier)
    .sort((a, b) => a.cheapestValidTier.price - b.cheapestValidTier.price || a.arrivalMinutes - b.arrivalMinutes);

  const quickest = byArrival[0] || null;
  const cheapestValid = byCheapest[0] || null;

  let tradeoff = null;
  if (quickest && cheapestValid && quickest.cheapestValidTier && cheapestValid.cheapestValidTier) {
    const saveGbp = Math.round((quickest.cheapestValidTier.price - cheapestValid.cheapestValidTier.price) * 100) / 100;
    const extraMins = cheapestValid.arrivalMinutes - quickest.arrivalMinutes;
    if (saveGbp > 0) {
      tradeoff = {
        saveGbp,
        extraMins,
        summary: `Take ${cheapestValid.std} from ${cheapestValid.originCrs} (${cheapestValid.cheapestValidTier.label}): arrives +${extraMins} min later, saves £${saveGbp.toFixed(2)}.`,
      };
    }
  }

  return {
    destination: destCrs,
    origins: [...new Set(activeBoards.map((b) => b.originCrs))],
    departTime,
    dayType,
    generatedAt: activeBoards[0]?.generatedAt || new Date().toISOString(),
    quickest,
    cheapestValid,
    tradeoff,
    candidates: [...byArrival, ...candidates.filter((c) => c.isCancelled || !c.callsAtSplit)],
    licence: PLANNER_LICENCE,
  };
}

export async function fetchLiveMultiTerminus({ origins, destination, rows = 8, fetchImpl = fetch } = {}) {
  const qs = new URLSearchParams({
    origins: origins.map((c) => c.toUpperCase()).join(','),
    to: String(destination).toUpperCase(),
    rows: String(rows),
  });
  try {
    const res = await fetchImpl(`/api/departures?${qs.toString()}`);
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, mode: data.mode || 'error', error: data.error || `HTTP ${res.status}`, boards: [], licence: PLANNER_LICENCE };
    }
    return { ok: true, mode: 'live', boards: data.boards || [], generatedAt: data.generatedAt, licence: data.licence || PLANNER_LICENCE };
  } catch (err) {
    return { ok: false, mode: 'offline', error: err?.message || 'Offline', boards: [], licence: PLANNER_LICENCE };
  }
}
