import {
  STATIONS,
  STATION_BY_NAME,
  FARES_DB,
  HUB_PAYG_BY_PAIR,
  RAILCARDS,
  SEASON_FARE_BY_STATION,
  ROUTE_META,
  THAMESLINK_CORE_NR,
  TERMINUS_ACCESSIBILITY,
  stationRoutes,
} from './data.js?v=6';
import { resolveStation, mapZoneToCalcZone } from './tfl-lookup.js?v=5';

export function isYouthRailcard(railcard) {
  return railcard === '16-25 Railcard' || railcard === '26-30 Railcard' || railcard === '16-17 Saver';
}

export function isOysterDiscountRailcard(railcard) {
  return isYouthRailcard(railcard) || railcard === 'Senior Railcard' || railcard === 'Disabled Persons Railcard';
}

/** Exact Google Sheets FLOOR(x, 0.05) without IEEE 754 drift */
export function floorTo5p(value) {
  const scaled = Math.round((value / 0.05) * 1e6) / 1e6;
  return Math.round(Math.floor(scaled) * 5) / 100;
}

export function round2(value) {
  return Math.round(value * 100) / 100;
}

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
  switch (selectedWindow) {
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

export function calcEffectiveFare(fare, { railcard, travelWindow, journeyType, month }) {
  const isSingle = journeyType === 'Single (One-Way)';
  const usesExplicitSingle = isSingle && fare.singleFare != null;
  const singleLegWarning = isSingle && !usesExplicitSingle && !fare.isSingleLegPriced;
  const base = isSingle
    ? usesExplicitSingle
      ? round2(fare.singleFare)
      : round2(fare.baseAdultFare * 0.5)
    : round2(fare.baseAdultFare);
  const rawDisc = floorTo5p(base * 0.666);
  const halfDisc = floorTo5p(base * 0.5);
  const effectiveMonth = month ?? new Date().getMonth() + 1;

  const out = (price, note, clamped, discounted) => ({
    price,
    note,
    clamped,
    discounted,
    singleLegWarning,
    usesExplicitSingle,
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

export function calcLondonAddon({ londonZones, lowOrder, railcard, travelWindow }) {
  if (londonZones === 'None (Terminus only)' || lowOrder === 0) return 0;
  const isOysterOffPeak = isOysterDiscountRailcard(railcard) && travelWindow !== 'Weekday Peak';
  if (londonZones === 'Light (1-2 Tube/Bus trips)') {
    if (isOysterOffPeak) return 4.0;
    return travelWindow === 'Weekday Peak' ? 6.2 : 6.0;
  }
  if (londonZones === 'Zone 1-2 only') {
    const z12 = STATION_BY_NAME.get('TfL Zone 2');
    if (isOysterOffPeak) return z12?.paygYouthOffPeakDailyCap ?? 5.9;
    return travelWindow === 'Weekday Peak'
      ? (z12?.paygDailyPeakCap ?? 8.9)
      : (z12?.paygDailyOffPeakCap ?? 8.9);
  }
  // Heavy (3+ trips / Daily Cap)
  return isOysterOffPeak ? 5.9 : 8.9;
}

export function calcZonePayg(crossStation, { railcard, travelWindow, journeyType }) {
  const peak = crossStation?.tubePeakSingle ?? 3.6;
  const offPeak = crossStation?.tubeOffPeakSingle ?? 3.1;
  const youthOffPeak = crossStation?.tubeYouthOffPeakSingle ?? 2.05;
  const isOysterOffPeak = isOysterDiscountRailcard(railcard) && travelWindow !== 'Weekday Peak';
  const single = isOysterOffPeak ? youthOffPeak : travelWindow === 'Weekday Peak' ? peak : offPeak;
  return round2(single * (journeyType === 'Single (One-Way)' ? 1 : 2));
}

function railcardBrParam(railcard) {
  const rc = RAILCARDS.find((r) => r.id === railcard);
  return rc && rc.brCode ? `&rlc=${rc.brCode}` : '';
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
 * the MML <-> BML Thameslink through route (TL), and Victoria / London Bridge falling back to a Zone 1 trip
 * when paired with a WCML/ECML station.
 */
export function resolveJourneyStations(fromRaw, toRaw) {
  let fromStn = fromRaw;
  let toStn = toRaw;

  const asCoreTerminus = (nrStn, other) => {
    if (!nrStn?.isNr || !THAMESLINK_CORE_NR.has(nrStn.name)) return null;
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
  if (common) route = common;
  else if (fromStn.route === 'CROSS') route = toStn.route;
  else if (toStn.route === 'CROSS') route = fromStn.route;
  else if (
    fromStn.order >= 2 &&
    toStn.order >= 2 &&
    ((fromStn.route === 'MML' && toStn.route === 'BML') || (fromStn.route === 'BML' && toStn.route === 'MML'))
  ) {
    route = 'TL';
  } else {
    // London Victoria / London Bridge / London Waterloo paired with a station on another line: treat as a TfL Zone 1 cross-London trip
    const fb = (stn) => (stn.crossFallback ? STATION_BY_NAME.get(stn.crossFallback) : null);
    if (fb(fromStn) && fromStn.order === 1) {
      fromStn = fb(fromStn);
      route = toStn.route;
    } else if (fb(toStn) && toStn.order === 1) {
      toStn = fb(toStn);
      route = fromStn.route;
    }
  }
  return { fromStn, toStn, route };
}

export function evaluateJourney(input, opts = {}) {
  const fromRaw = resolveStation(input.from);
  const toRaw = resolveStation(input.to);
  if (!fromRaw || !toRaw) {
    throw new Error(`Invalid station selection: ${input.from} -> ${input.to}`);
  }
  const { fromStn, toStn, route } = resolveJourneyStations(fromRaw, toRaw);
  const routeMeta = ROUTE_META[route] || null;
  const isThroughTl = route === 'TL';

  const days = parseDays(input.daysLabel);
  const lowOrder = Math.min(fromStn.order, toStn.order);
  const highOrder = Math.max(fromStn.order, toStn.order);
  const outerStation = fromStn.order >= toStn.order ? fromStn : toStn;
  const bothFastToc = fromStn.fastTocStops && toStn.fastTocStops;
  const sameStation = (fromStn.id || fromStn.name) === (toStn.id || toStn.name);
  const bothCross = fromStn.route === 'CROSS' && toStn.route === 'CROSS';
  const crossStation = fromStn.route === 'CROSS' ? fromStn : toStn.route === 'CROSS' ? toStn : null;

  // London end validity: BML fares are priced per London station (Victoria vs the Thameslink core), and MML
  // 'London Thameslink' fares are valid to every Thameslink core station. WCML/ECML keep their shared-terminal rules.
  const queryLondon = fromStn.order === 1 ? fromStn : toStn.order === 1 ? toStn : null;
  const fareLondonName = (f) => {
    const o = STATION_BY_NAME.get(f.origin);
    return o && o.order === 1 ? f.origin : f.destination;
  };
  const londonEndOk = (f) => {
    if (!queryLondon || (route !== 'BML' && route !== 'MML')) return true;
    const fareLondon = STATION_BY_NAME.get(fareLondonName(f));
    if (!fareLondon || fareLondon.order !== 1) return true;
    if (fareLondon.name === queryLondon.name) return true;
    return Boolean(fareLondon.thameslinkCore && queryLondon.thameslinkCore);
  };
  // TL through fares are matched on the exact station pair (orders belong to different lines)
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
  const effectiveCrossStation = bothCross
    ? fromStn.tubePeakSingle >= toStn.tubePeakSingle
      ? fromStn
      : toStn
    : crossStation;

  const zonePayg = calcZonePayg(effectiveCrossStation, {
    railcard: input.railcard,
    travelWindow: input.travelWindow,
    journeyType: input.journeyType,
  });

  const isZone = lowOrder === 0;
  const isPureTube = bothCross || (isZone && highOrder === 1);
  // TfL Zone 2 and TfL Zone 2/3 share the exact Zones 1-2 cross-London fare rows in Fares_DB;
  // Zones 1-2 Tube/DLR (NLC 0790, stored with origin 'TfL Zone 2') covers Zone 1, Zone 2 and Zone 2/3 boundary stations.
  // NR:Putney also matches those verified TfL Zone 2/3 +VIA LONDON paper rows.
  const crossMatchesFareOrigin = (fare) => {
    if (!crossStation) return true;
    if (crossStation.isNr) {
      return crossStation.name === 'Putney' && fare.origin === 'TfL Zone 2/3';
    }
    return (
      fare.origin === crossStation.name ||
      (crossStation.name === 'TfL Zone 2' && fare.origin === 'TfL Zone 2/3') ||
      (fare.origin === 'TfL Zone 2' &&
        (crossStation.name === 'TfL Zone 1' || crossStation.name === 'TfL Zone 2/3'))
    );
  };

  const effectiveMonth = opts.month ?? input.month ?? new Date().getMonth() + 1;

  // Pre-compute effective prices for all fares in FARES_DB
  const pricedFares = FARES_DB.map((f) => {
    const eff = calcEffectiveFare(f, { ...input, month: effectiveMonth });
    return {
      ...f,
      effectivePrice: eff.price,
      effectiveNote: eff.note,
      clamped: eff.clamped,
      discounted: eff.discounted,
      singleLegWarning: eff.singleLegWarning,
      usesExplicitSingle: eff.usesExplicitSingle,
    };
  });

  const formatNote = (fare) =>
    input.railcard === 'None' ? fare.notes : `${fare.effectiveNote} • ${fare.notes}`;

  // ---------- Option 1: Direct Rail ----------
  const isUnverifiedNrDirect = Boolean(
    crossStation?.isNr && crossStation.name !== 'Putney' && !isPureTube && route !== 'MISMATCH' && !sameStation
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
  };

  const ticketFormat = input.ticketFormat || (input.digitalOnly ? 'digital' : 'all');
  const digitalOnly = ticketFormat === 'digital';
  const avoidShortStart = Boolean(input.avoidShortStart);
  const stepFree = Boolean(input.stepFree);

  if (route !== 'MISMATCH' && !sameStation && !isPureTube) {
    const candidates1 = pricedFares
      .filter(
        (f) =>
          f.route === route &&
          (isThroughTl
            ? pairMatch(f)
            : f.lowOrder === lowOrder && f.highOrder === highOrder && londonEndOk(f)) &&
          (lowOrder > 0 || crossMatchesFareOrigin(f)) &&
          !f.includesTravelcard &&
          (f.operator !== 'PAYG' || (lowOrder > 0 && ticketFormat !== 'paper' && ticketFormat !== 'eticket')) &&
          windowMatches(f.travelWindow, input.travelWindow) &&
          (f.operator !== 'Fast TOC Only' || bothFastToc)
      )
      .sort((a, b) => a.effectivePrice - b.effectivePrice);

    if (candidates1.length > 0) {
      const best = candidates1[0];
      const daily = round2(best.effectivePrice + londonAddon);
      opt1 = {
        ...opt1,
        ticket: best.ticketType + addonTag,
        route: `${crossStation ? crossStation.name : best.origin} - ${best.destination}`,
        operator: best.operator,
        daily,
        weekly: round2(daily * days),
        notes: formatNote(best),
        fare: best,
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
  };

  let railOnlyClampedFare = null;
  if (route !== 'MISMATCH' && !sameStation && !isPureTube && !isThroughTl) {
    if (isZone) {
      const candidates2 = pricedFares
        .filter(
          (f) =>
            f.route === route &&
            f.lowOrder === 1 &&
            (avoidShortStart ? f.highOrder === highOrder : f.highOrder >= highOrder) &&
            f.bojOutward &&
            f.bojReturn &&
            f.operator !== 'PAYG' &&
            !f.includesTravelcard &&
            windowMatches(f.travelWindow, input.travelWindow) &&
            (f.operator !== 'Fast TOC Only' || bothFastToc)
        )
        .sort((a, b) => a.effectivePrice - b.effectivePrice);

      const candidates2Short =
        avoidShortStart || ticketFormat === 'digital' || ticketFormat === 'eticket'
          ? []
          : pricedFares
            .filter(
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
            )
            .sort((a, b) => a.effectivePrice - b.effectivePrice);

      const bestSplit = candidates2[0] || null;
      if (bestSplit?.clamped) railOnlyClampedFare = bestSplit;
      const splitDaily = bestSplit ? round2(zonePayg + bestSplit.effectivePrice) : null;
      const bestShort = candidates2Short[0] || null;
      const shortDaily = bestShort ? round2(bestShort.effectivePrice) : null;

      if (bestShort && (splitDaily == null || shortDaily < splitDaily)) {
        opt2 = {
          ...opt2,
          label: '2. Start / Finish Short',
          shortLabel: 'Start / Finish Short',
          ticket: bestShort.ticketType,
          route: `${crossStation.name} - ${bestShort.destination}`,
          operator: bestShort.operator,
          daily: shortDaily,
          weekly: round2(shortDaily * days),
          notes: `Start/finish short via ${bestShort.destination} • ${formatNote(bestShort)}`,
          fare: bestShort,
        };
      } else if (bestSplit) {
        const isMixedNr = Boolean(crossStation.isNr && !crossStation.isTflRail);
        opt2 = {
          ...opt2,
          ticket: `${crossStation.name} PAYG (£${zonePayg.toFixed(2)}) + ${bestSplit.ticketType}`,
          route: `${crossStation.crs}–${
            route === 'BML' || route === 'MML'
              ? STATION_BY_NAME.get(fareLondonName(bestSplit))?.crs || routeMeta.terminusCrs
              : routeMeta?.terminusCrs || 'EUS'
          } + ${bestSplit.origin} - ${bestSplit.destination}`,
          operator: `${isMixedNr ? 'NR+Tube PAYG' : 'TfL PAYG'} + ${bestSplit.operator}`,
          daily: splitDaily,
          weekly: round2(splitDaily * days),
          notes: `Split via ${crossStation.name} ${isMixedNr ? 'NR+Tube mixed-mode' : 'Tube'} + ${formatNote(bestSplit)}`,
          fare: bestSplit,
        };
      }
    } else if (avoidShortStart) {
      opt2 = { ...opt2, ticket: 'Disabled (direct tickets only)' };
    } else {
      const candidates2 = pricedFares
        .filter(
          (f) =>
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
            (f.operator !== 'Fast TOC Only' || bothFastToc)
        )
        .sort((a, b) => a.effectivePrice - b.effectivePrice);

      if (candidates2.length > 0) {
        const best = candidates2[0];
        const daily = round2(best.effectivePrice + londonAddon);
        opt2 = {
          ...opt2,
          ticket: best.ticketType + addonTag,
          route: `${best.origin} - ${best.destination}`,
          operator: best.operator,
          daily,
          weekly: round2(daily * days),
          notes: formatNote(best),
          fare: best,
        };
      }
    }
  }

  // ---------- Option 3: Day Travelcard (Z1–6) ----------
  const travelcardInapplicable =
    isPureTube ||
    isThroughTl ||
    (input.londonZones === 'None (Terminus only)' && lowOrder > 0) ||
    input.journeyType === 'Single (One-Way)';

  let opt3 = {
    id: 'travelcard',
    label: '3. Day Travelcard (Z1–6)',
    shortLabel: 'Day Travelcard',
    ticket: travelcardInapplicable
      ? isPureTube
        ? 'Use Contactless / Oyster PAYG cap'
        : isThroughTl
          ? 'Not applicable (cross-London through journey)'
          : 'Not applicable (Return/Z1–6 only)'
      : route === 'MISMATCH'
        ? '—'
        : 'No Travelcard in DB',
    route: '',
    operator: '',
    daily: null,
    weekly: null,
    notes: !travelcardInapplicable && isZone ? `Covers ${crossStation.name} + all Zones 1-6 + Rail.` : '',
    fare: null,
  };

  if (!travelcardInapplicable && route !== 'MISMATCH' && !sameStation) {
    const candidates3 = pricedFares
      .filter(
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
      )
      .sort((a, b) => a.effectivePrice - b.effectivePrice);

    if (candidates3.length > 0) {
      const best = candidates3[0];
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
      };
    }
  }

  // ---------- Option 4: Contactless / Oyster Cap ----------
  // TL: capping across the Thameslink core is not modelled; validity follows the non-contactless end if any
  const capStation = isPureTube
    ? effectiveCrossStation
    : isThroughTl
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
  };

  if (isThroughTl && !sameStation && capStation.contactlessValid) {
    const tlPayg = pricedFares
      .filter((f) => f.route === 'TL' && pairMatch(f) && f.operator === 'PAYG' && windowMatches(f.travelWindow, input.travelWindow))
      .sort((a, b) => a.effectivePrice - b.effectivePrice);
    if (tlPayg.length > 0) {
      const daily = round2(tlPayg[0].effectivePrice + londonAddon);
      opt4 = {
        ...opt4,
        ticket: 'Contactless PAYG (uncapped through fare)',
        route: `${fromStn.name} - ${toStn.name}`,
        operator: 'Thameslink / Contactless',
        daily,
        weekly: round2(daily * days),
        dailyCap: null,
        weeklyCap: null,
        notes: `${tlPayg[0].notes}; cross-London Thameslink PAYG is not modelled against daily/weekly caps`,
      };
    } else {
      opt4 = { ...opt4, ticket: 'No PAYG through fare in DB' };
    }
  } else if (route !== 'MISMATCH' && !sameStation && capStation.contactlessValid) {
    const isYouthOffPeak = isYouthRailcard(input.railcard) && input.travelWindow !== 'Weekday Peak';
    const baseDailyCap =
      input.travelWindow === 'Weekday Peak' ? capStation.paygDailyPeakCap : capStation.paygDailyOffPeakCap;
    const oysterYouthCapApplies =
      (isPureTube || capStation.oysterValid) && isYouthOffPeak && Boolean(capStation.paygYouthOffPeakDailyCap);
    const dailyCap = oysterYouthCapApplies ? capStation.paygYouthOffPeakDailyCap : baseDailyCap;
    const weeklyCap = capStation.paygWeeklyCap;

    let daily;
    let hubPaygNote = '';
    if (isPureTube) {
      daily =
        input.londonZones === 'Heavy (3+ trips / Daily Cap)' && input.journeyType === 'Return (Same Day)'
          ? dailyCap
          : round2(Math.min(dailyCap, zonePayg));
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
      } else {
        const paygCandidates = !crossStation?.isNr
          ? pricedFares
              .filter(
                (f) =>
                  f.route === route &&
                  f.lowOrder === lowOrder &&
                  f.highOrder === highOrder &&
                  (lowOrder > 0 || crossMatchesFareOrigin(f)) &&
                  f.operator === 'PAYG' &&
                  windowMatches(f.travelWindow, input.travelWindow)
              )
              .sort((a, b) => a.effectivePrice - b.effectivePrice)
          : [];

        if (paygCandidates.length > 0) {
          daily = round2(Math.min(dailyCap, round2(paygCandidates[0].effectivePrice + londonAddon)));
        } else if (isZone) {
          // Estimate Zone 1 / Zone 3 or NR through-PAYG using outer station terminus PAYG + PAYG leg, capped at dailyCap
          const termPayg = pricedFares
            .filter(
              (f) =>
                f.route === route &&
                f.lowOrder === 1 &&
                f.highOrder === highOrder &&
                f.operator === 'PAYG' &&
                windowMatches(f.travelWindow, input.travelWindow)
            )
            .sort((a, b) => a.effectivePrice - b.effectivePrice);
          const estRaw = termPayg.length > 0 ? round2(termPayg[0].effectivePrice + zonePayg) : dailyCap;
          daily = round2(Math.min(dailyCap, estRaw));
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
        : input.journeyType === 'Single (One-Way)'
          ? 'Single'
          : 'Daily Cap';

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
      notes: hitsWeeklyCap
        ? `Hits Mon-Sun Weekly Cap (£${weeklyCap.toFixed(2)}) — saves £${capSaved.toFixed(2)} vs daily PAYG; no Railcard discount`
        : hubPaygNote
          ? hubPaygNote
          : isPureTube
            ? `${capStation.name} ${capStation.isNr && !capStation.isTflRail ? 'NR+Tube mixed' : 'TfL'} PAYG (daily cap £${dailyCap.toFixed(2)}, weekly cap £${weeklyCap.toFixed(2)}); 16–25/26–30 Oyster off-peak discount applies`
            : oysterYouthCapApplies
              ? `${capStation.name} Oyster with linked ${input.railcard} off-peak daily cap (£${dailyCap.toFixed(2)} vs £${baseDailyCap.toFixed(2)} adult); must link Railcard to Oyster at station`
              : 'Tap same card/device all week; no Railcard discount on Contactless',
    };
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
    verdict = 'No fares in database for this station pair.';
    practicalNote = 'Use the BR Fares verification link to inspect live National Rail fares for this exact pair.';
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

    // Practical note matching Calculator!C20 with dynamic London Zone guidance
    if (isPureTube) {
      const modeLabel =
        effectiveCrossStation.isNr && !effectiveCrossStation.isTflRail
          ? 'NR+Tube mixed-mode PAYG'
          : 'TfL Underground PAYG';
      practicalNote = `${effectiveCrossStation.name} ${modeLabel}: £${effectiveCrossStation.tubeOffPeakSingle.toFixed(
        2
      )} off-peak / £${effectiveCrossStation.tubePeakSingle.toFixed(
        2
      )} peak single (£${effectiveCrossStation.tubeYouthOffPeakSingle.toFixed(
        2
      )} with 16–25 or 26–30 linked Oyster). Capped at £${effectiveCrossStation.paygDailyPeakCap.toFixed(
        2
      )}/day and £${effectiveCrossStation.paygWeeklyCap.toFixed(2)} Mon–Sun.`;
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
              ).toFixed(2)} extra for both Tube/DLR legs (vs £${zonePayg.toFixed(2)} tapping).`
            : '';
        practicalNote = `Zones 1–2 Tube/DLR through-ticket (NLC 0790) wins: includes one single Underground/DLR journey in Zones 1–2 in each direction (not unlimited travel like a Travelcard or Contactless daily cap).${clampedUpgrade} ${crossStation.name} ${modeLabel} alone is £${crossStation.tubeOffPeakSingle.toFixed(
          2
        )} off-peak / £${crossStation.tubePeakSingle.toFixed(2)} peak each way.`;
      } else {
        practicalNote = `${crossStation.name} tip: ${modeLabel} to ${
          route === 'WCML' || route === 'ECML' ? 'Euston/KGX' : routeMeta?.defaultTerminal || 'the London terminal'
        } is £${crossStation.tubeOffPeakSingle.toFixed(
          2
        )} off-peak / £${crossStation.tubePeakSingle.toFixed(
          2
        )} peak (£${crossStation.tubeYouthOffPeakSingle.toFixed(
          2
        )} with 16–25 or 26–30 Oyster). For Return trips, a Zones 1–6 Day Travelcard from ${
          outerStation.name
        } also covers ${crossStation.name}.`;
      }
    } else if (winner.id === 'contactless' && opt4.hitsWeeklyCap) {
      practicalNote =
        'Contactless Mon–Sun Weekly Capping wins. Use the exact same contactless card or device for every journey Monday to Sunday.';
    } else if (winner.id === 'split' && (opt1.weekly == null || opt2.weekly < opt1.weekly)) {
      practicalNote = `Start/Finish Short wins. Permitted under NRCoT 16.2 (MKC LNR Super Off-Peak KM/MK has no exclusion). NRCoT 16.1 allows unlimited breaks within validity. Gatelines at ${outerStation.name} may require a manual staff check.`;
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
  const shortStartWins =
    winner?.id === 'split' &&
    ((!isZone && (opt1.weekly == null || opt2.weekly < opt1.weekly)) ||
      (isZone && opt2.route.includes('Milton Keynes') && outerStation.name !== 'Milton Keynes Central'));

  if (shortStartWins) {
    rules.push({
      code: 'NRCoT 16.2',
      title: 'Start or finish short',
      body: "Unless excluded by a specific ticket's terms & conditions, you may start, or break and resume, a journey (in either direction on a return) at any intermediate station. MKC–EUS LNR Super Off-Peak (OPR / KM / MK) has no exclusion.",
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
      body: '£30/yr. 50% off Standard Anytime, Off-Peak, Advance, and Season tickets with no minimum fare.',
    });
  }

  // ---------- Verification Links ----------
  const rlcParam = railcardBrParam(input.railcard);
  const origCode = fromStn.brFaresCode || fromStn.crs;
  const destCode = toStn.brFaresCode || toStn.crs;
  const links = [
    {
      label: `BR Fares: ${fromStn.crs} → ${toStn.crs}`,
      detail: `${fromStn.name} to ${toStn.name} (${input.railcard})`,
      url: `https://www.brfares.com/!fares?orig=${origCode}&dest=${destCode}${rlcParam}&expert=on`,
    },
    (() => {
      const bm = (ROUTE_META[route] || ROUTE_META.WCML).benchmark;
      const detail =
        route === 'ECML'
          ? `BR Fares Thameslink / Great Northern (${input.railcard})`
          : route === 'WCML' || !ROUTE_META[route]
            ? `BR Fares detail (${input.railcard})`
            : `BR Fares ${ROUTE_META[route].long} (${input.railcard})`;
      return { label: bm.label, detail, url: `https://www.brfares.com/${bm.path}${rlcParam}&expert=on${bm.suffix}` };
    })(),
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
          },
  ];

  // ---------- Corridor Visualization Data ----------
  const corridorRoute = ROUTE_META[route] ? route : 'WCML';
  const corridorMeta = ROUTE_META[corridorRoute];
  // Deduplicate order=1 terminals and show only the selected CROSS zone/NR node when active
  let corridorStations;
  if (route === 'CROSS' && (fromStn.isNr || toStn.isNr)) {
    corridorStations = sameStation ? [fromStn] : [fromStn, toStn];
  } else if (corridorRoute === 'TL') {
    // MML outer station -> St Pancras -> Thameslink core -> London Bridge -> BML outer station
    const mmlEnd = fromStn.route === 'MML' ? fromStn : toStn;
    const bmlEnd = fromStn.route === 'BML' ? fromStn : toStn;
    const mmlLeg = STATIONS.filter((s) => s.route === 'MML' && s.order <= mmlEnd.order).sort((a, b) => b.order - a.order);
    const bmlLeg = STATIONS.filter((s) => s.route === 'BML' && s.order >= 2 && s.order <= bmlEnd.order).sort(
      (a, b) => a.order - b.order
    );
    corridorStations = [
      ...mmlLeg,
      STATION_BY_NAME.get('London St Pancras'),
      STATION_BY_NAME.get('London Bridge'),
      ...bmlLeg,
    ];
    if (fromStn.route === 'BML') corridorStations.reverse();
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
    input.journeyType !== 'Single (One-Way)' &&
    winner &&
    winner.weekly != null
  ) {
    const seasonBase = SEASON_FARE_BY_STATION.get(outerStation.name);
    const londonEnd = fromStn.order === 1 ? fromStn : toStn.order === 1 ? toStn : null;
    const seasonData =
      seasonBase && seasonBase.thameslinkOnly && londonEnd?.thameslinkCore
        ? {
            ...seasonBase,
            ...seasonBase.thameslinkOnly,
            operator: 'Thameslink Only',
            notes: 'Point-to-point to London Thameslink stations; Thameslink trains only',
          }
        : seasonBase;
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
        includesLondonZones: londonAddon === 0,
        londonAddonWeekly,
        sevenDay,
        flexi,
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

  // ---------- Railcard Breakeven ----------
  let railcardBreakeven = null;
  if (
    !opts.skipBreakeven &&
    input.railcard !== 'None' &&
    !walkingEgg &&
    !sameStation &&
    route !== 'MISMATCH' &&
    winner &&
    winner.weekly != null
  ) {
    const rcObj = RAILCARDS.find((r) => r.id === input.railcard);
    const annualCost = rcObj?.annualCost ?? 0;
    if (annualCost > 0) {
      const noRcEval = evaluateJourney(
        { ...input, railcard: 'None' },
        { skipNearbyTip: true, skipBreakeven: true, month: effectiveMonth }
      );
      if (noRcEval.winner && noRcEval.winner.weekly != null) {
        const savingPerWeek = round2(noRcEval.winner.weekly - winner.weekly);
        const savingPerDay = round2(savingPerWeek / days);
        if (savingPerDay > 0) {
          railcardBreakeven = {
            railcard: input.railcard,
            annualCost,
            savingPerDay,
            savingPerWeek,
            tripsToPayBack: Math.ceil(annualCost / savingPerDay),
            baselineWeekly: noRcEval.winner.weekly,
            discountedWeekly: winner.weekly,
          };
        }
      }
    }
  }

  // ---------- Nearby Tube Saving Tip ----------
  let nearbyTubeTip = null;
  if (!opts.skipNearbyTip && !walkingEgg && !sameStation && route !== 'MISMATCH' && winner) {
    for (const { which, stn } of [
      { which: 'from', stn: fromStn },
      { which: 'to', stn: toStn },
    ]) {
      const nt = stn.isNr ? stn.nearestTube : null;
      if (!nt || !(nt.distM > 0 && nt.distM <= 1200)) continue;
      const calcZone = mapZoneToCalcZone(nt.zone);
      if (!calcZone) continue;
      const tubeEval = evaluateJourney({ ...input, [which]: calcZone }, { skipNearbyTip: true, skipBreakeven: true, month: effectiveMonth });
      if (!tubeEval.winner || tubeEval.winner.weekly == null) continue;
      const saving = round2(winner.weekly - tubeEval.winner.weekly);
      if (saving > 0 && (!nearbyTubeTip || saving > nearbyTubeTip.saving)) {
        nearbyTubeTip = {
          tubeName: nt.name,
          tubeZone: nt.zone,
          calcZone,
          distM: nt.distM,
          walkMin: nt.walkMin,
          saving,
          tubeTotal: tubeEval.winner.weekly,
          nrTotal: winner.weekly,
          which,
        };
      }
    }
  }

  return {
    input,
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
    nearbyTubeTip,
    seasonComparison,
    railcardBreakeven,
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
    pricedFares,
  };
}

/** Computes 1-to-5 days weekly spend curve for Direct Rail vs Contactless PAYG (and Short-Start/Split if active) */
export function calcWeeklyCurve(input) {
  const labels = ['1d', '2d', '3d', '4d', '5d'];
  const evals = [1, 2, 3, 4, 5].map((d) =>
    evaluateJourney(
      { ...input, daysLabel: d === 5 ? '5+ days' : d === 1 ? '1 day' : `${d} days` },
      { skipNearbyTip: true, skipBreakeven: true }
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
    baseEval.route !== 'TL' && baseEval.outerStation.contactlessValid ? baseEval.outerStation.paygWeeklyCap : null;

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

  const seasonData =
    baseEval.lowOrder === 1 && baseEval.highOrder > 1 && input.journeyType !== 'Single (One-Way)'
      ? SEASON_FARE_BY_STATION.get(baseEval.outerStation.name) || null
      : null;
  const sevenDaySeason = seasonData ? seasonData.sevenDay : null;
  const flexiPerDay = seasonData ? round2(seasonData.flexi8 / 8) : null;
  const flexiWeekly = seasonData ? [1, 2, 3, 4, 5].map((d) => round2(flexiPerDay * d)) : null;
  const sevenDaySeries = seasonData ? [1, 2, 3, 4, 5].map(() => seasonData.sevenDay) : null;

  return { labels, series, capValue, sevenDaySeason, flexiPerDay, flexiWeekly, sevenDaySeries };
}
