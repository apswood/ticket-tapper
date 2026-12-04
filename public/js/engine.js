import { STATIONS, FARES_DB, HUB_PAYG_BY_PAIR, RAILCARDS } from './data.js?v=5';
import { resolveStation, mapZoneToCalcZone } from './tfl-lookup.js?v=5';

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

export function calcEffectiveFare(fare, { railcard, travelWindow, journeyType }) {
  const mult = journeyMultiplier(journeyType);
  const base = round2(fare.baseAdultFare * mult);
  const rawDisc = floorTo5p(base * 0.666);

  if (railcard === 'None') {
    return { price: base, note: 'Standard Adult fare (no Railcard)', clamped: false, discounted: false };
  }

  if (railcard === 'Network Railcard') {
    if (!fare.networkRcEligible) {
      return { price: base, note: 'Network Railcard not eligible on this ticket', clamped: false, discounted: false };
    }
    if (travelWindow === 'Weekday Peak') {
      return {
        price: base,
        note: 'Network Railcard not valid before 10:00 Mon–Fri (full adult fare)',
        clamped: false,
        discounted: false,
      };
    }
    if (travelWindow === 'Weekend') {
      return {
        price: rawDisc,
        note: 'Network Railcard 33.4% discount (no min fare on weekends/BH)',
        clamped: false,
        discounted: true,
      };
    }
    if (rawDisc < 13) {
      return {
        price: 13.0,
        note: `Network Railcard £13.00 weekday min fare applied (raw discount: £${rawDisc.toFixed(2)})`,
        clamped: true,
        discounted: true,
      };
    }
    return {
      price: rawDisc,
      note: `Network Railcard 33.4% discount applied (£${rawDisc.toFixed(2)})`,
      clamped: false,
      discounted: true,
    };
  }

  if (railcard === '16-25 Railcard' || railcard === '26-30 Railcard') {
    if (!fare.y1625RcEligible) {
      return { price: base, note: `${railcard} not eligible on this ticket`, clamped: false, discounted: false };
    }
    if (fare.travelWindow === 'Anytime' && fare.includesTravelcard) {
      if (rawDisc < 23.6) {
        return {
          price: 23.6,
          note: `${railcard} £23.60 Anytime Travelcard min fare applied (raw discount: £${rawDisc.toFixed(2)})`,
          clamped: true,
          discounted: true,
        };
      }
      return {
        price: rawDisc,
        note: `${railcard} 33.4% discount applied (£${rawDisc.toFixed(2)})`,
        clamped: false,
        discounted: true,
      };
    }
    if (travelWindow === 'Weekday Peak') {
      if (fare.operator === 'PAYG') {
        return {
          price: base,
          note: 'No peak PAYG Railcard discount (paper/e-ticket only)',
          clamped: false,
          discounted: false,
        };
      }
      if (rawDisc < 12) {
        return {
          price: 12.0,
          note: `${railcard} £12.00 weekday peak min fare applied (raw discount: £${rawDisc.toFixed(2)})`,
          clamped: true,
          discounted: true,
        };
      }
      return {
        price: rawDisc,
        note: `${railcard} 33.4% discount applied (£${rawDisc.toFixed(2)})`,
        clamped: false,
        discounted: true,
      };
    }
    return {
      price: rawDisc,
      note: `${railcard} 33.4% discount applied (£${rawDisc.toFixed(2)})`,
      clamped: false,
      discounted: true,
    };
  }

  return { price: base, note: 'Standard Adult fare', clamped: false, discounted: false };
}

export function calcLondonAddon({ londonZones, lowOrder, railcard, travelWindow }) {
  if (londonZones === 'None (Terminus only)' || lowOrder === 0) return 0;
  const isYouthOffPeak =
    (railcard === '16-25 Railcard' || railcard === '26-30 Railcard') && travelWindow !== 'Weekday Peak';
  if (londonZones === 'Light (1-2 Tube/Bus trips)') {
    if (isYouthOffPeak) return 4.0;
    return travelWindow === 'Weekday Peak' ? 6.2 : 6.0;
  }
  // Heavy (3+ trips / Daily Cap)
  return isYouthOffPeak ? 5.9 : 8.9;
}

export function calcZonePayg(crossStation, { railcard, travelWindow, journeyType }) {
  const peak = crossStation?.tubePeakSingle ?? 3.6;
  const offPeak = crossStation?.tubeOffPeakSingle ?? 3.1;
  const youthOffPeak = crossStation?.tubeYouthOffPeakSingle ?? 2.05;
  const isYouthOffPeak =
    (railcard === '16-25 Railcard' || railcard === '26-30 Railcard') && travelWindow !== 'Weekday Peak';
  const single = isYouthOffPeak ? youthOffPeak : travelWindow === 'Weekday Peak' ? peak : offPeak;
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

export function evaluateJourney(input, opts = {}) {
  const fromStn = resolveStation(input.from);
  const toStn = resolveStation(input.to);
  if (!fromStn || !toStn) {
    throw new Error(`Invalid station selection: ${input.from} -> ${input.to}`);
  }

  const days = parseDays(input.daysLabel);
  const lowOrder = Math.min(fromStn.order, toStn.order);
  const highOrder = Math.max(fromStn.order, toStn.order);
  const outerStation = fromStn.order >= toStn.order ? fromStn : toStn;
  const bothFastToc = fromStn.fastTocStops && toStn.fastTocStops;
  const sameStation = (fromStn.id || fromStn.name) === (toStn.id || toStn.name);
  const bothCross = fromStn.route === 'CROSS' && toStn.route === 'CROSS';
  const crossStation = fromStn.route === 'CROSS' ? fromStn : toStn.route === 'CROSS' ? toStn : null;

  let route = 'MISMATCH';
  if (fromStn.route === toStn.route) route = fromStn.route;
  else if (fromStn.route === 'CROSS') route = toStn.route;
  else if (toStn.route === 'CROSS') route = fromStn.route;

  const londonAddon = calcLondonAddon({
    londonZones: input.londonZones,
    lowOrder,
    railcard: input.railcard,
    travelWindow: input.travelWindow,
  });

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
  // Zone 2 and Zone 2/3 share the exact Zones 1-2 cross-London fare rows in Fares_DB;
  // NR:Putney also matches those verified Zone 2/3 +VIA LONDON paper rows.
  const crossMatchesFareOrigin = (fare) => {
    if (!crossStation) return true;
    if (crossStation.isNr) {
      return crossStation.name === 'Putney' && fare.origin === 'Zone 2/3';
    }
    return (
      fare.origin === crossStation.name ||
      (crossStation.name === 'Zone 2' && fare.origin === 'Zone 2/3')
    );
  };

  // Pre-compute effective prices for all 69 fares
  const pricedFares = FARES_DB.map((f) => {
    const eff = calcEffectiveFare(f, input);
    return { ...f, effectivePrice: eff.price, effectiveNote: eff.note, clamped: eff.clamped, discounted: eff.discounted };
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

  if (route !== 'MISMATCH' && !sameStation && !isPureTube) {
    const candidates1 = pricedFares
      .filter(
        (f) =>
          f.route === route &&
          f.lowOrder === lowOrder &&
          f.highOrder === highOrder &&
          (lowOrder > 0 || crossMatchesFareOrigin(f)) &&
          !f.includesTravelcard &&
          (f.operator !== 'PAYG' || lowOrder > 0) &&
          windowMatches(f.travelWindow, input.travelWindow) &&
          (f.operator !== 'Fast TOC Only' || bothFastToc)
      )
      .sort((a, b) => a.effectivePrice - b.effectivePrice);

    if (candidates1.length > 0) {
      const best = candidates1[0];
      const daily = round2(best.effectivePrice + londonAddon);
      opt1 = {
        ...opt1,
        ticket: best.ticketType + (londonAddon > 0 ? ` + PAYG London (£${londonAddon.toFixed(2)})` : ''),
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

  if (route !== 'MISMATCH' && !sameStation && !isPureTube) {
    if (isZone) {
      const candidates2 = pricedFares
        .filter(
          (f) =>
            f.route === route &&
            f.lowOrder === 1 &&
            f.highOrder >= highOrder &&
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
        const daily = round2(zonePayg + best.effectivePrice);
        const isMixedNr = Boolean(crossStation.isNr && !crossStation.isTflRail);
        opt2 = {
          ...opt2,
          ticket: `${crossStation.name} PAYG (£${zonePayg.toFixed(2)}) + ${best.ticketType}`,
          route: `${crossStation.crs}–${route === 'WCML' ? 'EUS' : 'KGX'} + ${best.origin} - ${best.destination}`,
          operator: `${isMixedNr ? 'NR+Tube PAYG' : 'TfL PAYG'} + ${best.operator}`,
          daily,
          weekly: round2(daily * days),
          notes: `Split via ${crossStation.name} ${isMixedNr ? 'NR+Tube mixed-mode' : 'Tube'} + ${formatNote(best)}`,
          fare: best,
        };
      }
    } else {
      const candidates2 = pricedFares
        .filter(
          (f) =>
            f.route === route &&
            f.lowOrder <= lowOrder &&
            f.highOrder >= highOrder &&
            (f.lowOrder < lowOrder || f.highOrder > highOrder) &&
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
          ticket: best.ticketType + (londonAddon > 0 ? ` + PAYG London (£${londonAddon.toFixed(2)})` : ''),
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
    (input.londonZones === 'None (Terminus only)' && lowOrder > 0) ||
    input.journeyType === 'Single (One-Way)';

  let opt3 = {
    id: 'travelcard',
    label: '3. Day Travelcard (Z1–6)',
    shortLabel: 'Day Travelcard',
    ticket: travelcardInapplicable
      ? isPureTube
        ? 'Use Contactless / Oyster PAYG cap'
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
  const capStation = isPureTube ? effectiveCrossStation : outerStation;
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

  if (route !== 'MISMATCH' && !sameStation && capStation.contactlessValid) {
    const isYouthOffPeak =
      (input.railcard === '16-25 Railcard' || input.railcard === '26-30 Railcard') &&
      input.travelWindow !== 'Weekday Peak';
    const baseDailyCap =
      input.travelWindow === 'Weekday Peak' ? capStation.paygDailyPeakCap : capStation.paygDailyOffPeakCap;
    const dailyCap =
      isPureTube && isYouthOffPeak && capStation.paygYouthOffPeakDailyCap
        ? capStation.paygYouthOffPeakDailyCap
        : baseDailyCap;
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
            : 'Tap same card/device all week; no Railcard discount on Contactless',
    };
  }

  const options = [opt1, opt2, opt3, opt4];
  const validOptions = options.filter((o) => o.weekly != null);

  // ---------- Winner & Verdict ----------
  const walkingEgg = checkWalkingEasterEgg(fromStn.name, toStn.name);
  let winner = null;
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
    verdict = 'Start and destination must be on the same route (WCML or ECML) or a London Zone (1–3).';
    practicalNote = 'Choose two WCML stations, two ECML stations, or a London Zone (Zone 1, 2, 2/3, or 3) to any WCML or ECML station.';
  } else if (validOptions.length === 0) {
    verdict = 'No fares in database for this station pair.';
    practicalNote = 'Use the BR Fares verification link to inspect live National Rail fares for this exact pair.';
  } else {
    // Match Google Sheets MATCH(MIN(G14:G17), G14:G17, 0) — first minimum wins ties
    const minWeekly = Math.min(...validOptions.map((o) => o.weekly));
    winner = options.find((o) => o.weekly === minWeekly) || null;
    if (opt1.weekly != null && winner.weekly < opt1.weekly) {
      savingsVsDirect = round2(opt1.weekly - winner.weekly);
    } else {
      savingsVsDirect = 0;
    }

    const periodText = days > 1 ? ` total for ${input.daysLabel}` : '';
    const saveText =
      savingsVsDirect > 0 ? ` (saves £${savingsVsDirect.toFixed(2)} vs Direct)` : ' (cheapest option)';
    verdict = `${winner.label} wins — £${winner.weekly.toFixed(2)}${periodText}${saveText}`;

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
      practicalNote = `${crossStation.name} tip: ${modeLabel} to Euston/KGX is £${crossStation.tubeOffPeakSingle.toFixed(
        2
      )} off-peak / £${crossStation.tubePeakSingle.toFixed(
        2
      )} peak (£${crossStation.tubeYouthOffPeakSingle.toFixed(
        2
      )} with 16–25 or 26–30 Oyster). For Return trips, a Zones 1–6 Day Travelcard from HML/WGC also covers ${
        crossStation.name
      }.`;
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
  }

  // ---------- Dynamic Rule Cards (Calculator rows 24–27 / Mobile rows 31–32) ----------
  const rules = [];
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
    route === 'ECML'
      ? {
          label: 'Benchmark: WGC ↔ London Terminals',
          detail: `BR Fares Thameslink / Great Northern (${input.railcard})`,
          url: `https://www.brfares.com/!fares?orig=WGC&dest=4452${rlcParam}&expert=on`,
        }
      : {
          label: 'Benchmark: EUS ↔ MKC Super Off-Peak (OPR)',
          detail: `BR Fares detail (${input.railcard})`,
          url: `https://www.brfares.com/!faredetail?orig=EUS&dest=MKC${rlcParam}&expert=on&tkt=OPR`,
        },
    winner?.id === 'split' && route === 'WCML'
      ? {
          label: 'National Rail Validity Code KM',
          detail: 'MKC Super Off-Peak restriction & Break of Journey text',
          url: 'https://www.nationalrail.co.uk/ticket-types/validity/km/',
        }
      : route === 'ECML' && input.travelWindow === 'Weekend'
        ? {
            label: 'National Rail Validity Code FB',
            detail: 'ECML Weekend Super Off-Peak restriction text',
            url: 'https://www.nationalrail.co.uk/ticket-types/validity/fb/',
          }
        : {
            label: 'National Rail Ticket Types',
            detail: 'Official ticket validity & Break of Journey rules',
            url: 'https://www.nationalrail.co.uk/tickets-railcards-and-offers/ticket-types/',
          },
  ];

  // ---------- Corridor Visualization Data ----------
  const corridorRoute = route === 'ECML' ? 'ECML' : 'WCML';
  // Deduplicate order=1 terminals on ECML and show only the selected CROSS zone/NR node when active
  let corridorStations;
  if (route === 'CROSS' && (fromStn.isNr || toStn.isNr)) {
    corridorStations = sameStation ? [fromStn] : [fromStn, toStn];
  } else {
    corridorStations = STATIONS.filter((s) => {
      if (s.route === 'CROSS') return Boolean(effectiveCrossStation && !effectiveCrossStation.isNr && s.name === effectiveCrossStation.name);
      if (s.route !== corridorRoute) return false;
      if (corridorRoute === 'ECML' && s.order === 1) {
        const selectedTerminal = fromStn.order === 1 ? fromStn.name : toStn.order === 1 ? toStn.name : "London King's Cross";
        return s.name === selectedTerminal;
      }
      return true;
    }).sort((a, b) => a.order - b.order);
    if (effectiveCrossStation?.isNr) {
      corridorStations = [effectiveCrossStation, ...corridorStations];
    }
  }

  const shortStartOverhang =
    winner?.id === 'split' && opt2.fare && opt2.fare.highOrder > highOrder
      ? { fromOrder: highOrder, toOrder: opt2.fare.highOrder, ticketOrigin: opt2.fare.origin }
      : null;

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
      const tubeEval = evaluateJourney({ ...input, [which]: calcZone }, { skipNearbyTip: true });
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
    options,
    winner,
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
      oysterLastOrder: corridorRoute === 'WCML' ? 4 : 3,
      contactlessLastOrder: corridorRoute === 'WCML' ? 12 : 11,
      shortStartOverhang,
    },
    pricedFares,
  };
}

/** Computes 1-to-5 days weekly spend curve for Direct Rail vs Contactless PAYG (and Short-Start/Split if active) */
export function calcWeeklyCurve(input) {
  const labels = ['1d', '2d', '3d', '4d', '5d'];
  const evals = [1, 2, 3, 4, 5].map((d) =>
    evaluateJourney({ ...input, daysLabel: d === 5 ? '5+ days' : d === 1 ? '1 day' : `${d} days` })
  );

  const direct = evals.map((e) => e.options[0].weekly);
  const split = evals.map((e) => e.options[1].weekly);
  const travelcard = evals.map((e) => e.options[2].weekly);
  const contactless = evals.map((e) => e.options[3].weekly);

  // Pick the 2 most informative series for a clean 2-series chart (never a rainbow of 4 overlapping lines!)
  const baseEval = evals[0];
  const winnerId = baseEval.winner?.id;
  const capValue = baseEval.outerStation.contactlessValid ? baseEval.outerStation.paygWeeklyCap : null;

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

  return { labels, series, capValue };
}
