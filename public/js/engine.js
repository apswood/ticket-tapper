import { resolveTravelMonth } from './travel-date.js';
import {
  STATIONS,
  STATION_BY_NAME,
  FARES_DB,
  OPEN_RETURN_FARES,
  HUB_PAYG_BY_PAIR,
  RAILCARDS,
  SEASON_FARE_BY_STATION,
  ROUTE_META,
  THAMESLINK_CORE_NR,
  TERMINUS_ACCESSIBILITY,
  stationRoutes,
  TFL_PAYG_ZONAL_FARES,
  TFL_DAILY_CAPS_BY_ZONE,
  TFL_WEEKLY_CAPS_BY_ZONE,
  TFL_WEEKLY_CAPS_EXCL_ZONE1,
  TFL_DAY_TRAVELCARDS,
  FARE_PROVENANCE,
  DEFAULT_MAX_WALK_MIN,
  clampWalkMinutes,
  buildSafeExternalUrl,
  floorTo5p,
  round2,
  oysterDiscountSingle,
  isOysterDiscountRailcard,
  pricingWindow,
} from './data.js';
import { resolveStation, mapZoneToCalcZone, getTflStationByName, tflZoneCandidates } from './tfl-lookup.js';

export { floorTo5p, round2, isOysterDiscountRailcard };

export function isYouthRailcard(railcard) {
  return railcard === '16-25 Railcard' || railcard === '26-30 Railcard' || railcard === '16-17 Saver';
}

// Pre-built fare indexes eliminate repeated 1,798-row scans inside evaluateJourney()
const pairKey = (a, b) => (a <= b ? `${a}\0${b}` : `${b}\0${a}`);

function pushBucket(map, key, val) {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push(val);
}

function buildFareIndex(rows) {
  const byRoutePair = new Map();
  const byRouteLH = new Map();
  const byRouteLow = new Map();
  const byRouteTc = new Map();
  const byRoutePaygLH = new Map();
  for (const f of rows) {
    pushBucket(byRoutePair, `${f.route}\0${pairKey(f.origin, f.destination)}`, f);
    if (f.includesTravelcard) {
      pushBucket(byRouteTc, f.route, f);
    } else {
      const lhKey = `${f.route}\0${f.lowOrder}\0${f.highOrder}`;
      pushBucket(byRouteLH, lhKey, f);
      if (f.operator === 'PAYG') {
        pushBucket(byRoutePaygLH, lhKey, f);
      } else {
        let lowMap = byRouteLow.get(f.route);
        if (!lowMap) {
          lowMap = new Map();
          byRouteLow.set(f.route, lowMap);
        }
        pushBucket(lowMap, f.lowOrder, f);
      }
    }
  }
  return { byRoutePair, byRouteLH, byRouteLow, byRouteTc, byRoutePaygLH };
}

const FARES_INDEX = buildFareIndex(FARES_DB);
const OPEN_RETURN_INDEX = buildFareIndex(OPEN_RETURN_FARES);

const WEEKLY_CAP_TO_ZONE = new Map(
  Object.entries(TFL_WEEKLY_CAPS_BY_ZONE).map(([z, cap]) => [cap, Number(z)])
);

const isNrZ23ThroughOrigin = (s) =>
  Boolean(s?.isNr && !s.isTflRail && mapZoneToCalcZone(s.zone) === 'TfL Zone 2/3');

const fmtGbpOrCheck = (v) => (v != null && Number.isFinite(v) ? `£${v.toFixed(2)}` : 'check contactless');

export function formatGBP(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `£${value.toFixed(2)}`;
}

export function parseDays(daysLabel) {
  const n = parseInt(String(daysLabel), 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

export function journeyMultiplier(journeyType) {
  return journeyType === 'Single (One-Way)' ? 0.5 : 1;
}

export function windowMatches(fareWindow, selectedWindow) {
  switch (pricingWindow(selectedWindow)) {
    case 'Weekday Peak':
      return fareWindow === 'Anytime';
    case 'Weekday Off-Peak':
      return fareWindow === 'Off-Peak' || fareWindow === 'Anytime';
    case 'Weekday Super Off-Peak':
      return fareWindow === 'Super Off-Peak' || fareWindow === 'Off-Peak' || fareWindow === 'Anytime';
    case 'Weekend':
      return (
        fareWindow === 'Weekend Super Off-Peak' ||
        fareWindow === 'Super Off-Peak' ||
        fareWindow === 'Off-Peak' ||
        fareWindow === 'Anytime'
      );
    default:
      return false;
  }
}

export function calcEffectiveFare(fare, { railcard, travelWindow: rawWindow, journeyType, month, travelDate }) {
  const travelWindow = pricingWindow(rawWindow);
  const isSingle = journeyType === 'Single (One-Way)';
  const isOpenReturn = journeyType === 'Open Return (1 Month)';
  const isEstimatedOpenReturn = isOpenReturn && !fare.isOpenReturn;
  const usesExplicitSingle = isSingle && fare.singleFare != null;
  const singleLegWarning = isSingle && !usesExplicitSingle && !fare.isSingleLegPriced;
  const base = isSingle
    ? usesExplicitSingle
      ? round2(fare.singleFare)
      : round2(fare.baseAdultFare * 0.5)
    : isEstimatedOpenReturn
      ? round2((fare.singleFare != null ? fare.singleFare : round2(fare.baseAdultFare * 0.5)) * 2)
      : round2(fare.baseAdultFare);
  const rawDisc = floorTo5p(base * 0.666);
  const halfDisc = floorTo5p(base * 0.5);
  const effectiveMonth = month ?? resolveTravelMonth({ travelDate, travelWindow });

  const out = (price, note, clamped, discounted) => ({
    price,
    note,
    clamped,
    discounted,
    singleLegWarning,
    usesExplicitSingle,
    isEstimatedOpenReturn,
  });

  if (railcard === 'None') {
    return out(base, 'Standard Adult fare (no Railcard)', false, false);
  }

  if (railcard === 'Network Railcard') {
    if (!fare.networkRcEligible) {
      return out(base, 'Network Railcard not eligible on this ticket', false, false);
    }
    if (travelWindow === 'Weekday Peak') {
      return out(base, 'Network Railcard not valid before 10:00 Mon–Fri (full adult fare)', false, false);
    }
    if (travelWindow === 'Weekend') {
      return out(rawDisc, 'Network Railcard 33.4% discount (no min fare on weekends/BH)', false, true);
    }
    if (rawDisc < 13) {
      return out(
        13.0,
        `Network Railcard £13.00 weekday min fare applied (raw discount: £${rawDisc.toFixed(2)})`,
        true,
        true
      );
    }
    return out(rawDisc, `Network Railcard 33.4% discount applied (£${rawDisc.toFixed(2)})`, false, true);
  }

  if (railcard === '16-25 Railcard' || railcard === '26-30 Railcard') {
    if (!fare.y1625RcEligible) {
      return out(base, `${railcard} not eligible on this ticket`, false, false);
    }
    if (fare.travelWindow === 'Anytime' && fare.includesTravelcard) {
      if (rawDisc < 23.6) {
        return out(
          23.6,
          `${railcard} £23.60 Anytime Travelcard min fare applied (raw discount: £${rawDisc.toFixed(2)})`,
          true,
          true
        );
      }
      return out(rawDisc, `${railcard} 33.4% discount applied (£${rawDisc.toFixed(2)})`, false, true);
    }
    if (travelWindow === 'Weekday Peak') {
      if (fare.operator === 'PAYG') {
        return out(base, 'No peak PAYG Railcard discount (paper/e-ticket only)', false, false);
      }
      const isJulAugExempt = railcard === '16-25 Railcard' && (effectiveMonth === 7 || effectiveMonth === 8);
      if (rawDisc < 12 && !isJulAugExempt) {
        return out(
          12.0,
          `${railcard} £12.00 weekday peak min fare applied (raw discount: £${rawDisc.toFixed(2)})`,
          true,
          true
        );
      }
      if (rawDisc < 12 && isJulAugExempt) {
        return out(
          rawDisc,
          `16-25 Railcard 33.4% discount applied (£${rawDisc.toFixed(2)}; July/August £12 min fare exemption)`,
          false,
          true
        );
      }
      return out(rawDisc, `${railcard} 33.4% discount applied (£${rawDisc.toFixed(2)})`, false, true);
    }
    return out(rawDisc, `${railcard} 33.4% discount applied (£${rawDisc.toFixed(2)})`, false, true);
  }

  if (railcard === 'Two Together Railcard') {
    if (fare.operator === 'PAYG') {
      return out(base, 'Two Together Railcard not eligible on PAYG', false, false);
    }
    if (travelWindow === 'Weekday Peak') {
      return out(base, 'Two Together Railcard not valid before 09:30 Mon–Fri (full adult fare)', false, false);
    }
    return out(rawDisc, `Two Together Railcard 33.4% discount applied (£${rawDisc.toFixed(2)}, no min fare)`, false, true);
  }

  if (railcard === 'Senior Railcard') {
    if (!fare.y1625RcEligible) {
      return out(base, 'Senior Railcard not eligible on this ticket', false, false);
    }
    if (travelWindow === 'Weekday Peak' && fare.operator === 'PAYG') {
      return out(base, 'No peak PAYG Railcard discount (paper/e-ticket only)', false, false);
    }
    return out(rawDisc, `Senior Railcard 33.4% discount applied (£${rawDisc.toFixed(2)}, no min fare)`, false, true);
  }

  if (railcard === 'Disabled Persons Railcard') {
    if (!fare.y1625RcEligible) {
      return out(base, 'Disabled Persons Railcard not eligible on this ticket', false, false);
    }
    if (travelWindow === 'Weekday Peak' && fare.operator === 'PAYG') {
      return out(base, 'No peak PAYG Railcard discount (paper/e-ticket only)', false, false);
    }
    return out(
      rawDisc,
      `Disabled Persons Railcard 33.4% discount applied (£${rawDisc.toFixed(2)}, valid all times, no min fare)`,
      false,
      true
    );
  }

  if (railcard === '16-17 Saver') {
    if (!fare.y1625RcEligible) {
      return out(base, '16–17 Saver not eligible on this ticket', false, false);
    }
    if (travelWindow === 'Weekday Peak' && fare.operator === 'PAYG') {
      return out(base, 'No peak PAYG Railcard discount (paper/e-ticket only)', false, false);
    }
    return out(halfDisc, `16–17 Saver 50% discount applied (£${halfDisc.toFixed(2)}, no min fare)`, false, true);
  }

  return out(base, 'Standard Adult fare', false, false);
}

/**
 * Additional London Tube/Bus PAYG cost added onto point-to-point rail tickets (Options 1 & 2).
 * - `None (Terminus only)` or Zone-origin (`lowOrder === 0`): £0.00.
 * - `Light (1-2 Tube/Bus trips)`: 2 Tube/Bus trips (£6.20 peak / £6.00 off-peak / £4.00 linked Oyster off-peak).
 * - `Zone 1-2 only` vs `Heavy (3+ trips / Daily Cap)`: both return the TfL Zones 1–2 daily cap (£8.90 adult,
 *   £5.90 linked Oyster off-peak) for point-to-point rail add-ons in Options 1 & 2, because inner-London rail
 *   tickets exclude Tube/Bus travel beyond the terminus. The distinction is in Option 4 (`Contactless / Oyster`),
 *   where `Zone 1-2 only` caps Option 4 at `min(outerDailyCap, railPAYG + Z1–2 cap)` (staying below the outer
 *   cap on short outer flows such as Watford Junction), whereas `Heavy` assumes 3+ multi-zone trips that hit
 *   the outer station's full all-in `dailyCap` and compete directly with Option 3 (Zones 1–6 Day Travelcard).
 */
export function calcLondonAddon({ londonZones, lowOrder, railcard, travelWindow: rawWindow }) {
  const travelWindow = pricingWindow(rawWindow);
  if (londonZones === 'None (Terminus only)' || lowOrder === 0) return 0;
  const isOysterOffPeak = isOysterDiscountRailcard(railcard) && travelWindow !== 'Weekday Peak';
  if (londonZones === 'Light (1-2 Tube/Bus trips)') {
    if (isOysterOffPeak) return 4.0;
    return travelWindow === 'Weekday Peak' ? 6.2 : 6.0;
  }
  // Both 'Zone 1-2 only' and 'Heavy (3+ trips / Daily Cap)' use the TfL Zones 1–2 daily cap add-on
  const z12 = TFL_DAILY_CAPS_BY_ZONE[2];
  if (isOysterOffPeak) return z12?.railcardOffPeak ?? 5.9;
  return travelWindow === 'Weekday Peak'
    ? (z12?.peak ?? 8.9)
    : (z12?.offPeak ?? 8.9);
}

/**
 * Fare zones a CROSS (London) pick can be charged as. A TfL station picked onto a calculator zone (input
 * fromTflName/toTflName, e.g. Earl's Court -> 'TfL Zone 1') uses its real TfL zone ("1/2"); NR picks use their
 * own zone; bare 'TfL Zone N' / 'TfL Zone 2/3' picks use the zone(s) in the name. Zones 7+ are outside the model.
 */
export function crossZoneCandidates(stn, tflName = null) {
  if (!stn || stn.route !== 'CROSS') return [];
  const inModel = (zs) => zs.filter((z) => z >= 1 && z <= 6);
  const tfl = tflName && !stn.isNr ? getTflStationByName(tflName) : null;
  if (tfl && mapZoneToCalcZone(tfl.zone) === stn.name) {
    const zs = inModel(tflZoneCandidates(tfl.zone));
    if (zs.length) return zs;
  }
  if (stn.isNr && stn.zone) {
    const zs = inModel(tflZoneCandidates(stn.zone));
    if (zs.length) return zs;
  }
  const m = /^TfL Zone (\d)(?:\/(\d))?$/.exec(stn.name || '');
  return m ? inModel(m[2] ? [Number(m[1]), Number(m[2])] : [Number(m[1])]) : [];
}

/** TfL PAYG single (peak/off-peak) for a zone range; journeys outside Zone 1 assume a route that avoids Zone 1. */
export function tflZonalFare(lo, hi) {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  return a === 1 ? TFL_PAYG_ZONAL_FARES.via1[b] || null : TFL_PAYG_ZONAL_FARES.notVia1[b - a + 1] || null;
}

/**
 * TfL charges a boundary (dual-zone) station as whichever of its zones gives the cheapest fare for the journey,
 * so e.g. East Putney (2/3) -> Earl's Court (1/2) is a Zone 2 -> Zone 2 journey. Returns the cheapest zone pair
 * for the travel window (ties go to the narrower range, i.e. the lower cap), or null if either end is unknown.
 */
export function cheapestTflZonePair(fromZones, toZones, rawWindow) {
  const travelWindow = pricingWindow(rawWindow);
  const key = travelWindow === 'Weekday Peak' ? 'peak' : 'offPeak';
  let best = null;
  for (const f of fromZones) {
    for (const t of toZones) {
      const fare = tflZonalFare(f, t);
      if (!fare) continue;
      const lo = Math.min(f, t);
      const hi = Math.max(f, t);
      const better =
        !best ||
        fare[key] < best.fare[key] ||
        (fare[key] === best.fare[key] && (hi < best.hi || (hi === best.hi && lo > best.lo)));
      if (better) best = { fromZone: f, toZone: t, lo, hi, viaZone1: lo === 1, fare };
    }
  }
  return best;
}

/**
 * For an all-London (CROSS <-> CROSS) TfL journey, builds the zone template used for PAYG fares and caps from the
 * cheapest zone pair. NR-only mixed-mode picks keep their through-fare tariffs (returns null).
 */
export function zonalTubeStation(fromStn, toStn, input) {
  const mixedNr = (s) => s.isNr && !s.isTflRail;
  if (mixedNr(fromStn) || mixedNr(toStn)) return null;
  const pair = cheapestTflZonePair(
    crossZoneCandidates(fromStn, input.fromTflName),
    crossZoneCandidates(toStn, input.toTflName),
    input.travelWindow
  );
  if (!pair) return null;
  const template = STATION_BY_NAME.get(`TfL Zone ${pair.hi}`);
  if (!template) return null;
  const range = pair.lo === pair.hi ? `Zone ${pair.lo}` : `Zones ${pair.lo}–${pair.hi}`;
  const tubeYouthOffPeakSingle = pair.viaZone1
    ? STATION_BY_NAME.get(`TfL Zone ${pair.hi}`).tubeYouthOffPeakSingle
    : oysterDiscountSingle(pair.fare.offPeak);
  const weeklyBase = TFL_WEEKLY_CAPS_BY_ZONE[pair.hi] ?? template.paygWeeklyCap;
  const paygWeeklyCap = pair.viaZone1
    ? weeklyBase
    : Math.min(weeklyBase, TFL_WEEKLY_CAPS_EXCL_ZONE1[pair.hi] ?? weeklyBase);
  return {
    ...template,
    tubePeakSingle: pair.fare.peak,
    tubeOffPeakSingle: pair.fare.offPeak,
    tubeYouthOffPeakSingle,
    paygWeeklyCap,
    provenance: FARE_PROVENANCE.ZONE_ESTIMATE,
    zonePair: { ...pair, label: pair.viaZone1 ? range : `${range} (not via Zone 1)` },
  };
}

export function calcZonePayg(crossStation, { railcard, travelWindow: rawWindow, journeyType }) {
  const travelWindow = pricingWindow(rawWindow);
  const peak = crossStation?.tubePeakSingle === undefined ? 3.6 : crossStation.tubePeakSingle;
  const offPeak = crossStation?.tubeOffPeakSingle === undefined ? 3.1 : crossStation.tubeOffPeakSingle;
  const youthOffPeak = crossStation?.tubeYouthOffPeakSingle === undefined ? 2.05 : crossStation.tubeYouthOffPeakSingle;
  const isOysterOffPeak = isOysterDiscountRailcard(railcard) && travelWindow !== 'Weekday Peak';
  const single = isOysterOffPeak ? youthOffPeak : travelWindow === 'Weekday Peak' ? peak : offPeak;
  if (single == null || !Number.isFinite(single)) return null;
  return round2(single * (journeyType === 'Single (One-Way)' ? 1 : 2));
}

function railcardBrParam(railcard) {
  const rc = RAILCARDS.find((r) => r.id === railcard);
  return rc && rc.brCode ? `&rlc=${encodeURIComponent(rc.brCode)}` : '';
}

function checkWalkingEasterEgg(fromName, toName) {
  if (fromName === 'London St Pancras' && toName === "London King's Cross") {
    return {
      verdict:
        'Walking wins — £0.00. Saves 100% of your dignity: approx. 47 footsteps across Pancras Road, roughly 3.2 London double-decker buses end-to-end.',
      note: "Bold move checking rail fares between two stations that literally share a traffic light. Exit St Pancras, look right, cross Pancras Road into King's Cross, and resist booking a First Class Advance. Railcards are not accepted on pavements; break of journey is permitted at the Pret in the middle.",
    };
  }
  if (fromName === "London King's Cross" && toName === 'London St Pancras') {
    return {
      verdict:
        'Walking wins — £0.00. The grand return expedition: 47 footsteps back across Pancras Road, approx. 3.2 double-decker buses and 0 flights of stairs.',
      note: "Same traffic light, opposite kerb. Exit King's Cross, look left, cross Pancras Road into St Pancras, and treat yourself at the champagne bar with the £0.00 saved. NRCoT 16.2 confirms you may break your pavement journey at the crossing island.",
    };
  }
  const eustonToKgxStp =
    (fromName === 'London Euston' && (toName === "London King's Cross" || toName === 'London St Pancras')) ||
    (toName === 'London Euston' && (fromName === "London King's Cross" || fromName === 'London St Pancras'));
  if (eustonToKgxStp) {
    return {
      verdict:
        'Walking wins — £0.00. 10-minute stroll along Euston Road (approx. 73 double-decker buses), faster than queuing for 1 stop on the Victoria Line.',
      note: 'Why pay £3.00–£3.10 for one Tube stop? Take the 10-minute Euston Road stroll instead — plenty of time to check if the Friends House café is open for a coffee, or exercise your NRCoT 16.1 right to a break of journey at the Doric Arch.',
    };
  }
  return null;
}

const ROUTED_LINES = new Set(['MML', 'BML']);

/**
 * Resolves the shared route of two stations. Handles multi-route London termini (alsoRoutes),
 * Thameslink core NR picks (Farringdon / City Thameslink / Blackfriars act as an Order-1 terminus on MML/BML),
 * the cross-London through routes (ROUTE_META.through: TL, XR), and Victoria / London Bridge falling back to a Zone 1 trip
 * when paired with a WCML/ECML station.
 */
function throughRouteFor(a, b) {
  if (!a || !b || a.order < 1 || b.order < 1 || (a.order === 1 && b.order === 1)) return null;
  const on = (stn, meta, i) => {
    if (!stationRoutes(stn).includes(meta.through[i])) return false;
    if (stn.order > (meta.throughMaxOrder?.[i] ?? Infinity)) return false;
    // Allow order-1 core termini only on their through-line core (e.g. EAL -> LST on XR, not VIC -> LUT on TL)
    if (stn.order === 1 && !meta.core?.includes(stn.name)) return false;
    return true;
  };
  const hit = Object.values(ROUTE_META).find(
    (m) => m.through && ((on(a, m, 0) && on(b, m, 1)) || (on(b, m, 0) && on(a, m, 1)))
  );
  return hit?.id || null;
}

function canPriceThroughCorePair(route, a, b) {
  const key = `${route}\0${pairKey(a.name, b.name)}`;
  if (FARES_INDEX.byRoutePair.has(key)) return true;
  // Core terminus paired with a TfL Zones 1–6 station on XR (e.g. Ealing Broadway -> Liverpool Street)
  if (route === 'XR' && (a.order === 1 || b.order === 1)) {
    const outer = a.order === 1 ? b : a;
    return Boolean(outer.oysterValid && WEEKLY_CAP_TO_ZONE.has(outer.paygWeeklyCap));
  }
  return false;
}

export function resolveJourneyStations(fromRaw, toRaw) {
  let fromStn = fromRaw;
  let toStn = toRaw;

  const asCoreTerminus = (nrStn, other) => {
    if (!nrStn?.isNr || !THAMESLINK_CORE_NR.has(nrStn.name)) return null;
    if (!other || other.order < 2) return null;
    const line = stationRoutes(other).find((r) => ROUTED_LINES.has(r));
    if (!line) return null;
    return { ...nrStn, route: line, order: 1, thameslinkCore: true, coreAlias: true };
  };
  fromStn = asCoreTerminus(fromRaw, toRaw) || fromStn;
  toStn = asCoreTerminus(toRaw, fromRaw) || toStn;

  const fromRoutes = stationRoutes(fromStn);
  const toRoutes = stationRoutes(toStn);
  let route = 'MISMATCH';
  const common = fromRoutes.find((r) => toRoutes.includes(r));
  const through = !common ? throughRouteFor(fromStn, toStn) : null;
  if (common) route = common;
  else if (fromStn.route === 'CROSS') route = toStn.route;
  else if (toStn.route === 'CROSS') route = fromStn.route;
  else if (through && canPriceThroughCorePair(through, fromStn, toStn)) route = through;
  else {
    // London Victoria / London Bridge / London Waterloo / Paddington / Liverpool St / Charing Cross paired with another line
    const fb = (stn) => (stn.crossFallback ? STATION_BY_NAME.get(stn.crossFallback) : null);
    if (fb(fromStn) && fromStn.order === 1) {
      fromStn = fb(fromStn);
      route = toStn.route;
    } else if (fb(toStn) && toStn.order === 1) {
      toStn = fb(toStn);
      route = fromStn.route;
    } else if (through) {
      route = through;
    }
  }
  return { fromStn, toStn, route };
}

/**
 * Resolves season fare data for an outer station, switching to Thameslink-only BML seasons
 * when the London end is a Thameslink core station.
 */
export function resolveSeasonData(outerStation, londonEnd) {
  if (!outerStation?.name) return null;
  const seasonBase = SEASON_FARE_BY_STATION.get(outerStation.name);
  if (!seasonBase) return null;
  if (seasonBase.thameslinkOnly && londonEnd?.thameslinkCore) {
    return {
      ...seasonBase,
      ...seasonBase.thameslinkOnly,
      operator: 'Thameslink Only',
      notes: 'Point-to-point to London Thameslink stations; Thameslink trains only',
    };
  }
  return seasonBase;
}

function isMkcKmShortStart(fare) {
  return Boolean(
    fare &&
      fare.route === 'WCML' &&
      (fare.validityCode === 'km' || fare.validityCode === 'mk') &&
      (fare.origin === 'Milton Keynes Central' || fare.destination === 'Milton Keynes Central')
  );
}

function describeShortStartTicket(fare, fallbackRoute = '') {
  if (!fare) return fallbackRoute;
  if (isMkcKmShortStart(fare)) {
    return 'MKC–EUS LNR Super Off-Peak (OPR / KM / MK)';
  }
  const code = fare.validityCode ? ` (validity code ${fare.validityCode.toUpperCase()})` : '';
  return `${fare.origin}–${fare.destination} ${fare.ticketType}${code}`;
}

export function evaluateJourney(requestedInput, opts = {}) {
  // Mixed-time days are priced with peak tickets; the result keeps the window the person chose
  const input = { ...requestedInput, travelWindow: pricingWindow(requestedInput.travelWindow) };
  const fromRaw = resolveStation(input.from);
  const toRaw = resolveStation(input.to);
  if (!fromRaw || !toRaw) {
    throw new Error(`Invalid station selection: ${input.from} -> ${input.to}`);
  }
  const { fromStn, toStn, route } = resolveJourneyStations(fromRaw, toRaw);
  const routeMeta = ROUTE_META[route] || null;
  const isThrough = Boolean(routeMeta?.through);

  const days = parseDays(input.daysLabel);
  const lowOrder = Math.min(fromStn.order, toStn.order);
  const highOrder = Math.max(fromStn.order, toStn.order);
  const outerStation = fromStn.order >= toStn.order ? fromStn : toStn;
  const bothFastToc = fromStn.fastTocStops && toStn.fastTocStops;
  // Two different TfL stations picked onto the same calculator zone (e.g. Earl's Court and Victoria both on
  // 'TfL Zone 1') are a real journey, not the same station.
  const pickKey = (stn, tflName) =>
    stn.route === 'CROSS' && !stn.isNr && typeof tflName === 'string' && tflName.trim()
      ? `${stn.name}|${tflName.trim().toLowerCase()}`
      : stn.id || stn.name;
  const sameStation = pickKey(fromStn, input.fromTflName) === pickKey(toStn, input.toTflName);
  const bothCross = fromStn.route === 'CROSS' && toStn.route === 'CROSS';
  const crossStation = fromStn.route === 'CROSS' ? fromStn : toStn.route === 'CROSS' ? toStn : null;

  // London end validity: routes flagged terminalPriced in ROUTE_META (MML, BML, SEML) price fares per London station
  // (Victoria vs the Thameslink core; Charing Cross vs London Bridge vs St Pancras HS1), and 'London Thameslink' fares are
  // valid to every Thameslink core station. WCML/ECML keep their shared-terminal rules.
  const queryLondon = fromStn.order === 1 ? fromStn : toStn.order === 1 ? toStn : null;
  const fareLondonName = (f) => {
    const o = STATION_BY_NAME.get(f.origin);
    return o && o.order === 1 ? f.origin : f.destination;
  };
  const londonEndOk = (f) => {
    if (!queryLondon || !ROUTE_META[route]?.terminalPriced) return true;
    const fareLondon = STATION_BY_NAME.get(fareLondonName(f));
    if (!fareLondon || fareLondon.order !== 1) return true;
    if (fareLondon.name === queryLondon.name) return true;
    return Boolean(fareLondon.thameslinkCore && queryLondon.thameslinkCore);
  };
  // Through fares are matched on the exact station pair (orders belong to different lines)
  const pairMatch = (f) =>
    (f.origin === fromStn.name && f.destination === toStn.name) ||
    (f.origin === toStn.name && f.destination === fromStn.name);

  const londonAddon = calcLondonAddon({
    londonZones: input.londonZones,
    lowOrder,
    railcard: input.railcard,
    travelWindow: input.travelWindow,
  });
  const addonTag =
    londonAddon > 0
      ? input.londonZones === 'Zone 1-2 only'
        ? ` + TfL Z1–2 cap (£${londonAddon.toFixed(2)})`
        : ` + PAYG London (£${londonAddon.toFixed(2)})`
      : '';

  // For intra-London CROSS↔CROSS, pick the outer-most zone for TfL tariff & cap
  // TfL picks on both ends are priced on the cheapest zone pair (dual-zone stations count as either zone);
  // NR mixed-mode picks fall back to the outer-most zone's through-fare tariff.
  const effectiveCrossStation = bothCross
    ? zonalTubeStation(fromStn, toStn, input) ||
      (fromStn.tubePeakSingle >= toStn.tubePeakSingle ? fromStn : toStn)
    : crossStation;

  const zonePayg = calcZonePayg(effectiveCrossStation, {
    railcard: input.railcard,
    travelWindow: input.travelWindow,
    journeyType: input.journeyType,
  });

  const isZone = lowOrder === 0;
  const isPureTube = bothCross || (isZone && highOrder === 1);
  // TfL Zone 2 and TfL Zone 2/3 share the exact Zones 1-2 cross-London fare rows in Fares_DB;
  // Zones 1-2 Tube/DLR (stored with origin 'TfL Zone 2') covers Zone 1, Zone 2 and Zone 2/3 boundary stations.
  // Pure NR Zone 2/3 stations also match verified TfL Zone 2/3 +VIA LONDON paper rows symmetrically.
  const crossMatchesFareOrigin = (fare) => {
    if (!crossStation) return true;
    if (crossStation.isNr) {
      return isNrZ23ThroughOrigin(crossStation) && fare.origin === 'TfL Zone 2/3';
    }
    return (
      fare.origin === crossStation.name ||
      (crossStation.name === 'TfL Zone 2' && fare.origin === 'TfL Zone 2/3') ||
      (fare.origin === 'TfL Zone 2' &&
        (crossStation.name === 'TfL Zone 1' || crossStation.name === 'TfL Zone 2/3'))
    );
  };

  const effectiveMonth = opts.month ?? input.month ?? resolveTravelMonth(input);
  const isOpenReturn = input.journeyType === 'Open Return (1 Month)';

  const priceFareRow = (f) => {
    const eff = calcEffectiveFare(f, { ...input, month: effectiveMonth });
    return {
      ...f,
      effectivePrice: eff.price,
      effectiveNote: eff.note,
      clamped: eff.clamped,
      discounted: eff.discounted,
      singleLegWarning: eff.singleLegWarning,
      usesExplicitSingle: eff.usesExplicitSingle,
      isEstimatedOpenReturn: eff.isEstimatedOpenReturn,
    };
  };

  const pickBestFare = (rows, predicate) => {
    let best = null;
    for (const f of rows) {
      if (!predicate(f)) continue;
      const priced = priceFareRow(f);
      if (!best || priced.effectivePrice < best.effectivePrice) best = priced;
    }
    return best;
  };
  const routePairKey = `${route}\0${pairKey(fromStn.name, toStn.name)}`;
  const routeLHKey = `${route}\0${lowOrder}\0${highOrder}`;
  const getLowOrderRows = (idx, lo) => idx.byRouteLow.get(route)?.get(lo) || [];
  const getShortRows = (idx, maxLo) => {
    const lowMap = idx.byRouteLow.get(route);
    if (!lowMap) return [];
    const out = [];
    for (let lo = 1; lo <= maxLo; lo++) {
      const b = lowMap.get(lo);
      if (b) out.push(...b);
    }
    return out;
  };

  const formatNote = (fare) =>
    input.railcard === 'None' ? fare.notes : `${fare.effectiveNote} • ${fare.notes}`;

  const formatRailTicket = (fare) =>
    isOpenReturn && fare.isEstimatedOpenReturn
      ? `Est. Period Return (${fare.ticketType})`
      : fare.ticketType;

  const formatRailNote = (fare) =>
    isOpenReturn && fare.isEstimatedOpenReturn
      ? `Estimated Open Return (2x single; return valid within 1 month — verify on BR Fares) • ${formatNote(fare)}`
      : formatNote(fare);

  // ---------- Option 1: Direct Rail ----------
  const isUnverifiedNrDirect = Boolean(
    crossStation?.isNr && !isNrZ23ThroughOrigin(crossStation) && !isPureTube && route !== 'MISMATCH' && !sameStation
  );
  let opt1 = {
    id: 'direct',
    label: '1. Direct Rail',
    shortLabel: 'Direct Rail',
    ticket:
      route === 'MISMATCH'
        ? 'Select same route'
        : isPureTube
          ? 'TfL Tube / PAYG only (use Option 4)'
          : isUnverifiedNrDirect
            ? 'Verify direct NR fare on BR Fares'
            : 'No direct fare in DB',
    route: '',
    operator: '',
    daily: null,
    weekly: null,
    notes: isUnverifiedNrDirect
      ? 'Cross-London +VIA LONDON NR paper fares vary by origin; use the BR Fares link to verify.'
      : '',
    fare: null,
    provenance: isUnverifiedNrDirect ? FARE_PROVENANCE.CHECK_CONTACTLESS : null,
  };

  const ticketFormat = input.ticketFormat || (input.digitalOnly ? 'digital' : 'all');
  const digitalOnly = ticketFormat === 'digital';
  const avoidShortStart = Boolean(input.avoidShortStart);
  const stepFree = Boolean(input.stepFree);

  if (route !== 'MISMATCH' && !sameStation && !isPureTube) {
    const matchDirect = (f) =>
      f.route === route &&
      (isThrough
        ? pairMatch(f)
        : f.lowOrder === lowOrder && f.highOrder === highOrder && londonEndOk(f)) &&
      (lowOrder > 0 || crossMatchesFareOrigin(f)) &&
      !f.includesTravelcard &&
      (f.operator !== 'PAYG' || (!isOpenReturn && lowOrder > 0 && ticketFormat !== 'paper' && ticketFormat !== 'eticket')) &&
      windowMatches(f.travelWindow, input.travelWindow) &&
      (f.operator !== 'Fast TOC Only' || bothFastToc);

    const open1Rows = isOpenReturn
      ? (isThrough ? OPEN_RETURN_INDEX.byRoutePair.get(routePairKey) : OPEN_RETURN_INDEX.byRouteLH.get(routeLHKey)) || []
      : [];
    const base1Rows =
      (isThrough ? FARES_INDEX.byRoutePair.get(routePairKey) : FARES_INDEX.byRouteLH.get(routeLHKey)) || [];
    const best = (isOpenReturn && pickBestFare(open1Rows, matchDirect)) || pickBestFare(base1Rows, matchDirect);

    if (best) {
      const daily = round2(best.effectivePrice + londonAddon);
      opt1 = {
        ...opt1,
        ticket: formatRailTicket(best) + addonTag,
        route: `${crossStation ? crossStation.name : best.origin} - ${best.destination}`,
        operator: best.operator,
        daily,
        weekly: round2(daily * days),
        notes: formatRailNote(best),
        fare: best,
        provenance: londonAddon > 0 || best.isEstimatedOpenReturn ? FARE_PROVENANCE.ZONE_ESTIMATE : FARE_PROVENANCE.VERIFIED,
      };
    }
  }

  // ---------- Option 2: Split: PAYG + Rail Ticket (London Zones) OR Start / Finish Short ----------
  let opt2 = {
    id: 'split',
    label: isZone ? '2. Split: PAYG + Rail Ticket' : '2. Start / Finish Short',
    shortLabel: isZone ? 'Split PAYG + Rail' : 'Start / Finish Short',
    ticket:
      route === 'MISMATCH'
        ? '—'
        : isPureTube
          ? 'Not applicable (London Underground journey)'
          : isZone
            ? 'No split fare in DB'
            : 'No eligible short-start',
    route: '',
    operator: '',
    daily: null,
    weekly: null,
    notes: '',
    fare: null,
    provenance: null,
  };

  let railOnlyClampedFare = null;
  if (route !== 'MISMATCH' && !sameStation && !isPureTube && !isThrough) {
    if (isZone) {
      const matchSplitRail = (f) =>
        f.route === route &&
        f.lowOrder === 1 &&
        (avoidShortStart ? f.highOrder === highOrder : f.highOrder >= highOrder) &&
        f.bojOutward &&
        f.bojReturn &&
        f.operator !== 'PAYG' &&
        !f.includesTravelcard &&
        windowMatches(f.travelWindow, input.travelWindow) &&
        (f.operator !== 'Fast TOC Only' || bothFastToc);

      const bestSplit =
        (isOpenReturn && pickBestFare(getLowOrderRows(OPEN_RETURN_INDEX, 1), matchSplitRail)) ||
        pickBestFare(getLowOrderRows(FARES_INDEX, 1), matchSplitRail);

      const bestShort =
        avoidShortStart || ticketFormat === 'digital' || ticketFormat === 'eticket'
          ? null
          : pickBestFare(
              getLowOrderRows(FARES_INDEX, 0),
              (f) =>
                f.route === route &&
                f.lowOrder === 0 &&
                f.highOrder > highOrder &&
                crossMatchesFareOrigin(f) &&
                f.bojOutward &&
                f.bojReturn &&
                f.operator !== 'PAYG' &&
                !f.includesTravelcard &&
                windowMatches(f.travelWindow, input.travelWindow) &&
                (f.operator !== 'Fast TOC Only' || bothFastToc)
            );

      if (bestSplit?.clamped) railOnlyClampedFare = bestSplit;
      const splitDaily = bestSplit && zonePayg != null ? round2(zonePayg + bestSplit.effectivePrice) : null;
      const shortDaily = bestShort ? round2(bestShort.effectivePrice) : null;

      if (bestShort && (splitDaily == null || shortDaily < splitDaily)) {
        opt2 = {
          ...opt2,
          label: '2. Start / Finish Short',
          shortLabel: 'Start / Finish Short',
          ticket: formatRailTicket(bestShort),
          route: `${crossStation.name} - ${bestShort.destination}`,
          operator: bestShort.operator,
          daily: shortDaily,
          weekly: round2(shortDaily * days),
          notes: `Start/finish short via ${bestShort.destination} • ${formatRailNote(bestShort)}`,
          fare: bestShort,
          provenance: bestShort.isEstimatedOpenReturn ? FARE_PROVENANCE.ZONE_ESTIMATE : FARE_PROVENANCE.VERIFIED,
        };
      } else if (bestSplit && zonePayg != null) {
        const isMixedNr = Boolean(crossStation.isNr && !crossStation.isTflRail);
        opt2 = {
          ...opt2,
          ticket: `${crossStation.name} PAYG (£${zonePayg.toFixed(2)}) + ${formatRailTicket(bestSplit)}`,
          route: `${crossStation.crs}–${
            route === 'BML' || route === 'MML'
              ? STATION_BY_NAME.get(fareLondonName(bestSplit))?.crs || routeMeta.terminusCrs
              : routeMeta?.terminusCrs || 'EUS'
          } + ${bestSplit.origin} - ${bestSplit.destination}`,
          operator: `${isMixedNr ? 'NR+Tube PAYG' : 'TfL PAYG'} + ${bestSplit.operator}`,
          daily: splitDaily,
          weekly: round2(splitDaily * days),
          notes: `Split via ${crossStation.name} ${isMixedNr ? 'NR+Tube mixed-mode' : 'Tube'} + ${formatRailNote(bestSplit)}`,
          fare: bestSplit,
          provenance: effectiveCrossStation?.provenance || FARE_PROVENANCE.ZONE_ESTIMATE,
        };
      } else if (bestSplit && zonePayg == null) {
        opt2 = {
          ...opt2,
          ticket: `Check contactless for ${crossStation.name} leg + ${formatRailTicket(bestSplit)}`,
          route: `${crossStation.name} + ${bestSplit.origin} - ${bestSplit.destination}`,
          operator: `NR+Tube PAYG + ${bestSplit.operator}`,
          notes: `Exact off-peak NR+Tube fare for ${crossStation.name} is not stored locally — check contactless before comparing against ${bestSplit.ticketType} (£${bestSplit.effectivePrice.toFixed(2)}).`,
          fare: bestSplit,
          provenance: FARE_PROVENANCE.CHECK_CONTACTLESS,
        };
      }
    } else if (avoidShortStart) {
      opt2 = { ...opt2, ticket: 'Disabled (direct tickets only)' };
    } else {
      const matchShort = (f) =>
        f.route === route &&
        f.lowOrder >= 1 &&
        f.lowOrder <= lowOrder &&
        f.highOrder >= highOrder &&
        (f.lowOrder < lowOrder || f.highOrder > highOrder) &&
        londonEndOk(f) &&
        f.bojOutward &&
        f.bojReturn &&
        f.operator !== 'PAYG' &&
        !f.includesTravelcard &&
        windowMatches(f.travelWindow, input.travelWindow) &&
        (f.operator !== 'Fast TOC Only' || bothFastToc);

      const best =
        (isOpenReturn && pickBestFare(getShortRows(OPEN_RETURN_INDEX, lowOrder), matchShort)) ||
        pickBestFare(getShortRows(FARES_INDEX, lowOrder), matchShort);

      if (best) {
        const daily = round2(best.effectivePrice + londonAddon);
        opt2 = {
          ...opt2,
          ticket: formatRailTicket(best) + addonTag,
          route: `${best.origin} - ${best.destination}`,
          operator: best.operator,
          daily,
          weekly: round2(daily * days),
          notes: formatRailNote(best),
          fare: best,
          provenance: londonAddon > 0 || best.isEstimatedOpenReturn ? FARE_PROVENANCE.ZONE_ESTIMATE : FARE_PROVENANCE.VERIFIED,
        };
      }
    }
  }

  // ---------- Option 3: Day Travelcard (Z1–6) ----------
  const travelcardInapplicable =
    isPureTube ||
    isThrough ||
    (input.londonZones === 'None (Terminus only)' && lowOrder > 0) ||
    input.journeyType === 'Single (One-Way)' ||
    isOpenReturn;

  let opt3 = {
    id: 'travelcard',
    label: '3. Day Travelcard (Z1–6)',
    shortLabel: 'Day Travelcard',
    ticket: travelcardInapplicable
      ? isOpenReturn
        ? 'Not applicable (same-day only)'
        : isPureTube
          ? 'Use Contactless / Oyster PAYG cap'
          : isThrough
            ? 'Not applicable (cross-London through journey)'
            : 'Not applicable (Return/Z1–6 only)'
      : route === 'MISMATCH'
        ? '—'
        : 'No Travelcard in DB',
    route: '',
    operator: '',
    daily: null,
    weekly: null,
    notes: isOpenReturn
      ? 'Day Travelcard is same-day only; cannot be used for Open Returns.'
      : !travelcardInapplicable && isZone
        ? `Covers ${crossStation.name} + all Zones 1-6 + Rail.`
        : '',
    fare: null,
    provenance: null,
  };

  if (!travelcardInapplicable && route !== 'MISMATCH' && !sameStation) {
    const best = pickBestFare(
      FARES_INDEX.byRouteTc.get(route) || [],
      (f) =>
        f.route === route &&
        f.lowOrder <= Math.max(1, lowOrder) &&
        f.highOrder >= highOrder &&
        londonEndOk(f) &&
        f.bojOutward &&
        f.bojReturn &&
        f.includesTravelcard &&
        windowMatches(f.travelWindow, input.travelWindow) &&
        (f.operator !== 'Fast TOC Only' || bothFastToc)
    );

    if (best) {
      const daily = round2(best.effectivePrice);
      opt3 = {
        ...opt3,
        ticket: best.ticketType,
        route: `${best.origin} - ${best.destination}`,
        operator: best.operator,
        daily,
        weekly: round2(daily * days),
        notes: (isZone ? `Covers ${crossStation.name} + all Zones 1-6 + Rail! ` : '') + formatNote(best),
        fare: best,
        provenance: FARE_PROVENANCE.VERIFIED,
      };
    }
  }

  // ---------- Option 4: Contactless / Oyster Cap ----------
  // Through routes: capping across the London core is not modelled; validity follows the non-contactless end if any
  const capStation = isPureTube
    ? effectiveCrossStation
    : isThrough
      ? !fromStn.contactlessValid
        ? fromStn
        : !toStn.contactlessValid
          ? toStn
          : outerStation
      : outerStation;
  let opt4 = {
    id: 'contactless',
    label: '4. Contactless / Oyster',
    shortLabel: 'Contactless PAYG',
    ticket:
      route === 'MISMATCH'
        ? '—'
        : !capStation.contactlessValid
          ? `Contactless N/A at ${capStation.name}`
          : '',
    route: '',
    operator: '',
    daily: null,
    weekly: null,
    notes: '',
    hitsWeeklyCap: false,
    weeklyCap: capStation.paygWeeklyCap,
    dailyCap: null,
    provenance: null,
  };

  if (isThrough && !sameStation && capStation.contactlessValid) {
    const bestTlPayg = pickBestFare(
      FARES_INDEX.byRoutePair.get(routePairKey) || [],
      (f) => f.route === route && pairMatch(f) && f.operator === 'PAYG' && windowMatches(f.travelWindow, input.travelWindow)
    );
    const outerXr = !bestTlPayg && route === 'XR' && (fromStn.order === 1 || toStn.order === 1) ? (fromStn.order === 1 ? toStn : fromStn) : null;
    const xrZ = outerXr?.oysterValid ? WEEKLY_CAP_TO_ZONE.get(outerXr.paygWeeklyCap) : null;
    const xrFare = xrZ ? tflZonalFare(1, xrZ) : null;
    if (bestTlPayg) {
      const daily = round2(bestTlPayg.effectivePrice + londonAddon);
      opt4 = { ...opt4, ticket: 'Contactless PAYG (uncapped through fare)', route: `${fromStn.name} - ${toStn.name}`, operator: `${routeMeta.label} / Contactless`, daily, weekly: round2(daily * days), dailyCap: null, weeklyCap: null, notes: `${bestTlPayg.notes}; cross-London ${routeMeta.label} PAYG is not modelled against daily/weekly caps`, provenance: londonAddon > 0 ? FARE_PROVENANCE.ZONE_ESTIMATE : FARE_PROVENANCE.VERIFIED };
    } else if (xrFare) {
      const isOff = isOysterDiscountRailcard(input.railcard) && input.travelWindow !== 'Weekday Peak';
      const dailyCap = isOff && outerXr.paygYouthOffPeakDailyCap ? outerXr.paygYouthOffPeakDailyCap : (input.travelWindow === 'Weekday Peak' ? outerXr.paygDailyPeakCap : outerXr.paygDailyOffPeakCap);
      const single = isOff ? oysterDiscountSingle(xrFare.offPeak) : input.travelWindow === 'Weekday Peak' ? xrFare.peak : xrFare.offPeak;
      const daily = round2(Math.min(dailyCap, round2(single * (input.journeyType === 'Single (One-Way)' ? 1 : 2))));
      const uncapped = round2(daily * days), weeklyCap = outerXr.paygWeeklyCap;
      opt4 = { ...opt4, ticket: `Contactless PAYG (Elizabeth line Zones 1–${xrZ})`, route: `${fromStn.name} - ${toStn.name}`, operator: 'Elizabeth line / TfL PAYG', daily, weekly: round2(Math.min(uncapped, weeklyCap)), dailyCap, weeklyCap, hitsWeeklyCap: uncapped > weeklyCap, notes: `Estimated TfL Zones 1–${xrZ} Elizabeth line PAYG (£${single.toFixed(2)} single; capped at £${dailyCap.toFixed(2)}/day, £${weeklyCap.toFixed(2)} Mon–Sun)`, provenance: FARE_PROVENANCE.ZONE_ESTIMATE };
    } else {
      opt4 = { ...opt4, ticket: 'No PAYG through fare in DB', provenance: FARE_PROVENANCE.CHECK_CONTACTLESS };
    }
  } else if (route !== 'MISMATCH' && !sameStation && capStation.contactlessValid) {
    const isOysterOffPeak = isOysterDiscountRailcard(input.railcard) && input.travelWindow !== 'Weekday Peak';
    const baseDailyCap =
      input.travelWindow === 'Weekday Peak' ? capStation.paygDailyPeakCap : capStation.paygDailyOffPeakCap;
    const oysterCapApplies =
      (isPureTube || capStation.oysterValid) && isOysterOffPeak && Boolean(capStation.paygYouthOffPeakDailyCap);
    const dailyCap = oysterCapApplies ? capStation.paygYouthOffPeakDailyCap : baseDailyCap;
    const weeklyCap = capStation.paygWeeklyCap;
    const matchExactPayg = (f) =>
      f.route === route &&
      f.lowOrder === lowOrder &&
      f.highOrder === highOrder &&
      (lowOrder > 0 || crossMatchesFareOrigin(f)) &&
      f.operator === 'PAYG' &&
      windowMatches(f.travelWindow, input.travelWindow);
    const matchTermPayg = (f) =>
      f.route === route &&
      f.lowOrder === 1 &&
      f.highOrder === highOrder &&
      f.operator === 'PAYG' &&
      windowMatches(f.travelWindow, input.travelWindow);

    let daily = null;
    let hubPaygNote = '';
    let openReturnPaygNote = '';
    let opt4Provenance = FARE_PROVENANCE.ZONE_ESTIMATE;
    if (isPureTube && zonePayg == null && !(input.londonZones === 'Heavy (3+ trips / Daily Cap)' && input.journeyType === 'Return (Same Day)')) {
      opt4Provenance = FARE_PROVENANCE.CHECK_CONTACTLESS;
      opt4 = {
        ...opt4,
        ticket: 'Check contactless (off-peak fare not stored)',
        route: `${fromStn.name} - ${toStn.name}`,
        operator: 'NR+TfL / Contactless',
        daily: null,
        weekly: null,
        dailyCap,
        weeklyCap,
        hitsWeeklyCap: false,
        notes: `${capStation.name} exact off-peak NR+Tube fare is not stored locally — check contactless before travelling (daily cap £${dailyCap.toFixed(2)}, Mon–Sun cap £${weeklyCap.toFixed(2)}).`,
        provenance: opt4Provenance,
      };
    } else {
      if (isOpenReturn) {
        // Open Return on PAYG = two separate single-leg travel days (outward on Day A, return on Day B).
        // Each direction day is capped independently at dailyCap.
        let singleLegPayg;
        if (isPureTube) {
          singleLegPayg = zonePayg != null ? round2(Math.min(dailyCap, round2(zonePayg / 2))) : dailyCap;
          opt4Provenance = zonePayg != null ? (effectiveCrossStation?.provenance || FARE_PROVENANCE.ZONE_ESTIMATE) : FARE_PROVENANCE.CHECK_CONTACTLESS;
        } else {
          const hubPayg = crossStation?.isNr
            ? HUB_PAYG_BY_PAIR.get(`${crossStation.name}|${outerStation.name}`)
            : null;
          if (hubPayg) {
            const singleHub = input.travelWindow === 'Weekday Peak' ? hubPayg.peakSingle : hubPayg.offPeakSingle;
            singleLegPayg = round2(Math.min(dailyCap, singleHub));
            hubPaygNote = `${hubPayg.notes} (£${singleHub.toFixed(2)} single × 2 separate days)`;
            opt4Provenance = FARE_PROVENANCE.VERIFIED;
          } else {
            const bestPayg = !crossStation?.isNr
              ? pickBestFare(FARES_INDEX.byRoutePaygLH.get(routeLHKey) || [], matchExactPayg)
              : null;
            if (bestPayg) {
              const singleFare =
                bestPayg.singleFare != null
                  ? bestPayg.singleFare
                  : round2(bestPayg.baseAdultFare * 0.5);
              singleLegPayg = round2(Math.min(dailyCap, singleFare));
              opt4Provenance = FARE_PROVENANCE.VERIFIED;
            } else if (isZone) {
              const bestTermPayg = pickBestFare(FARES_INDEX.byRoutePaygLH.get(`${route}\0${1}\0${highOrder}`) || [], matchTermPayg);
              const termSingle =
                bestTermPayg
                  ? bestTermPayg.singleFare != null
                    ? bestTermPayg.singleFare
                    : round2(bestTermPayg.baseAdultFare * 0.5)
                  : dailyCap;
              singleLegPayg = zonePayg != null ? round2(Math.min(dailyCap, round2(termSingle + zonePayg / 2))) : dailyCap;
              opt4Provenance = zonePayg == null ? FARE_PROVENANCE.CHECK_CONTACTLESS : FARE_PROVENANCE.ZONE_ESTIMATE;
            } else {
              singleLegPayg = dailyCap;
            }
          }
        }

        const perDirectionDay =
          input.londonZones === 'None (Terminus only)'
            ? singleLegPayg
            : input.londonZones === 'Heavy (3+ trips / Daily Cap)'
              ? dailyCap
              : round2(Math.min(dailyCap, round2(singleLegPayg + londonAddon)));
        daily = round2(perDirectionDay * 2);
        const openReturnRcNote = oysterCapApplies
          ? input.railcard === '16-17 Saver'
            ? '16–17 Saver Oyster cap proxy applied (16+ Zip Oyster required for under-18 TfL PAYG)'
            : `${input.railcard} linked-Oyster off-peak cap applied`
          : 'no Railcard discount';
        openReturnPaygNote =
          hubPaygNote ||
          `2 separate single-leg PAYG days (£${perDirectionDay.toFixed(2)}/day × 2; daily cap £${dailyCap.toFixed(
            2
          )} applies separately to outward and return days; ${openReturnRcNote})`;
      } else if (isPureTube) {
        daily =
          input.londonZones === 'Heavy (3+ trips / Daily Cap)' && input.journeyType === 'Return (Same Day)'
            ? dailyCap
            : round2(Math.min(dailyCap, zonePayg));
        opt4Provenance = zonePayg == null ? FARE_PROVENANCE.CHECK_CONTACTLESS : (effectiveCrossStation?.provenance || FARE_PROVENANCE.ZONE_ESTIMATE);
      } else if (input.londonZones === 'Heavy (3+ trips / Daily Cap)' && input.journeyType === 'Return (Same Day)') {
        daily = dailyCap;
      } else {
        const hubPayg = crossStation?.isNr
          ? HUB_PAYG_BY_PAIR.get(`${crossStation.name}|${outerStation.name}`)
          : null;

        if (hubPayg) {
          const singleHub = input.travelWindow === 'Weekday Peak' ? hubPayg.peakSingle : hubPayg.offPeakSingle;
          const legCount = input.journeyType === 'Single (One-Way)' ? 1 : 2;
          const hubTotal = round2(singleHub * legCount);
          daily = round2(Math.min(dailyCap, round2(hubTotal + londonAddon)));
          hubPaygNote = `${hubPayg.notes} (£${singleHub.toFixed(2)} single / £${round2(singleHub * 2).toFixed(2)} return)`;
          opt4Provenance = londonAddon > 0 ? FARE_PROVENANCE.ZONE_ESTIMATE : FARE_PROVENANCE.VERIFIED;
        } else {
          const bestPayg = !crossStation?.isNr
            ? pickBestFare(FARES_INDEX.byRoutePaygLH.get(routeLHKey) || [], matchExactPayg)
            : null;

          if (bestPayg) {
            daily = round2(Math.min(dailyCap, round2(bestPayg.effectivePrice + londonAddon)));
            opt4Provenance = londonAddon > 0 ? FARE_PROVENANCE.ZONE_ESTIMATE : FARE_PROVENANCE.VERIFIED;
          } else if (isZone) {
            // Estimate Zone 1 / Zone 3 or NR through-PAYG using outer station terminus PAYG + PAYG leg, capped at dailyCap
            const bestTermPayg = pickBestFare(FARES_INDEX.byRoutePaygLH.get(`${route}\0${1}\0${highOrder}`) || [], matchTermPayg);
            const estRaw = bestTermPayg && zonePayg != null ? round2(bestTermPayg.effectivePrice + zonePayg) : dailyCap;
            daily = round2(Math.min(dailyCap, estRaw));
            opt4Provenance = zonePayg == null ? FARE_PROVENANCE.CHECK_CONTACTLESS : FARE_PROVENANCE.ZONE_ESTIMATE;
          } else {
            daily = dailyCap;
          }
        }
      }

      const uncappedWeekly = round2(daily * days);
      const weekly = round2(Math.min(uncappedWeekly, weeklyCap));
      const hitsWeeklyCap = uncappedWeekly > weeklyCap;
      const capSaved = round2(uncappedWeekly - weekly);

      const modeTag =
        days > 1
          ? `Mon-Sun Cap £${weeklyCap.toFixed(2)}`
          : isOpenReturn
            ? '2 separate days'
            : input.journeyType === 'Single (One-Way)'
              ? 'Single'
              : 'Daily Cap';

      const pureTubeMode = capStation.isNr && !capStation.isTflRail ? 'NR+Tube mixed' : 'TfL';
      const weeklyCapRcNote = oysterCapApplies
        ? input.railcard === '16-17 Saver'
          ? 'linked Oyster youth off-peak daily cap proxy applied; Mon–Sun weekly cap has no extra Railcard discount'
          : `linked ${input.railcard} Oyster off-peak daily cap applied; Mon–Sun weekly cap has no extra Railcard discount`
        : 'no Railcard discount';
      const pureTubeRcNote = oysterCapApplies
        ? input.railcard === '16-17 Saver'
          ? `16–17 Saver uses Oyster youth off-peak cap proxy (£${dailyCap.toFixed(2)} vs £${baseDailyCap.toFixed(
              2
            )} adult; 16+ Zip Oyster required for under-18 TfL PAYG)`
          : `linked ${input.railcard} Oyster off-peak discount applies (£${dailyCap.toFixed(
              2
            )} vs £${baseDailyCap.toFixed(2)} adult)`
        : 'no Railcard discount on Contactless';
      const outerOysterNote =
        input.railcard === '16-17 Saver'
          ? `${capStation.name} Oyster off-peak daily cap proxy (£${dailyCap.toFixed(2)} vs £${baseDailyCap.toFixed(
              2
            )} adult); 16–17 Saver is not loadable onto standard Oyster (TfL 16+ Zip Oyster required for PAYG)`
          : `${capStation.name} Oyster with linked ${input.railcard} off-peak daily cap (£${dailyCap.toFixed(
              2
            )} vs £${baseDailyCap.toFixed(2)} adult); must link Railcard to Oyster at station`;

      opt4 = {
        ...opt4,
        ticket: `Contactless PAYG (${modeTag})`,
        route: isPureTube
          ? `${fromStn.name} - ${toStn.name}`
          : isZone
            ? `${crossStation.name} - ${outerStation.name}`
            : `${outerStation.name} - London Zones 1-6`,
        operator: isPureTube ? 'TfL Underground / PAYG' : 'TfL / Contactless',
        daily,
        weekly,
        dailyCap,
        weeklyCap,
        hitsWeeklyCap,
        provenance: opt4Provenance,
        notes: hitsWeeklyCap
          ? `Hits Mon-Sun Weekly Cap (£${weeklyCap.toFixed(2)}) — saves £${capSaved.toFixed(2)} vs daily PAYG; ${weeklyCapRcNote}`
          : openReturnPaygNote
            ? openReturnPaygNote
            : hubPaygNote
              ? hubPaygNote
              : isPureTube
                ? `${capStation.name} ${pureTubeMode} PAYG (daily cap £${dailyCap.toFixed(
                    2
                  )}, weekly cap £${weeklyCap.toFixed(2)}); ${pureTubeRcNote}`
                : oysterCapApplies
                  ? outerOysterNote
                  : 'Tap same card/device all week; no Railcard discount on Contactless',
      };
    }
  }

  const options = [opt1, opt2, opt3, opt4];
  const startsAtLu = fromStn.order === 0 && !fromStn.isNr && !isPureTube;
  const endsAtLu = toStn.order === 0 && !toStn.isNr && !isPureTube;

  // London Underground barriers do not accept National Rail e-tickets, and LU-only stations
  // cannot sell or ToD-print National Rail cross-London / Travelcard paper tickets.
  for (const opt of options) {
    const requiresPaper =
      opt.weekly != null &&
      (opt.id === 'travelcard' ||
        (opt.id !== 'contactless' && Boolean(opt.fare && (opt.fare.lowOrder === 0 || opt.fare.includesTravelcard))));
    const luOriginBlocked = Boolean(requiresPaper && startsAtLu);
    const eticketAllowed =
      opt.weekly != null && opt.id !== 'contactless' && !requiresPaper && Boolean(opt.fare?.eticketAllowed);
    const paperAllowed = opt.weekly != null && opt.id !== 'contactless';
    const formatExcluded =
      opt.weekly != null &&
      ((ticketFormat === 'digital' && requiresPaper) ||
        (ticketFormat === 'eticket' && !eticketAllowed) ||
        (ticketFormat === 'paper' && !paperAllowed));
    opt.requiresPaper = requiresPaper;
    opt.luOriginBlocked = luOriginBlocked;
    opt.eticketAllowed = eticketAllowed;
    opt.digitalExcluded = formatExcluded;
    opt.formatExcluded = formatExcluded;
    opt.excludedLabel =
      !formatExcluded
        ? ''
        : ticketFormat === 'eticket'
          ? 'Skipped (not e-ticket)'
          : ticketFormat === 'paper'
            ? 'Skipped (PAYG only)'
            : 'Skipped (paper only)';
    opt.fulfilment = luOriginBlocked ? 'paper-precollect' : requiresPaper ? 'paper-ok' : 'digital';
    opt.fulfilmentLabel = luOriginBlocked
      ? 'Paper only · collect at NR first'
      : requiresPaper
        ? 'Paper ticket only (no LU e-ticket)'
        : opt.id === 'contactless'
          ? 'Tap & go'
          : isZone && opt.id === 'split'
            ? 'Tap + e-ticket'
            : eticketAllowed
              ? 'E-ticket / paper'
              : '';
  }

  const validOptions = options.filter((o) => o.weekly != null);
  const digitalOptions = validOptions.filter((o) => !o.requiresPaper);
  const formatEligible = validOptions.filter((o) => !o.formatExcluded);
  const eligibleOptions = formatEligible.length > 0 ? formatEligible : validOptions;

  // ---------- Winner & Verdict ----------
  const walkingEgg = checkWalkingEasterEgg(fromStn.name, toStn.name);
  let winner = null;
  let shortStartWins = false;
  let digitalAlternative = null;
  let savingsVsDirect = null;
  let verdict = '';
  let practicalNote = '';

  if (walkingEgg) {
    verdict = walkingEgg.verdict;
    practicalNote = walkingEgg.note;
  } else if (sameStation) {
    verdict = 'Select two different stations to compare fares.';
    practicalNote = 'Origin and destination are currently identical.';
  } else if (route === 'MISMATCH') {
    verdict = 'These stations are on different lines.';
    practicalNote = 'Pick two stations on the same line, an MML and a BML station (via Thameslink), or a TfL Zone and any main-line station.';
  } else if (validOptions.length === 0) {
    if (isPureTube && effectiveCrossStation && zonePayg == null) {
      verdict = `Check contactless — off-peak fare not stored for ${effectiveCrossStation.name}.`;
      practicalNote = `${effectiveCrossStation.name} NR+Tube mixed-mode off-peak fare is not stored locally. Check contactless before travelling; daily cap is ${fmtGbpOrCheck(
        effectiveCrossStation.paygDailyOffPeakCap
      )} and Mon–Sun weekly cap is ${fmtGbpOrCheck(effectiveCrossStation.paygWeeklyCap)}.`;
    } else {
      verdict = 'No fares in database for this station pair.';
      practicalNote = 'Use the BR Fares verification link to inspect live National Rail fares for this exact pair.';
    }
  } else {
    // Match Google Sheets MATCH(MIN(G14:G17), G14:G17, 0), except prefer a usable digital option on exact price ties
    // when starting from a London Underground station that cannot print National Rail paper tickets.
    const minWeekly = Math.min(...eligibleOptions.map((o) => o.weekly));
    const tied = eligibleOptions.filter((o) => o.weekly === minWeekly);
    winner = tied.find((o) => !o.luOriginBlocked) || tied[0] || null;
    if (digitalOptions.length > 0) {
      const minDigital = Math.min(...digitalOptions.map((o) => o.weekly));
      digitalAlternative = digitalOptions.find((o) => o.weekly === minDigital) || null;
    }
    if (opt1.weekly != null && winner.weekly < opt1.weekly) {
      savingsVsDirect = round2(opt1.weekly - winner.weekly);
    } else {
      savingsVsDirect = 0;
    }

    const periodText = days > 1 ? ` total for ${input.daysLabel}` : '';
    const saveText =
      savingsVsDirect > 0 ? ` (saves £${savingsVsDirect.toFixed(2)} vs Direct)` : ' (cheapest option)';
    const formatTag =
      ticketFormat === 'eticket'
        ? ' · e-ticket only'
        : ticketFormat === 'paper'
          ? ' · paper ticket only'
          : ticketFormat === 'digital'
            ? ' · digital/PAYG only'
            : '';
    const digitalSuffix = validOptions.some((o) => o.formatExcluded) ? formatTag : '';
    verdict = `${winner.label} wins — £${winner.weekly.toFixed(2)}${periodText}${saveText}${digitalSuffix}`;
    shortStartWins =
      winner?.id === 'split' &&
      ((!isZone && (opt1.weekly == null || opt2.weekly < opt1.weekly)) ||
        (isZone && opt2.fare?.highOrder > highOrder));
    const shortStartClause = isMkcKmShortStart(opt2.fare)
      ? 'MKC LNR Super Off-Peak KM/MK'
      : describeShortStartTicket(opt2.fare, opt2.route);

    // Practical note matching Calculator!C20 with dynamic London Zone guidance
    const oysterRcLabel =
      input.railcard === '16-17 Saver'
        ? '16+ Zip Oyster / linked youth Oyster'
        : isOysterDiscountRailcard(input.railcard)
          ? `${input.railcard} linked Oyster`
          : '16–25, 26–30, Senior or Disabled Persons linked Oyster';
    if (isPureTube) {
      const modeLabel =
        effectiveCrossStation.isNr && !effectiveCrossStation.isTflRail
          ? 'NR+Tube mixed-mode PAYG'
          : 'TfL Underground PAYG';
      const zp = effectiveCrossStation.zonePair;
      const zoneLead = zp
        ? `${zp.label} ${modeLabel} (boundary stations are charged as whichever zone is cheapest${
            zp.viaZone1 ? '' : '; journeys routed through Zone 1 pay the Zones 1–' + zp.hi + ' fare'
          })`
        : `${effectiveCrossStation.name} ${modeLabel}`;
      practicalNote = `${zoneLead}: ${fmtGbpOrCheck(effectiveCrossStation.tubeOffPeakSingle)} off-peak / ${fmtGbpOrCheck(
        effectiveCrossStation.tubePeakSingle
      )} peak single (${fmtGbpOrCheck(effectiveCrossStation.tubeYouthOffPeakSingle)} with ${oysterRcLabel}). Capped at ${fmtGbpOrCheck(
        effectiveCrossStation.paygDailyPeakCap
      )}/day and ${fmtGbpOrCheck(effectiveCrossStation.paygWeeklyCap)} Mon–Sun.`;
    } else if (isZone) {
      const modeLabel = crossStation.isNr
        ? crossStation.isTflRail
          ? 'TfL & NR PAYG'
          : 'NR+Tube mixed-mode PAYG'
        : 'Tube PAYG';
      if (winner.id === 'direct' && winner.fare?.origin === 'TfL Zone 2') {
        const clampedUpgrade =
          railOnlyClampedFare && railOnlyClampedFare.effectivePrice != null
            ? ` Because the rail-only fare is clamped to the £${railOnlyClampedFare.effectivePrice.toFixed(
                2
              )} Railcard minimum, upgrading to Zones 1–2 Tube/DLR costs only £${round2(
                winner.daily - railOnlyClampedFare.effectivePrice
              ).toFixed(2)} extra for both Tube/DLR legs (vs ${fmtGbpOrCheck(zonePayg)} tapping).`
            : '';
        practicalNote = `Zones 1–2 Tube/DLR through-ticket wins: includes one single Underground/DLR journey in Zones 1–2 in each direction (not unlimited travel like a Travelcard or Contactless daily cap).${clampedUpgrade} ${crossStation.name} ${modeLabel} alone is ${fmtGbpOrCheck(
          crossStation.tubeOffPeakSingle
        )} off-peak / ${fmtGbpOrCheck(crossStation.tubePeakSingle)} peak each way.`;
      } else {
        practicalNote = `${crossStation.name} tip: ${modeLabel} to ${
          route === 'WCML' || route === 'ECML' ? 'Euston/KGX' : routeMeta?.defaultTerminal || 'the London terminal'
        } is ${fmtGbpOrCheck(crossStation.tubeOffPeakSingle)} off-peak / ${fmtGbpOrCheck(
          crossStation.tubePeakSingle
        )} peak (${fmtGbpOrCheck(
          crossStation.tubeYouthOffPeakSingle
        )} with ${oysterRcLabel}). For Return trips, a Zones 1–6 Day Travelcard from ${
          outerStation.name
        } also covers ${crossStation.name}.`;
        if (shortStartWins) {
          practicalNote += ` Start/Finish Short wins on ${shortStartClause} under NRCoT 16.2 (NRCoT 16.1 allows unlimited breaks within validity; gatelines at ${outerStation.name} may require a manual staff check).`;
        }
      }
    } else if (winner.id === 'contactless' && opt4.hitsWeeklyCap) {
      practicalNote =
        'Contactless Mon–Sun Weekly Capping wins. Use the exact same contactless card or device for every journey Monday to Sunday.';
    } else if (shortStartWins) {
      practicalNote = `Start/Finish Short wins. Permitted under NRCoT 16.2 (${shortStartClause} has no exclusion). NRCoT 16.1 allows unlimited breaks within validity. Gatelines at ${outerStation.name} may require a manual staff check.`;
    } else if (input.travelWindow === 'Weekday Peak') {
      practicalNote =
        'Weekday Peak rules: Network Railcard is not valid before 10:00 Mon–Fri. 16–25 and 26–30 Railcards apply with a £12.00 minimum fare (paper/e-ticket only; no peak PAYG discount).';
    } else if (
      input.railcard === 'Network Railcard' &&
      (input.travelWindow === 'Weekday Off-Peak' || input.travelWindow === 'Weekday Super Off-Peak')
    ) {
      practicalNote =
        'Network Railcard weekday rules: £13.00 minimum fare applies Mon–Fri after 10:00 (no minimum fare on weekends or Bank Holidays). Fares with a raw 33.4% discount under £13.00 are clamped to £13.00. Starting or finishing short is permitted under NRCoT 16.2.';
    } else {
      practicalNote =
        "Standard ticket and PAYG rules apply. Under NRCoT 16.2, starting or finishing short is permitted unless explicitly barred by the ticket's restriction code.";
    }
    if (isOpenReturn) {
      practicalNote = `Open Return (1 Month) guidance: return leg is valid any day within 1 calendar month (outward on date shown, or up to 5 days on Anytime Open Return SOR). Break of Journey is permitted on the return leg under NRCoT 16.1/16.2 (check restriction code for outward leg). Day Travelcards (Z1–6) are same-day only and cannot be used. Contactless/Oyster PAYG is priced as two separate single-leg travel days so you can compare tapping across two days against a Period Return. ${practicalNote}`;
    }
    if (startsAtLu && winner?.luOriginBlocked) {
      const altText =
        digitalAlternative && digitalAlternative.id !== winner.id
          ? ` On the day without pre-collecting paper tickets, use ${digitalAlternative.shortLabel} (${formatGBP(
              digitalAlternative.weekly
            )}).`
          : '';
      practicalNote = `Paper ticket warning: London Underground stations cannot sell or print National Rail tickets, and e-tickets are not accepted on the Tube. Collect this paper ticket at a National Rail station in advance.${altText} ${practicalNote}`;
    } else if (endsAtLu && winner?.requiresPaper) {
      practicalNote = `${practicalNote} Paper ticket required: London Underground gates do not accept e-tickets — buy or collect your paper ticket at ${fromStn.name} before boarding.`;
    }
  }

  // ---------- Dynamic Rule Cards (Calculator rows 24–27 / Mobile rows 31–32) ----------
  const rules = [];
  if (isOpenReturn && !walkingEgg && !sameStation && route !== 'MISMATCH') {
    rules.push({
      code: 'Open Return',
      title: '1-month Period Return validity & PAYG comparison',
      body: 'Off-Peak / Super Off-Peak Open Returns (SVR/OPR) are valid outward on the date shown and return within 1 calendar month; Anytime Open Returns (SOR) allow outward travel within 5 days and return within 1 month. Break of Journey is permitted on the return leg (NRCoT 16.1/16.2). Day Travelcards are same-day only, while Contactless/Oyster PAYG is priced as two separate single-leg days.',
    });
  }
  if (stepFree) {
    const terminusInfo =
      TERMINUS_ACCESSIBILITY[route] ||
      'Check National Rail & TfL step-free maps before travel; wide accessible gatelines accept Contactless, Oyster and paper tickets.';
    const dprTip =
      input.railcard !== 'Disabled Persons Railcard'
        ? ' Tip: a Disabled Persons Railcard (£20/yr) gives 1/3 off for you and a companion at all times with no minimum fare.'
        : '';
    rules.push({
      code: 'Step-Free',
      title: 'Step-free access & Passenger Assistance',
      body: `${terminusInfo} Book National Rail Passenger Assistance via the app or 0800 022 3720 (up to 2 hours ahead); TfL Underground & Overground offer Turn Up and Go assistance at staffed stations.${dprTip}`,
    });
  }

  if (startsAtLu && validOptions.some((o) => o.luOriginBlocked)) {
    rules.push({
      code: 'LU Paper Only',
      title: 'No e-tickets or NR printing at Tube stations',
      body: `London Underground barriers do not accept National Rail e-tickets, and Tube stations cannot sell or ToD-print National Rail cross-London (+VIA LONDON / Zones 1–2) tickets or Day Travelcards. Starting from ${fromStn.name} requires collecting paper tickets at a National Rail station in advance, or using Split PAYG + Rail e-ticket / Contactless PAYG on the day.`,
    });
  } else if (endsAtLu && winner?.requiresPaper) {
    rules.push({
      code: 'Paper Only',
      title: 'Physical paper ticket needed for London Underground',
      body: `London Underground gates cannot scan National Rail e-tickets. Cross-London (+VIA LONDON), Zones 1–2 Tube/DLR, and Day Travelcard tickets must be printed as magnetic-stripe paper tickets at ${fromStn.name} (or posted in advance).`,
    });
  }
  if (shortStartWins) {
    const shortStartDetail = describeShortStartTicket(opt2.fare, opt2.route);
    rules.push({
      code: 'NRCoT 16.2',
      title: 'Start or finish short',
      body: `Unless excluded by a specific ticket's terms & conditions, you may start, or break and resume, a journey (in either direction on a return) at any intermediate station. ${shortStartDetail} has no exclusion.`,
    });
    rules.push({
      code: 'NRCoT 16.1',
      title: 'Multiple breaks of journey',
      body: "Where break of journey is allowed, there is no limit to the number of times you can break and resume within the ticket's period of validity, until the journey is completed.",
    });
  }

  if (input.railcard === '16-25 Railcard' || input.railcard === '26-30 Railcard') {
    rules.push({
      code: 'Min fare',
      title: '16–25 vs 26–30 minimum fares',
      body: 'Both have a £12.00 minimum fare 04:30–09:59 Mon–Fri (excl. Advance tickets & Bank Holidays) and £23.60 minimum fare on Anytime Day Travelcards. Key difference: 16–25 is exempt from the £12 minimum fare in July & August; 26–30 is not exempt.',
    });
    rules.push({
      code: 'Terms',
      title: '16–25 vs 26–30 card terms',
      body: '16–25: digital or physical, 1-yr (£35) or 3-yr (£80), open to full-time mature students (26+), valid on Caledonian Sleeper. 26–30: digital app only, 1-yr (£35), not valid on Caledonian Sleeper. Both load onto Oyster for 1/3 off Off-Peak PAYG.',
    });
  } else if (input.railcard === 'Network Railcard') {
    rules.push({
      code: 'Min fare',
      title: 'Network Railcard £13.00 floor',
      body: 'A £13.00 weekday minimum fare applies to all tickets Mon–Fri (valid after 10:00 only). No minimum fare applies on weekends or Bank Holidays.',
    });
  } else if (input.railcard === 'Two Together Railcard') {
    rules.push({
      code: 'Two Together',
      title: 'Two Together Railcard rules',
      body: '£35/yr for two named adults travelling together. 1/3 off after 09:30 Mon–Fri and all day on weekends/Bank Holidays with no minimum fare. Not valid on Contactless or Oyster PAYG.',
    });
  } else if (input.railcard === 'Senior Railcard') {
    rules.push({
      code: 'Senior',
      title: 'Senior Railcard rules',
      body: '£35/yr for ages 60+. 1/3 off Standard & First Class with no weekday peak minimum fare. Can be loaded onto an Oyster card for 1/3 off off-peak PAYG.',
    });
  } else if (input.railcard === 'Disabled Persons Railcard') {
    rules.push({
      code: 'Disabled',
      title: 'Disabled Persons Railcard rules',
      body: '£20/yr. 1/3 off at all times (peak & off-peak, including Travelcards) with no minimum fare, plus 1/3 off for an accompanying adult. Loadable onto Oyster for off-peak PAYG.',
    });
  } else if (input.railcard === '16-17 Saver') {
    rules.push({
      code: '16–17 Saver',
      title: '16–17 Saver 50% discount',
      body: '£30/yr. 50% off Standard Anytime, Off-Peak, Advance, and Season tickets with no minimum fare. Note: the National Rail 16–17 Saver cannot be loaded onto a standard Oyster card; under-18 TfL PAYG discounts require a 16+ Zip Oyster photocard (modelled via Oyster youth off-peak daily caps).',
    });
  }

  // ---------- Verification Links ----------
  const rlcParam = railcardBrParam(input.railcard);
  const origCode = encodeURIComponent(String(fromStn.brFaresCode || fromStn.crs || ''));
  const destCode = encodeURIComponent(String(toStn.brFaresCode || toStn.crs || ''));
  const pushSafeLink = (arr, item) => {
    const safeUrl = buildSafeExternalUrl(item.url);
    if (safeUrl) arr.push({ ...item, url: safeUrl });
  };
  const links = [];
  pushSafeLink(links, {
    label: `BR Fares: ${fromStn.crs} → ${toStn.crs}`,
    detail: `${fromStn.name} to ${toStn.name} (${input.railcard})`,
    url: `https://www.brfares.com/!fares?orig=${origCode}&dest=${destCode}${rlcParam}&expert=on`,
  });
  {
    const bm = (ROUTE_META[route] || ROUTE_META.WCML).benchmark;
    const detail =
      route === 'ECML'
        ? `BR Fares Thameslink / Great Northern (${input.railcard})`
        : route === 'WCML' || !ROUTE_META[route]
          ? `BR Fares detail (${input.railcard})`
          : `BR Fares ${ROUTE_META[route].long} (${input.railcard})`;
    pushSafeLink(links, { label: bm.label, detail, url: `https://www.brfares.com/${bm.path}${rlcParam}&expert=on${bm.suffix}` });
  }
  pushSafeLink(
    links,
    winner?.id === 'split' && route === 'WCML'
      ? {
          label: 'National Rail Validity Code KM',
          detail: 'MKC Super Off-Peak restriction & Break of Journey text',
          url: 'https://www.nationalrail.co.uk/ticket-types/validity/km/',
        }
      : (route === 'ECML' || route === 'MML' || route === 'BML' || route === 'TL') && input.travelWindow === 'Weekend'
        ? {
            label: 'National Rail Validity Code FB',
            detail: `${route === 'TL' ? 'Thameslink' : route} Weekend Super Off-Peak restriction text`,
            url: 'https://www.nationalrail.co.uk/ticket-types/validity/fb/',
          }
        : {
            label: 'National Rail Ticket Types',
            detail: 'Official ticket validity & Break of Journey rules',
            url: 'https://www.nationalrail.co.uk/tickets-railcards-and-offers/ticket-types/',
          }
  );

  const isAdvanceEligible =
    !walkingEgg &&
    !sameStation &&
    route !== 'MISMATCH' &&
    !isPureTube &&
    highOrder > 1 &&
    (Boolean(outerStation.fastTocStops) ||
      !outerStation.contactlessValid ||
      (isThrough &&
        (Boolean(fromStn.fastTocStops) ||
          !fromStn.contactlessValid ||
          Boolean(toStn.fastTocStops) ||
          !toStn.contactlessValid)));
  if (isAdvanceEligible) {
    pushSafeLink(links, {
      label: `Advance fare guidance: ${fromStn.crs} → ${toStn.crs}`,
      detail: `Check booked-train Advance singles for ${fromStn.name} to ${toStn.name} (up to 12 weeks ahead, Railcard eligible)`,
      url: 'https://www.nationalrail.co.uk/tickets-railcards-and-offers/ticket-types/advance-tickets/',
    });
  }

  // ---------- Corridor Visualization Data ----------
  const corridorRoute = ROUTE_META[route] ? route : 'WCML';
  const corridorMeta = ROUTE_META[corridorRoute];
  // Deduplicate order=1 terminals and show only the selected CROSS zone/NR node when active
  let corridorStations;
  if (route === 'CROSS' && (fromStn.isNr || toStn.isNr)) {
    corridorStations = sameStation ? [fromStn] : [fromStn, toStn];
  } else if (corridorMeta.through) {
    // First line's outer station -> its London core node -> second line's core node -> outer station
    const [lineA, lineB] = corridorMeta.through;
    const aEnd = stationRoutes(fromStn).includes(lineA) ? fromStn : toStn;
    const bEnd = aEnd === fromStn ? toStn : fromStn;
    const leg = (line, end) =>
      STATIONS.filter((s) => stationRoutes(s).includes(line) && s.order >= 2 && s.order <= end.order).sort(
        (a, b) => a.order - b.order
      );
    corridorStations = [
      ...leg(lineA, aEnd).reverse(),
      ...corridorMeta.core.map((name) => STATION_BY_NAME.get(name)),
      ...leg(lineB, bEnd),
    ];
    if (aEnd !== fromStn) corridorStations.reverse();
  } else {
    const selectedTerminal =
      fromStn.order === 1 && stationRoutes(fromStn).includes(corridorRoute)
        ? fromStn
        : toStn.order === 1 && stationRoutes(toStn).includes(corridorRoute)
          ? toStn
          : STATION_BY_NAME.get(corridorMeta.defaultTerminal);
    corridorStations = STATIONS.filter((s) => {
      if (s.route === 'CROSS') return Boolean(effectiveCrossStation && !effectiveCrossStation.isNr && s.name === effectiveCrossStation.name);
      if (!stationRoutes(s).includes(corridorRoute)) return false;
      if (s.order === 1) return s.name === selectedTerminal.name;
      return true;
    }).sort((a, b) => a.order - b.order);
    if (selectedTerminal.coreAlias) {
      corridorStations = [selectedTerminal, ...corridorStations];
    }
    if (effectiveCrossStation?.isNr) {
      corridorStations = [effectiveCrossStation, ...corridorStations];
    }
  }

  const shortStartOverhang =
    winner?.id === 'split' && opt2.fare && opt2.fare.highOrder > highOrder
      ? { fromOrder: highOrder, toOrder: opt2.fare.highOrder, ticketOrigin: opt2.fare.origin }
      : null;

  // ---------- Season Ticket & Flexi Season (8-in-28) Comparison ----------
  let seasonComparison = null;
  if (
    days >= 2 &&
    lowOrder === 1 &&
    highOrder > 1 &&
    route !== 'MISMATCH' &&
    !sameStation &&
    !walkingEgg &&
    input.journeyType === 'Return (Same Day)' &&
    winner &&
    winner.weekly != null
  ) {
    const londonEnd = fromStn.order === 1 ? fromStn : toStn.order === 1 ? toStn : null;
    const seasonData = resolveSeasonData(outerStation, londonEnd);
    if (seasonData) {
      const sevenDay = {
        weekly: seasonData.sevenDay,
        dailyEquiv: round2(seasonData.sevenDay / days),
        label: `7-Day Season (${seasonData.operator})`,
      };
      const flexiPerDay = round2(seasonData.flexi8 / 8);
      const flexiWeeklyEquiv = round2(flexiPerDay * days);
      const flexi = {
        bundle8: seasonData.flexi8,
        perDay: flexiPerDay,
        weeklyEquiv: flexiWeeklyEquiv,
        label: `Flexi Season (8-in-28, ${seasonData.operator})`,
      };
      const monthlyPrice = round2(seasonData.sevenDay * 3.84);
      const monthlyWeeklyEquiv = round2((seasonData.sevenDay * 3.84) / (52 / 12));
      const monthly = {
        price: monthlyPrice,
        weeklyEquiv: monthlyWeeklyEquiv,
        dailyEquiv: round2(monthlyWeeklyEquiv / days),
        label: `Monthly Season (${seasonData.operator})`,
      };
      const annualPrice = round2(seasonData.sevenDay * 40);
      const annualWeeklyEquiv = round2((seasonData.sevenDay * 40) / 52);
      const annual = {
        price: annualPrice,
        weeklyEquiv: annualWeeklyEquiv,
        dailyEquiv: round2(annualWeeklyEquiv / days),
        goldCardEligible: true,
        label: `Annual Season (${seasonData.operator})`,
      };
      const bestSeason =
        sevenDay.weekly <= flexi.weeklyEquiv
          ? { type: 'sevenDay', label: sevenDay.label, weekly: sevenDay.weekly, dailyEquiv: sevenDay.dailyEquiv }
          : { type: 'flexi', label: flexi.label, weekly: flexi.weeklyEquiv, dailyEquiv: flexi.perDay };
      const londonAddonWeekly = round2(londonAddon * days);
      const effectiveBestWeekly = round2(bestSeason.weekly + londonAddonWeekly);
      const cheaperThanDaily = effectiveBestWeekly < winner.weekly;
      const savingVsCheapestDaily = cheaperThanDaily ? round2(winner.weekly - effectiveBestWeekly) : 0;

      seasonComparison = {
        station: outerStation.name,
        crs: outerStation.crs,
        operator: seasonData.operator,
        includesLondonZones: Boolean(seasonData.includesLondonZones),
        londonAddonWeekly,
        sevenDay,
        flexi,
        monthly,
        annual,
        bestSeason,
        cheaperThanDaily,
        savingVsCheapestDaily,
        notes: seasonData.notes,
      };
    }
  }

  // ---------- Single-Leg Pricing Note / Warning ----------
  let singleLegWarning = false;
  let singleLegNote = null;
  if (input.journeyType === 'Single (One-Way)' && !sameStation && !walkingEgg && route !== 'MISMATCH') {
    const targetFare = winner?.fare || opt1.fare || opt2.fare;
    if (targetFare?.singleLegWarning) {
      singleLegWarning = true;
      singleLegNote =
        'Classic National Rail singles on non-Project-Oval routes are typically 70–95% of the return fare (not 50%). Verify exact single fare on BR Fares.';
    } else if (targetFare && targetFare.usesExplicitSingle && !targetFare.isSingleLegPriced) {
      singleLegNote = `Uses verified classic National Rail single fare (£${targetFare.singleFare.toFixed(2)} adult vs £${targetFare.baseAdultFare.toFixed(2)} return — classic NR singles are not half of return).`;
    }
  }

  // ---------- Railcard Breakeven & Smart Advisory ----------
  let railcardBreakeven = null;
  let railcardAdvice = null;
  if (
    !opts.skipBreakeven &&
    !walkingEgg &&
    !sameStation &&
    route !== 'MISMATCH' &&
    winner &&
    winner.weekly != null
  ) {
    if (input.railcard !== 'None') {
      const rcObj = RAILCARDS.find((r) => r.id === input.railcard);
      const annualCost = rcObj?.annualCost ?? 0;
      const noRcEval = evaluateJourney(
        { ...input, railcard: 'None' },
        { skipNearbyTip: true, skipBreakeven: true, skipOpenReturnTip: true, includePricedFares: false, month: effectiveMonth }
      );
      if (noRcEval.winner && noRcEval.winner.weekly != null) {
        const adultPrice = noRcEval.winner.weekly;
        const railcardPrice = winner.weekly;
        const adultDaily = noRcEval.winner.daily;
        const railcardDaily = winner.daily;
        const savingPerWeek = round2(adultPrice - railcardPrice);
        const savingPerDay = round2(savingPerWeek / days);
        if (adultPrice < railcardPrice) {
          const savingWithout = round2(railcardPrice - adultPrice);
          const savingWithoutPerDay = round2(savingWithout / days);
          const clampedRailFares = options.filter((o) => o.fare?.clamped).map((o) => o.fare);
          let reason;
          if (
            input.railcard === 'Network Railcard' &&
            (input.travelWindow === 'Weekday Off-Peak' || input.travelWindow === 'Weekday Super Off-Peak') &&
            clampedRailFares.length > 0
          ) {
            reason = `Network Railcard enforces a £13.00 weekday minimum fare, which is higher than the £${adultDaily.toFixed(2)} adult fare.`;
          } else if (
            (input.railcard === '16-25 Railcard' || input.railcard === '26-30 Railcard') &&
            clampedRailFares.some((f) => !f.includesTravelcard)
          ) {
            reason = `${input.railcard} enforces a £12.00 weekday peak minimum fare, which is higher than the £${adultDaily.toFixed(2)} adult fare.`;
          } else if (
            (input.railcard === '16-25 Railcard' || input.railcard === '26-30 Railcard') &&
            clampedRailFares.some((f) => f.includesTravelcard)
          ) {
            reason = `${input.railcard} enforces a £23.60 Anytime Travelcard minimum fare, which is higher than the £${adultDaily.toFixed(2)} adult fare.`;
          } else {
            reason = `The standard adult/PAYG fare (£${adultPrice.toFixed(2)}) is cheaper than the ${input.railcard} ticket (£${railcardPrice.toFixed(2)}) on this journey.`;
          }
          railcardAdvice = {
            mode: 'cheaper-without',
            railcard: input.railcard,
            adultPrice,
            railcardPrice,
            savingWithout,
            savingWithoutPerDay,
            adultDaily,
            railcardDaily,
            reason,
          };
        } else if (annualCost > 0 && savingPerDay > 0) {
          railcardBreakeven = {
            railcard: input.railcard,
            annualCost,
            savingPerDay,
            savingPerWeek,
            tripsToPayBack: Math.ceil(annualCost / savingPerDay),
            baselineWeekly: adultPrice,
            discountedWeekly: railcardPrice,
          };
          railcardAdvice = {
            mode: 'saving',
            ...railcardBreakeven,
          };
        }
      }
    } else {
      const netRcObj = RAILCARDS.find((r) => r.id === 'Network Railcard');
      const annualCost = netRcObj?.annualCost ?? 35;
      if (annualCost > 0) {
        const netRcEval = evaluateJourney(
          { ...input, railcard: 'Network Railcard' },
          { skipNearbyTip: true, skipBreakeven: true, skipOpenReturnTip: true, includePricedFares: false, month: effectiveMonth }
        );
        if (netRcEval.winner && netRcEval.winner.weekly != null && netRcEval.winner.weekly < winner.weekly) {
          const currentPrice = winner.weekly;
          const railcardPrice = netRcEval.winner.weekly;
          const savingWeekly = round2(currentPrice - railcardPrice);
          const savingPerDay = round2(savingWeekly / days);
          if (savingPerDay > 0) {
            railcardAdvice = {
              mode: 'suggest',
              suggestedRailcard: 'Network Railcard',
              annualCost,
              railcardPrice,
              currentPrice,
              railcardDaily: netRcEval.winner.daily,
              currentDaily: winner.daily,
              savingPerDay,
              savingWeekly,
              tripsToPayBack: Math.ceil(annualCost / savingPerDay),
            };
          }
        }
      }
    }
  }

  // ---------- Nearby Tube Saving Tip ----------
  const hasExplicitMaxWalk = opts.maxWalkMin !== undefined || requestedInput.maxWalkMin !== undefined;
  const maxWalkMin = hasExplicitMaxWalk
    ? clampWalkMinutes(opts.maxWalkMin ?? requestedInput.maxWalkMin, DEFAULT_MAX_WALK_MIN)
    : DEFAULT_MAX_WALK_MIN;
  let nearbyTubeTip = null;
  if (
    !opts.skipNearbyTip &&
    !(hasExplicitMaxWalk && maxWalkMin === 0) &&
    !walkingEgg &&
    !sameStation &&
    route !== 'MISMATCH' &&
    winner
  ) {
    for (const { which, stn } of [
      { which: 'from', stn: fromStn },
      { which: 'to', stn: toStn },
    ]) {
      const nt = stn.isNr ? stn.nearestTube : null;
      if (!nt || !(nt.distM > 0)) continue;
      if (hasExplicitMaxWalk) {
        if (nt.walkMin != null && nt.walkMin > maxWalkMin) continue;
      } else if (nt.distM > 1200) {
        continue;
      }
      const calcZone = mapZoneToCalcZone(nt.zone);
      if (!calcZone) continue;
      const tflKey = which === 'from' ? 'fromTflName' : 'toTflName';
      const tubeEval = evaluateJourney(
        { ...input, [which]: calcZone, [tflKey]: nt.name },
        { skipNearbyTip: true, skipBreakeven: true, skipOpenReturnTip: true, includePricedFares: false, month: effectiveMonth }
      );
      if (!tubeEval.winner || tubeEval.winner.weekly == null) continue;
      const saving = round2(winner.weekly - tubeEval.winner.weekly);
      if (saving > 0 && (!nearbyTubeTip || saving > nearbyTubeTip.saving)) {
        nearbyTubeTip = {
          tubeName: nt.name,
          tubeZone: nt.zone,
          calcZone,
          fromTflName: which === 'from' ? nt.name : (input.fromTflName ?? null),
          toTflName: which === 'to' ? nt.name : (input.toTflName ?? null),
          distM: nt.distM,
          walkMin: nt.walkMin,
          saving,
          tubeTotal: tubeEval.winner.weekly,
          nrTotal: winner.weekly,
          which,
          provenance: tubeEval.provenance,
        };
      }
    }
  }

  // ---------- Open return across two days (TICK-P09-10) ----------
  // Singles on two or more days: if the trip is out one day and back another, one open return can cover both
  let openReturnTip = null;
  if (
    !opts.skipOpenReturnTip &&
    input.journeyType === 'Single (One-Way)' &&
    days >= 2 &&
    winner?.daily != null &&
    !sameStation &&
    !walkingEgg &&
    route !== 'MISMATCH'
  ) {
    try {
      const open = evaluateJourney(
        { ...input, journeyType: 'Open Return (1 Month)', daysLabel: '1 day' },
        { skipNearbyTip: true, skipBreakeven: true, skipOpenReturnTip: true, includePricedFares: false, month: effectiveMonth }
      );
      const best = open.winner;
      const twoSingles = round2(winner.daily * 2);
      // A return estimated as two singles never saves anything, so only real open return fares count
      if (best?.daily != null && !best.fare?.isEstimatedOpenReturn && twoSingles - best.daily >= 0.1) {
        openReturnTip = {
          price: best.daily,
          twoSingles,
          saving: round2(twoSingles - best.daily),
          ticket: best.fare?.ticketType || best.shortLabel || 'Open return',
          operator: best.fare?.operator || null,
        };
      }
    } catch {
      openReturnTip = null;
    }
  }

  // ---------- Intra-London Comparison & Honest Provenance ----------
  const intraLondonComparison = isPureTube && !sameStation && !walkingEgg && effectiveCrossStation ? (() => {
    const zp = effectiveCrossStation.zonePair;
    const m = /(\d)$/.exec(String(effectiveCrossStation.zone || effectiveCrossStation.name || ''));
    const hiZone = zp?.hi ?? (m ? Math.min(6, Math.max(1, Number(m[1]))) : 6);
    const tc = TFL_DAY_TRAVELCARDS[Math.min(6, Math.max(4, hiZone))] || TFL_DAY_TRAVELCARDS[6];
    const isPeakWin = input.travelWindow === 'Weekday Peak';
    const isOysterOff = isOysterDiscountRailcard(input.railcard) && !isPeakWin;
    const s = isOysterOff ? effectiveCrossStation.tubeYouthOffPeakSingle : isPeakWin ? effectiveCrossStation.tubePeakSingle : effectiveCrossStation.tubeOffPeakSingle;
    const ok = s != null && Number.isFinite(s);
    const dc = TFL_DAILY_CAPS_BY_ZONE[hiZone];
    return {
      mode: effectiveCrossStation.isNr && !effectiveCrossStation.isTflRail ? 'nr-mixed' : effectiveCrossStation.isNr ? 'nr-tfl' : 'tfl',
      zoneLabel: zp?.label || effectiveCrossStation.zone || effectiveCrossStation.name,
      hiZone, viaZone1: zp ? zp.viaZone1 : true,
      single: ok ? round2(s) : null, returnPayg: ok ? round2(s * 2) : null,
      dailyCap: opt4.dailyCap ?? (isOysterOff ? dc?.railcardOffPeak : dc?.peak) ?? null,
      weeklyCap: opt4.weeklyCap ?? effectiveCrossStation.paygWeeklyCap ?? null,
      weeklyCapInclZone1: TFL_WEEKLY_CAPS_BY_ZONE[hiZone] ?? effectiveCrossStation.paygWeeklyCap ?? null,
      weeklyCapExclZone1: TFL_WEEKLY_CAPS_EXCL_ZONE1[hiZone] ?? null,
      dayTravelcardZ16: isPeakWin ? tc.anytime : tc.offPeak,
      provenance: ok ? (effectiveCrossStation.provenance || FARE_PROVENANCE.ZONE_ESTIMATE) : FARE_PROVENANCE.CHECK_CONTACTLESS,
    };
  })() : null;

  const provenance = walkingEgg || sameStation
    ? FARE_PROVENANCE.VERIFIED
    : winner?.provenance ||
      (route === 'MISMATCH' || validOptions.length === 0
        ? FARE_PROVENANCE.CHECK_CONTACTLESS
        : FARE_PROVENANCE.ZONE_ESTIMATE);

  let cachedPricedFares = null;
  const includePricedFares = opts.includePricedFares !== false;
  const result = {
    input: requestedInput,
    openReturnTip,
    pricedAs: input.travelWindow !== requestedInput.travelWindow ? input.travelWindow : null,
    month: effectiveMonth,
    fromStn,
    toStn,
    route,
    days,
    lowOrder,
    highOrder,
    outerStation: capStation,
    londonAddon,
    zonePayg,
    sameStation,
    walkingEgg,
    maxWalkMin,
    provenance,
    intraLondonComparison,
    nearbyTubeTip,
    nearbyAlternatives: opts.nearbyAlternatives ?? null,
    seasonComparison,
    railcardBreakeven,
    railcardAdvice,
    singleLegWarning,
    singleLegNote,
    options,
    winner,
    digitalAlternative,
    startsAtLu,
    endsAtLu,
    ticketFormat,
    digitalOnly,
    avoidShortStart,
    stepFree,
    savingsVsDirect,
    verdict,
    practicalNote,
    rules,
    links,
    corridor: {
      route: corridorRoute,
      stations: corridorStations,
      lowOrder,
      highOrder,
      oysterLastOrder: corridorMeta.oysterLastOrder,
      contactlessLastOrder: corridorMeta.contactlessLastOrder,
      shortStartOverhang,
    },
  };
  if (includePricedFares) {
    Object.defineProperty(result, 'pricedFares', {
      enumerable: true,
      configurable: true,
      get() {
        if (!cachedPricedFares) cachedPricedFares = FARES_DB.map(priceFareRow);
        return cachedPricedFares;
      },
    });
  }
  return result;
}

/** Computes 1-to-5 days weekly spend curve for Direct Rail vs Contactless PAYG (and Short-Start/Split if active) */
export function calcWeeklyCurve(input, opts = {}) {
  const labels = ['1d', '2d', '3d', '4d', '5d'];
  const evals = [1, 2, 3, 4, 5].map((d) =>
    evaluateJourney(
      { ...input, daysLabel: d === 5 ? '5+ days' : d === 1 ? '1 day' : `${d} days` },
      { ...opts, skipNearbyTip: true, skipBreakeven: true, skipOpenReturnTip: true, includePricedFares: false }
    )
  );

  const direct = evals.map((e) => e.options[0].weekly);
  const split = evals.map((e) => e.options[1].weekly);
  const travelcard = evals.map((e) => e.options[2].weekly);
  const contactless = evals.map((e) => e.options[3].weekly);

  // Pick the 2 most informative series for a clean 2-series chart (never a rainbow of 4 overlapping lines!)
  const baseEval = evals[0];
  const winnerId = baseEval.winner?.id;
  const capValue =
    !ROUTE_META[baseEval.route]?.through && baseEval.outerStation.contactlessValid ? baseEval.outerStation.paygWeeklyCap : null;

  // Compare Contactless PAYG (which curves flat at weekly cap) vs Best Paper/Rail ticket (linear)
  const paperSeriesId =
    winnerId === 'split'
      ? 'split'
      : winnerId === 'travelcard'
        ? 'travelcard'
        : direct[0] != null
          ? 'direct'
          : split[0] != null
            ? 'split'
            : travelcard[0] != null
              ? 'travelcard'
              : null;

  const paperMap = {
    direct: { name: 'Direct Rail', values: direct },
    split: { name: baseEval.options[1].shortLabel, values: split },
    travelcard: { name: 'Day Travelcard', values: travelcard },
  };

  const series = [];
  if (contactless.every((v) => v != null)) {
    series.push({ name: 'Contactless PAYG', values: contactless });
  }
  if (paperSeriesId && paperMap[paperSeriesId].values.every((v) => v != null)) {
    series.push(paperMap[paperSeriesId]);
  }

  const londonEnd =
    baseEval.fromStn.order === 1
      ? baseEval.fromStn
      : baseEval.toStn.order === 1
        ? baseEval.toStn
        : null;
  const seasonData =
    baseEval.lowOrder === 1 && baseEval.highOrder > 1 && input.journeyType !== 'Single (One-Way)'
      ? resolveSeasonData(baseEval.outerStation, londonEnd)
      : null;
  const sevenDaySeason = seasonData ? seasonData.sevenDay : null;
  const flexiPerDay = seasonData ? round2(seasonData.flexi8 / 8) : null;
  const flexiWeekly = seasonData ? [1, 2, 3, 4, 5].map((d) => round2(flexiPerDay * d)) : null;
  const sevenDaySeries = seasonData ? [1, 2, 3, 4, 5].map(() => seasonData.sevenDay) : null;

  return { labels, series, capValue, sevenDaySeason, flexiPerDay, flexiWeekly, sevenDaySeries };
}

/** Lazy adapter: pairs evaluateJourney() with nearby-stations.js without adding boot weight. */
export async function evaluateWithNearbyAsync(req, opts = {}) {
  const base = evaluateJourney(req, opts);
  const maxWalkMin = clampWalkMinutes(opts.maxWalkMin ?? req.maxWalkMin, DEFAULT_MAX_WALK_MIN);
  if (!maxWalkMin || base.sameStation || base.walkingEgg || base.route === 'MISMATCH' || !base.winner) {
    return { ...base, nearbyAlternatives: null };
  }
  const [{ findNearbyStations }, tfl] = await Promise.all([import('./nearby-stations.js'), import('./tfl-lookup.js')]);
  await tfl.ensureTflZonesLoaded();
  const ep = (id, name) => (name && tfl.getTflStationByName(name)) || tfl.getTflStationByName(String(id || '').replace(/^NR:/, ''));
  const nearbyAlternatives = findNearbyStations({
    origin: ep(req.from, req.fromTflName), dest: ep(req.to, req.toTflName),
    stations: tfl.getTflStations(), maxWalkMin, stepFreeMode: Boolean(opts.stepFreeMode ?? req.stepFree),
    evaluateFare: ({ which, candidate, fromTflName, toTflName }) => {
      const b = base.winner?.daily;
      if (b == null || !Number.isFinite(b)) return null;
      if (which === 'directWalk') return { savingPerDay: b, baseFare: b, altFare: 0, provenance: FARE_PROVENANCE.VERIFIED };
      if (!candidate) return null;
      const z = mapZoneToCalcZone(candidate.zone);
      if (!z) return null;
      const side = which === 'walkStart' ? 'from' : 'to';
      const altId = candidate.isNr && !candidate.isTube && !candidate.isEl ? `NR:${candidate.name}` : z;
      const alt = evaluateJourney(
        { ...req, [side]: altId, fromTflName: fromTflName || req.fromTflName, toTflName: toTflName || req.toTflName },
        { skipNearbyTip: true, skipBreakeven: true, skipOpenReturnTip: true, includePricedFares: false, month: base.month }
      );
      return alt.winner?.daily == null ? null : { savingPerDay: round2(b - alt.winner.daily), baseFare: b, altFare: alt.winner.daily, provenance: alt.provenance };
    },
  });
  return { ...base, nearbyAlternatives };
}

/** Lazy bridge to cross-corridor.js (keeps graph/pathfinder off boot). */
export async function composeCrossCorridorAsync(req, opts = {}) {
  const { composeCrossCorridorJourney } = await import('./cross-corridor.js');
  return composeCrossCorridorJourney(resolveStation(req.from), resolveStation(req.to), req, opts);
}
