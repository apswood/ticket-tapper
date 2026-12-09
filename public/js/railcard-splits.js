// Railcard-aware pricing and HTML rendering for split tickets.
// Pure ESM with zero runtime dependencies outside the app's own data, engine, and UI helpers.
import { STATION_BY_NAME, pricingWindow } from './data.js?v=7';
import { calcEffectiveFare, formatGBP, round2 } from './engine.js?v=8';
import { escapeHtml } from './ui-utils.js';
import { resolveTravelMonth } from './travel-date.js';

const MIN_SAVING = 0.1;

// The month decides month-based rules such as the 16-25 Railcard July/August exemption. It comes from the travel date the
// person picked, or the date we assume for their travel window (travel-date.js), never from guessing at fare notes.
function resolveMonth(res, opts) {
  if (opts?.month != null) return opts.month;
  if (res?.month != null) return res.month;
  if (res?.input?.month != null) return res.input.month;
  return resolveTravelMonth(res?.input || {});
}

function resolveStationRecord(name, overrideStn, res) {
  if (overrideStn) return overrideStn;
  if (name && res?.fromStn?.name === name) return res.fromStn;
  if (name && res?.toStn?.name === name) return res.toStn;
  return name ? STATION_BY_NAME.get(name) || null : null;
}

function isNetworkAreaLeg({ fromName, toName, fromStn, toStn, networkRcArea }, res) {
  if (networkRcArea === false) return false;
  const fromRec = resolveStationRecord(fromName, fromStn, res);
  const toRec = resolveStationRecord(toName, toStn, res);
  if (fromRec?.networkRcArea === false || toRec?.networkRcArea === false) return false;
  return true;
}

function legTicketWindow(ticket, travelWindow) {
  const text = String(ticket || '');
  if (/anytime/i.test(text)) return 'Anytime';
  if (/super off-peak/i.test(text)) return 'Super Off-Peak';
  if (/off-peak/i.test(text)) return 'Off-Peak';
  return pricingWindow(travelWindow) === 'Weekday Peak' ? 'Anytime' : 'Off-Peak';
}

function priceTicketWithRailcard(
  adultPrice,
  {
    railcard,
    travelWindow,
    journeyType,
    month,
    ticket,
    operator,
    kind,
    areaOk,
    networkRcEligible,
    y1625RcEligible,
    railcards,
  }
) {
  const adult = round2(adultPrice);
  if (!Number.isFinite(adult) || adult < 0) return null;

  if (!railcard || railcard === 'None') {
    return {
      effectivePrice: adult,
      railcardApplied: false,
      clamped: false,
      reason: 'Standard Adult fare (no Railcard)',
    };
  }

  // Per-ticket validity from the fares feed, where the miner knew it (TICK-P09-08)
  if (Array.isArray(railcards) && !railcards.includes(railcard)) {
    return {
      effectivePrice: adult,
      railcardApplied: false,
      clamped: false,
      reason: `${railcard} not valid on this ticket (rail data)`,
    };
  }

  if (railcard === 'Network Railcard' && !areaOk) {
    return {
      effectivePrice: adult,
      railcardApplied: false,
      clamped: false,
      reason: 'Outside Network Railcard area (full adult fare)',
    };
  }

  const fare = {
    baseAdultFare: adult,
    singleFare: adult,
    isSingleLegPriced: true,
    isOpenReturn: true,
    operator: kind === 'payg' || operator === 'PAYG' ? 'PAYG' : operator || 'Rail',
    travelWindow: legTicketWindow(ticket, travelWindow),
    includesTravelcard: /travelcard/i.test(ticket || ''),
    networkRcEligible: areaOk && networkRcEligible !== false,
    y1625RcEligible: y1625RcEligible !== false,
  };

  const eff = calcEffectiveFare(fare, { railcard, travelWindow, journeyType, month });

  if (!eff.discounted) {
    return {
      effectivePrice: adult,
      railcardApplied: false,
      clamped: false,
      reason: eff.note,
    };
  }

  const effectivePrice = Math.min(adult, eff.price);
  if (eff.price > adult) {
    return {
      effectivePrice,
      railcardApplied: false,
      clamped: false,
      reason: `Adult fare (${formatGBP(adult)}) is cheaper than ${railcard} min fare (${formatGBP(eff.price)})`,
    };
  }

  if (eff.price === adult) {
    return {
      effectivePrice,
      railcardApplied: false,
      clamped: false,
      reason: `Adult fare (${formatGBP(adult)}) matches ${railcard} min fare (no saving)`,
    };
  }

  return {
    effectivePrice,
    railcardApplied: true,
    clamped: Boolean(eff.clamped),
    reason: eff.note,
  };
}

/**
 * Prices each leg of a mined split with the selected Railcard (allowing mixed Railcard + adult legs when
 * minimum fares or area/time limits make the adult leg cheaper or required) and compares against the
 * Railcard-discounted through ticket and calculator options.
 * Returns null if the split saves less than £0.10.
 */
export function priceSplitWithRailcard(split, res, opts = {}) {
  if (!split || !res?.input || !Array.isArray(split.legs) || split.legs.length === 0) return null;

  const railcard = res.input.railcard || 'None';
  const { travelWindow, journeyType } = res.input;
  const month = resolveMonth(res, opts);

  let prevTo = res.fromStn?.name ?? '';
  const pricedLegs = [];

  for (const leg of split.legs) {
    const fromName = leg.from ?? prevTo;
    const adultPrice = round2(leg.price);
    const areaOk = isNetworkAreaLeg(
      {
        fromName,
        toName: leg.to,
        fromStn: leg.fromStn,
        toStn: leg.toStn,
        networkRcArea: leg.networkRcArea,
      },
      res
    );

    const priced = priceTicketWithRailcard(adultPrice, {
      railcard,
      travelWindow,
      journeyType,
      month,
      ticket: leg.ticket,
      operator: leg.operator ?? split.operator,
      kind: leg.kind,
      areaOk,
      networkRcEligible: leg.networkRcEligible,
      y1625RcEligible: leg.y1625RcEligible,
      railcards: leg.railcards,
    });
    if (!priced) return null;

    pricedLegs.push({
      ...leg,
      from: fromName,
      adultPrice,
      effectivePrice: priced.effectivePrice,
      price: priced.effectivePrice,
      railcardApplied: priced.railcardApplied,
      clamped: priced.clamped,
      reason: priced.reason,
    });
    prevTo = leg.to;
  }

  const splitPrice = round2(pricedLegs.reduce((sum, l) => sum + l.effectivePrice, 0));
  const adultSplitPrice = round2(pricedLegs.reduce((sum, l) => sum + l.adultPrice, 0));
  const addon = res.londonAddon || 0;
  const days = res.days || 1;
  const total = round2((splitPrice + addon) * days);
  const adultTotal = round2((adultSplitPrice + addon) * days);

  const prices = [];
  let pricedThrough = null;
  if (split.through != null && Number.isFinite(split.through)) {
    const throughAreaOk = isNetworkAreaLeg(
      {
        fromName: res.fromStn?.name,
        toName: res.toStn?.name,
        networkRcArea: split.networkRcArea,
      },
      res
    );
    pricedThrough = priceTicketWithRailcard(split.through, {
      railcard,
      travelWindow,
      journeyType,
      month,
      ticket: split.throughTicket,
      operator: split.operator,
      kind: 'rail',
      areaOk: throughAreaOk,
      networkRcEligible: split.throughNetworkRcEligible,
      y1625RcEligible: split.throughY1625RcEligible,
      railcards: split.throughRailcards,
    });
    if (pricedThrough) {
      prices.push({
        total: round2((pricedThrough.effectivePrice + addon) * days),
        label: split.throughTicket || 'Through ticket',
      });
    }
  }

  for (const o of res.options || []) {
    if (o.weekly == null || o.fare?.singleLegWarning) continue;
    if (o.id === 'contactless' && res.lowOrder > 1) continue;
    prices.push({ total: o.weekly, label: o.shortLabel });
  }

  if (prices.length === 0) return null;

  const best = prices.reduce((a, b) => (b.total < a.total ? b : a));
  const saving = round2(best.total - total);
  if (saving < MIN_SAVING) return null;

  return {
    split: {
      ...split,
      adultPrice: adultSplitPrice,
      price: splitPrice,
      legs: pricedLegs,
    },
    legs: pricedLegs,
    railcard,
    total,
    adultTotal,
    saving,
    vsTicket: best.label,
    vsTotal: best.total,
    throughPrice: pricedThrough?.effectivePrice ?? null,
  };
}

/**
 * Renders the Railcard-aware split tickets card HTML (strict CSP, escaped text, no em dashes,
 * preserving the National Rail / Rail Delivery Group "as is" notice in the footer).
 */
export function buildRailcardSplitHtml(found, res, day) {
  if (!found || !found.split) return '';
  const { split, total, saving, vsTicket, vsTotal } = found;
  const railcard = found.railcard ?? res?.input?.railcard ?? 'None';
  const hasRailcard = Boolean(railcard && railcard !== 'None');
  const days = res?.days || 1;
  const period = days > 1 ? ` for ${escapeHtml(res?.input?.daysLabel || `${days} days`)}` : '';
  const at = (split.legs || [])
    .slice(0, -1)
    .map((l) => escapeHtml(l.to))
    .join(', ');
  const originName = res?.fromStn?.name ?? split.legs?.[0]?.from ?? '';
  let from = originName;

  const legsHtml = (split.legs || [])
    .map((l) => {
      const legFrom = l.from || from;
      const legPrice = Number.isFinite(l.effectivePrice) ? l.effectivePrice : l.price;
      const baseParts = [l.ticket, l.routeName, l.restriction && `Restriction ${l.restriction}`].filter(Boolean);
      const rcPart = hasRailcard
        ? l.railcardApplied
          ? `${railcard} applied${l.clamped ? ' (min fare)' : ''}${
              Number.isFinite(l.adultPrice) && l.adultPrice > legPrice
                ? ` (adult ${formatGBP(l.adultPrice)})`
                : ''
            }`
          : /^Adult fare/i.test(l.reason || '')
            ? l.reason
            : `Adult fare (${l.reason || 'Railcard not applied'})`
        : '';
      const detail = [...baseParts, rcPart].filter(Boolean).map(escapeHtml).join(' · ');
      const html = `<li><div class="mined-leg"><span>${escapeHtml(legFrom)} to ${escapeHtml(l.to)}</span> <span class="num">${formatGBP(legPrice)}</span></div><div class="strategy-route">${detail}</div></li>`;
      from = l.to;
      return html;
    })
    .join('');

  const anyApplied = hasRailcard && split.legs.some((l) => l.railcardApplied);
  const anyAdult = hasRailcard && split.legs.some((l) => !l.railcardApplied);
  const mixedNote =
    anyApplied && anyAdult
      ? `<p class="mined-note"><strong>Mixed Railcard and adult tickets:</strong> ${escapeHtml(railcard)} is applied only to the legs where it is valid and beats the adult fare.</p>`
      : hasRailcard && !anyApplied
        ? `<p class="mined-note"><strong>Adult split prices used:</strong> ${escapeHtml(railcard)} did not reduce any leg below the adult fare (${escapeHtml(split.legs[0]?.reason || 'not eligible')}).</p>`
        : '';

  const addon =
    res?.londonAddon > 0 ? ` Includes ${formatGBP(res.londonAddon)} a day for London travel.` : '';
  const contactless = split.checkContactless
    ? '<p class="mined-note"><strong>Check the contactless fare first.</strong> You can tap in and out on this journey, and we do not have that price.</p>'
    : '';
  const rcPill = hasRailcard ? ` <span class="pill">${escapeHtml(railcard)}</span>` : '';
  const trainNote = split.dep
    ? `<p class="mined-note"><strong>Works on the ${escapeHtml(split.dep)} from ${escapeHtml(originName)}${
        split.returnDep ? `, back on the ${escapeHtml(split.returnDep)}` : ''
      }</strong> (${escapeHtml(split.operator || '')}).${
        split.timeLimited ? ' Some of these tickets have time limits, so they may not be valid on other trains.' : ''
      }</p>`
    : '';
  const callNote = at
    ? `<p class="mined-note">You can stay on the same train, but it must call at ${at}${
        split.returnDep ? ' in both directions' : ''
      }.</p>`
    : '';
  const dayPrefix = day ? `Checked against the timetable for ${escapeHtml(day)}. ` : '';

  return `
    <div class="rail-split-head">
      <h2><span class="pill pos">Split tickets</span> <span class="num">${formatGBP(total)}</span>${period}${rcPill}</h2>
      <p>Saves <span class="num">${formatGBP(saving)}</span> against ${escapeHtml(vsTicket)} at <span class="num">${formatGBP(vsTotal)}</span>.${addon}</p>
    </div>
    <ol class="mined-legs">${legsHtml}</ol>
    ${mixedNote}
    ${contactless}
    ${trainNote}
    ${callNote}
    <p class="rail-split-foot">${dayPrefix}Check each ticket is valid on your train. Data from National Rail, published by Rail Delivery Group, provided "as is". Neither endorses Ticket Tapper.</p>`;
}
