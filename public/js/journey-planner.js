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
    corridorGroup: 'ECML & Great Northern',
    lineSummary: 'Great Northern & Thameslink',
    origins: ['KGX', 'STP', 'MOG', 'FPK'],
    defaultOrigins: ['KGX', 'STP', 'MOG'],
    defaultWalkMins: { KGX: 0, STP: 4, MOG: 0, FPK: 0 },
    typicalJourneyMins: { KGX: 25, MOG: 43, STP: 33, FPK: 20 },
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
      FPK: [11, 27, 41, 57],
    },
  },
  SVG: {
    destination: 'SVG',
    label: 'Stevenage',
    corridorGroup: 'ECML & Great Northern',
    lineSummary: 'ECML, Great Northern & Thameslink',
    origins: ['KGX', 'STP', 'MOG', 'FPK'],
    defaultOrigins: ['KGX', 'STP', 'MOG'],
    defaultWalkMins: { KGX: 0, STP: 4, MOG: 0, FPK: 0 },
    typicalJourneyMins: { KGX: 23, MOG: 51, STP: 38, FPK: 18 },
    defaultFareTiers: [
      { id: 'super-offpeak', label: 'Super Off-Peak Day Return', restrictionCode: 'US', price: 15.60 },
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: 'C4', price: 19.40 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 29.20 },
    ],
    typicalDepartMinutes: {
      KGX: [5, 22, 35, 52],
      MOG: [12, 42],
      STP: [14, 44],
      FPK: [10, 27, 40, 57],
    },
  },
  RDG: {
    destination: 'RDG',
    label: 'Reading',
    corridorGroup: 'Elizabeth line, GWML & GEML',
    lineSummary: 'Elizabeth line, GWR & South Western Railway',
    origins: ['PAD', 'EAL', 'ZFD', 'LST', 'WAT'],
    defaultOrigins: ['PAD', 'EAL', 'ZFD', 'WAT'],
    defaultWalkMins: { PAD: 0, EAL: 0, ZFD: 0, LST: 0, WAT: 0 },
    typicalJourneyMins: { PAD: 28, EAL: 44, ZFD: 60, LST: 65, WAT: 78 },
    defaultFareTiers: [
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: 'B1', price: 24.40 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 33.70 },
    ],
    typicalDepartMinutes: {
      PAD: [2, 15, 32, 45],
      EAL: [10, 25, 40, 55],
      ZFD: [6, 36],
      LST: [1, 31],
      WAT: [20, 50],
    },
  },
  HXX: {
    destination: 'HXX',
    label: 'Heathrow T2 & T3',
    corridorGroup: 'Elizabeth line, GWML & GEML',
    lineSummary: 'Elizabeth line & Heathrow Express',
    origins: ['PAD', 'EAL', 'ZFD', 'LST', 'SRA'],
    defaultOrigins: ['PAD', 'EAL', 'ZFD', 'LST'],
    defaultWalkMins: { PAD: 0, EAL: 0, ZFD: 0, LST: 0, SRA: 0 },
    typicalJourneyMins: { PAD: 24, EAL: 19, ZFD: 37, LST: 42, SRA: 50 },
    defaultFareTiers: [
      { id: 'el-payg-offpeak', label: 'Elizabeth line PAYG (Off-Peak)', restrictionCode: '8A', price: 13.90 },
      { id: 'el-payg-peak', label: 'Elizabeth line PAYG (Peak)', restrictionCode: 'ANY', price: 13.90 },
    ],
    typicalDepartMinutes: {
      PAD: [0, 15, 30, 45],
      EAL: [8, 23, 38, 53],
      ZFD: [4, 19, 34, 49],
      LST: [0, 15, 30, 45],
      SRA: [6, 36],
    },
  },
  SNF: {
    destination: 'SNF',
    label: 'Shenfield',
    corridorGroup: 'Elizabeth line, GWML & GEML',
    lineSummary: 'Elizabeth line & Greater Anglia',
    origins: ['LST', 'SRA', 'ZFD', 'PAD'],
    defaultOrigins: ['LST', 'SRA', 'ZFD', 'PAD'],
    defaultWalkMins: { LST: 0, SRA: 0, ZFD: 0, PAD: 0 },
    typicalJourneyMins: { LST: 24, SRA: 16, ZFD: 47, PAD: 55 },
    defaultFareTiers: [
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: 'B1', price: 15.80 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 23.40 },
    ],
    typicalDepartMinutes: {
      LST: [5, 20, 35, 50],
      SRA: [13, 28, 43, 58],
      ZFD: [1, 16, 31, 46],
      PAD: [9, 24, 39, 54],
    },
  },
  ABW: {
    destination: 'ABW',
    label: 'Abbey Wood',
    corridorGroup: 'Elizabeth line, GWML & GEML',
    lineSummary: 'Elizabeth line & Southeastern',
    origins: ['PAD', 'ZFD', 'LST', 'LBG'],
    defaultOrigins: ['PAD', 'ZFD', 'LST', 'LBG'],
    defaultWalkMins: { PAD: 0, ZFD: 0, LST: 0, LBG: 0 },
    typicalJourneyMins: { PAD: 29, ZFD: 20, LST: 16, LBG: 24 },
    defaultFareTiers: [
      { id: 'z1-4-offpeak', label: 'Zones 1-4 PAYG (Off-Peak)', restrictionCode: '8A', price: 3.40 },
      { id: 'z1-4-peak', label: 'Zones 1-4 PAYG (Peak)', restrictionCode: 'ANY', price: 4.60 },
    ],
    typicalDepartMinutes: {
      PAD: [3, 18, 33, 48],
      ZFD: [11, 26, 41, 56],
      LST: [14, 29, 44, 59],
      LBG: [7, 22, 37, 52],
    },
  },
  BTN: {
    destination: 'BTN',
    label: 'Brighton',
    corridorGroup: 'Brighton & Thameslink',
    lineSummary: 'Southern, Thameslink & Gatwick Express',
    origins: ['VIC', 'LBG', 'BFR', 'STP', 'CLJ'],
    defaultOrigins: ['VIC', 'LBG', 'BFR', 'STP'],
    defaultWalkMins: { VIC: 0, LBG: 0, BFR: 0, STP: 0, CLJ: 0 },
    typicalJourneyMins: { VIC: 58, LBG: 63, BFR: 70, STP: 82, CLJ: 51 },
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
      CLJ: [7, 22, 37, 52],
    },
  },
  SAC: {
    destination: 'SAC',
    label: 'St Albans City',
    corridorGroup: 'Brighton & Thameslink',
    lineSummary: 'Thameslink',
    origins: ['STP', 'ZFD', 'CTK', 'BFR', 'LBG'],
    defaultOrigins: ['STP', 'ZFD', 'BFR'],
    defaultWalkMins: { STP: 0, ZFD: 0, CTK: 0, BFR: 0, LBG: 0 },
    typicalJourneyMins: { STP: 20, ZFD: 25, CTK: 27, BFR: 29, LBG: 34 },
    defaultFareTiers: [
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: '8A', price: 14.30 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 21.00 },
    ],
    typicalDepartMinutes: {
      STP: [3, 12, 23, 32, 43, 52],
      ZFD: [8, 17, 28, 37, 48, 57],
      CTK: [6, 26, 46],
      BFR: [4, 13, 24, 33, 44, 53],
      LBG: [10, 30, 50],
    },
  },
  MKC: {
    destination: 'MKC',
    label: 'Milton Keynes Central',
    corridorGroup: 'WCML & South Western',
    lineSummary: 'London Northwestern & Avanti West Coast',
    origins: ['EUS', 'CLJ', 'WFJ'],
    defaultOrigins: ['EUS', 'CLJ'],
    defaultWalkMins: { EUS: 0, CLJ: 0, WFJ: 0 },
    typicalJourneyMins: { EUS: 35, CLJ: 66, WFJ: 29 },
    defaultFareTiers: [
      { id: 'super-offpeak', label: 'LNR Super Off-Peak Day Return', restrictionCode: 'KM', price: 24.40 },
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: 'B1', price: 32.10 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 54.00 },
    ],
    typicalDepartMinutes: {
      EUS: [4, 24, 34, 54],
      CLJ: [16, 46],
      WFJ: [19, 49],
    },
  },
  WOK: {
    destination: 'WOK',
    label: 'Woking',
    corridorGroup: 'WCML & South Western',
    lineSummary: 'South Western Railway',
    origins: ['WAT', 'CLJ', 'WIM'],
    defaultOrigins: ['WAT', 'CLJ'],
    defaultWalkMins: { WAT: 0, CLJ: 0, WIM: 0 },
    typicalJourneyMins: { WAT: 27, CLJ: 21, WIM: 18 },
    defaultFareTiers: [
      { id: 'offpeak', label: 'Off-Peak Day Return', restrictionCode: '8A', price: 19.30 },
      { id: 'anytime', label: 'Anytime Day Return', restrictionCode: 'ANY', price: 27.90 },
    ],
    typicalDepartMinutes: {
      WAT: [5, 20, 35, 50],
      CLJ: [12, 27, 42, 57],
      WIM: [16, 46],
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

function parseIsoToLondonMinutes(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return null;
  const dt = new Date(isoStr);
  if (!Number.isNaN(dt.getTime())) {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(dt);
      const hPart = parts.find((p) => p.type === 'hour')?.value;
      const mPart = parts.find((p) => p.type === 'minute')?.value;
      if (hPart != null && mPart != null) {
        return (Number(hPart) % 24) * 60 + Number(mPart);
      }
    } catch {
      // Fallback below
    }
  }
  const m = isoStr.match(/T(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Generate representative scheduled boards for a chosen departure time (when planning
 * ahead or when live Darwin LDBWS is offline/unconfigured).
 */
export function buildScheduledBoards(destinationCrs, { origins, departTime = '09:00', horizonMinutes = 90 } = {}) {
  const destUpper = String(destinationCrs || '').trim().toUpperCase();
  const preset = MULTI_TERMINUS_GROUPS[destUpper] || null;
  const destInfo = getRdmStationInfo(destUpper);
  if (!preset && !destInfo) return [];
  const startMin = parseHHMM(departTime) ?? 540;
  const targetOrigins = origins?.length
    ? origins.map((c) => c.toUpperCase())
    : preset?.defaultOrigins || preset?.origins || ['KGX', 'STP'];

  return targetOrigins.map((crs) => {
    const minsList = preset?.typicalDepartMinutes?.[crs] || [10, 40];
    const journeyMins = preset?.typicalJourneyMins?.[crs] || 35;
    const services = [];
    const startHour = Math.floor(startMin / 60);
    const destLabel = preset?.label || destInfo?.name || destUpper;
    const isThameslinkOrigin = crs === 'STP' || crs === 'ZFD' || crs === 'BFR' || crs === 'CTK';
    const isElizabethOrigin = ['PAD', 'EAL', 'LST', 'SRA', 'ABW', 'SNF', 'HXX', 'HAY'].includes(crs) && ['RDG', 'HXX', 'SNF', 'ABW'].includes(destUpper);

    for (let h = startHour; h <= startHour + Math.ceil(horizonMinutes / 60) + 1; h++) {
      for (const mm of minsList) {
        const depMin = h * 60 + mm;
        if (depMin < startMin || depMin > startMin + horizonMinutes) continue;
        const std = formatHHMM(depMin);
        const arr = formatHHMM(depMin + journeyMins);
        services.push({
          serviceId: `sched-${crs}-${destUpper}-${std}`,
          originCrs: crs,
          destinationCrs: destUpper,
          std,
          etd: 'On time',
          effectiveDep: std,
          isCancelled: false,
          platform: null,
          operator: isElizabethOrigin ? 'Elizabeth line' : isThameslinkOrigin ? 'Thameslink' : 'National Rail',
          operatorCode: isElizabethOrigin ? 'XR' : isThameslinkOrigin ? 'TL' : null,
          callingPoints: [{ crs: destUpper, name: destLabel, st: arr, et: 'On time', isCancelled: false }],
          estimatedArrival: arr,
          journeyMinutes: journeyMins,
        });
      }
    }

    return {
      originCrs: crs,
      locationName: getRdmStationInfo(crs)?.name || crs,
      filterToCrs: destUpper,
      generatedAt: new Date().toISOString(),
      services,
    };
  });
}

/**
 * Rank departures across multiple origins (e.g. STP, KGX, MOG -> WGC) by:
 * 1. Quickest Arrival (effective arrival minutes accounting for walk offset & midnight rollover)
 * 2. Cheapest Valid Ticket (evaluating National Rail restriction codes + split-station calls)
 */
export function rankMultiTerminusDepartures({
  origins,
  destination,
  boards = [],
  departTime = null,
  referenceTime = null,
  dayType = 'weekday',
  direction = 'fromLondon',
  fareTiers = null,
  walkMinutesByOrigin = {},
  requiredSplitCrs = null,
} = {}) {
  const destCrs = String(destination || '').toUpperCase();
  const preset = MULTI_TERMINUS_GROUPS[destCrs] || null;
  const tiers = (fareTiers && fareTiers.length ? fareTiers : preset?.defaultFareTiers || [
    { id: 'offpeak', label: 'Off-Peak / Walk-up', restrictionCode: 'B1', price: 18.00 },
    { id: 'anytime', label: 'Anytime', restrictionCode: 'ANY', price: 28.00 },
  ]).slice().sort((a, b) => a.price - b.price);

  const activeBoards =
    boards && boards.length
      ? boards
      : buildScheduledBoards(destCrs, { origins: origins || preset?.defaultOrigins || preset?.origins, departTime: departTime || '09:00' });

  const baseClockMin = departTime ? parseHHMM(departTime) : null;
  const splitTarget = requiredSplitCrs ? String(requiredSplitCrs).toUpperCase() : null;

  // Determine service-day anchor clock in minutes so post-midnight departures (00:11)
  // sort AFTER late-evening departures (23:22) instead of at the top of the board.
  let refClockMin = baseClockMin ?? (referenceTime ? parseHHMM(referenceTime) : null);
  if (refClockMin === null) {
    const rawDepMins = [];
    for (const b of activeBoards) {
      for (const s of b.services || []) {
        const m = parseHHMM(s.effectiveDep || s.std);
        if (m !== null) rawDepMins.push(m);
      }
    }
    const genClockMin = parseIsoToLondonMinutes(activeBoards[0]?.generatedAt);
    const lateEvening = rawDepMins.filter((m) => m >= 1080); // 18:00-23:59
    const earlyMorning = rawDepMins.filter((m) => m < 360); // 00:00-05:59
    if (lateEvening.length > 0 && earlyMorning.length > 0) {
      refClockMin = genClockMin !== null && genClockMin >= 1080 ? genClockMin : Math.min(...lateEvening);
    } else if (genClockMin !== null) {
      refClockMin = genClockMin;
    }
  }

  const candidates = [];
  for (const board of activeBoards) {
    const origCrs = String(board.originCrs || '').toUpperCase();
    const walkMins = Number(walkMinutesByOrigin[origCrs] ?? preset?.defaultWalkMins?.[origCrs] ?? 0);
    const stationMeta = getRdmStationInfo(origCrs);

    for (const svc of board.services || []) {
      const depHHMM = svc.effectiveDep || svc.std;
      let depMin = parseHHMM(depHHMM);
      if (depMin === null) continue;

      if (refClockMin !== null && depMin < refClockMin - 120) {
        depMin += 1440;
      }

      // Must be reachable given departTime + walk offset
      if (baseClockMin !== null && depMin < baseClockMin + walkMins) {
        continue;
      }

      const fallbackDur = preset?.typicalJourneyMins?.[origCrs] || 35;
      const journeyMins = typeof svc.journeyMinutes === 'number' ? svc.journeyMinutes : fallbackDur;
      let arrMin = svc.estimatedArrival ? parseHHMM(svc.estimatedArrival) : depMin + journeyMins;
      if (arrMin !== null) {
        while (arrMin < depMin) arrMin += 1440; // midnight rollover
      } else {
        arrMin = depMin + journeyMins;
      }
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
        departureMinutes: depMin,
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
    (a, b) =>
      a.arrivalMinutes - b.arrivalMinutes ||
      a.departureMinutes - b.departureMinutes ||
      (a.cheapestValidTier?.price ?? Infinity) - (b.cheapestValidTier?.price ?? Infinity)
  );
  const byCheapest = [...runnable]
    .filter((c) => c.cheapestValidTier)
    .sort(
      (a, b) =>
        a.cheapestValidTier.price - b.cheapestValidTier.price ||
        a.arrivalMinutes - b.arrivalMinutes ||
        a.departureMinutes - b.departureMinutes
    );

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
