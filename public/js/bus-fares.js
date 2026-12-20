// London bus and tram pay-as-you-go pricing: flat fare, Hopper window, daily and weekly caps,
// and the interaction with TfL zonal caps and Travelcards. Pure functions, no DOM, no imports.
// Adult fares only. Concession fares (Zip, Student, Jobcentre Plus) are out of scope.
//
// Source: Mayor of London decision MD3517 (bus and tram fares rise 5.7% at 04:30 on 1 November 2026).
// Cross-checked against TfL's bus and tram fares page for the Hopper, cap and pass rules.
// Rail and Tube fares stay frozen until March 2027; only the bus and tram figures change here.

const fr = Object.freeze;

export const BUS_TARIFF = fr({
  effectiveFrom: '2026-11-01',
  // Adult PAYG single on any London bus or tram. A Hopper transfer costs nothing.
  singleGbp: 1.85,
  // Unlimited bus and tram journeys within this many minutes of the first paid touch-in.
  hopperWindowMin: 60,
  // Daily cap when only buses and trams are used (three single fares).
  dailyCapGbp: 5.55,
  // Monday to Sunday PAYG bus and tram cap; equals the 7 Day Bus & Tram Pass.
  weeklyCapGbp: 26.1,
  passes: fr({ oneDay: 6.4, sevenDay: 26.1, monthly: 100.3, annual: 1044 }),
});

/**
 * Price one day of bus and tram taps on a single card.
 *
 * Hopper: the first tap opens a one-hour window and is charged. Every bus or tram tap
 * less than `hopperWindowMin` minutes after that first tap is free. The next tap after the
 * window is charged and opens a new window. A Tube or rail journey in between does not
 * close or extend the window, so it is ignored here.
 *
 * Caps: charges are limited to the bus and tram daily cap. When the day also includes other
 * TfL spend (`tflSpendGbp`) the combined total is limited to the zonal cap (`zoneCapGbp`),
 * because bus taps count towards the Tube and rail daily cap.
 *
 * @param {Array<{minute:number}>} taps Bus or tram touch-ins as minutes since midnight. They are ordered
 *   by the TfL fares day (04:30 to 04:29), so a 23:50 and a 00:20 tap fall in the same Hopper window.
 * @param {{travelcard?:boolean, tflSpendGbp?:number, zoneCapGbp?:number|null}} [opts]
 *   travelcard: a Travelcard or Bus & Tram Pass covers the day, so buses cost nothing.
 *   tflSpendGbp: Tube, DLR, Overground, Elizabeth line and rail PAYG spend on the same card.
 *   zoneCapGbp: the day's zonal cap for that spend, or null when there is none.
 */
/** The TfL fares day runs from 04:30 to 04:29. Maps minutes since midnight to minutes since 04:30. */
export const TFL_DAY_START_MIN = 270;
export function tflDayMinute(minuteOfDay) {
  return (((minuteOfDay - TFL_DAY_START_MIN) % 1440) + 1440) % 1440;
}

export function priceBusDay(taps, opts = {}) {
  const { travelcard = false, tflSpendGbp = 0, zoneCapGbp = null } = opts;
  const sorted = [...(taps || [])]
    .filter((t) => t && Number.isFinite(t.minute))
    .sort((a, b) => tflDayMinute(a.minute) - tflDayMinute(b.minute));
  const window = BUS_TARIFF.hopperWindowMin;
  const single = BUS_TARIFF.singleGbp;

  let windowStart = null;
  const legs = sorted.map((t) => {
    if (travelcard) return { minute: t.minute, chargedGbp: 0, hopper: false, covered: true };
    if (windowStart !== null && tflDayMinute(t.minute) - windowStart < window) {
      return { minute: t.minute, chargedGbp: 0, hopper: true, covered: false };
    }
    windowStart = tflDayMinute(t.minute);
    return { minute: t.minute, chargedGbp: single, hopper: false, covered: false };
  });

  const uncappedBusGbp = cents(legs.reduce((s, l) => s + l.chargedGbp, 0));
  const busGbp = Math.min(uncappedBusGbp, BUS_TARIFF.dailyCapGbp);
  const otherGbp = travelcard ? 0 : Math.max(0, Number.isFinite(tflSpendGbp) ? tflSpendGbp : 0);
  const combined = cents(busGbp + otherGbp);
  const zoneCapped = !travelcard && Number.isFinite(zoneCapGbp) && otherGbp > 0 && combined > zoneCapGbp;
  const totalGbp = zoneCapped ? zoneCapGbp : combined;

  let cappedBy = null;
  if (travelcard && sorted.length) cappedBy = 'travelcard';
  else if (zoneCapped) cappedBy = 'zone-cap';
  else if (busGbp < uncappedBusGbp) cappedBy = 'bus-cap';

  return {
    legs,
    uncappedBusGbp,
    busGbp: travelcard ? 0 : busGbp,
    otherGbp,
    totalGbp,
    cappedBy,
    hopperSavingGbp: travelcard ? 0 : cents(sorted.length * single - uncappedBusGbp),
  };
}

/**
 * Extra cost of adding one bus tap to a day that already has `taps`. This is the edge weight
 * a solver should use: it is 0 inside a Hopper window, a full single outside one, and shrinks
 * toward 0 once a cap has been reached.
 */
export function marginalBusCostGbp(taps, newTap, opts = {}) {
  const before = priceBusDay(taps, opts).totalGbp;
  const after = priceBusDay([...(taps || []), newTap], opts).totalGbp;
  return cents(after - before);
}

/**
 * Total PAYG bus and tram spend for a Monday to Sunday week from each day's bus total.
 * The weekly cap (= 7 Day Bus & Tram Pass) applies after daily capping.
 */
export function priceBusWeek(dailyBusGbp) {
  const sum = cents((dailyBusGbp || []).reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0));
  return Math.min(sum, BUS_TARIFF.weeklyCapGbp);
}

/**
 * Whether a Travelcard, or a Bus & Tram Pass, makes bus legs free.
 * One Day, 7 Day and longer Travelcards cover buses and trams across London regardless of zone.
 * A National Rail season ticket covers buses only when it includes a Travelcard add-on.
 */
export function ticketCoversBuses(ticket) {
  if (!ticket || typeof ticket !== 'object') return false;
  return Boolean(ticket.travelcard || ticket.busAndTramPass);
}

function cents(v) {
  return Math.round(v * 100) / 100;
}

/**
 * Edge provider for the stacked solver. Stage 1 prices a leg only: it has no stop or timetable
 * data, so `minutes` is null and the caller supplies the stop pair.
 *
 * Returns null when buses are off, which is the default (`state.buses` is false).
 *
 * @param {{enabled?:boolean}} [config]
 * @returns {(from:string, to:string, ctx?:{tapMinute:number, dayTaps?:Array<{minute:number}>,
 *   travelcard?:boolean, tflSpendGbp?:number, zoneCapGbp?:number|null, stepFree?:boolean}) => null|{from:string, to:string,
 *   pence:number, minutes:null, validity:string, confidence:string, label:string}}
 */
export function createBusEdgeProvider({ enabled = false } = {}) {
  return function busEdge(from, to, ctx = {}) {
    if (!enabled || !ctx || !Number.isFinite(ctx.tapMinute)) return null;
    const { tapMinute, dayTaps = [], travelcard = false, tflSpendGbp = 0, zoneCapGbp = null, stepFree = false } = ctx;
    const opts = { travelcard, tflSpendGbp, zoneCapGbp };
    const gbp = marginalBusCostGbp(dayTaps, { minute: tapMinute }, opts);
    const day = priceBusDay([...dayTaps, { minute: tapMinute }], opts);
    const hopper = day.legs.some((l) => l.minute === tapMinute && l.hopper);
    let validity = 'single';
    let label = `Bus: £${BUS_TARIFF.singleGbp.toFixed(2)} flat fare`;
    if (travelcard) { validity = 'travelcard'; label = 'Bus: free with your Travelcard'; }
    else if (hopper) { validity = 'hopper'; label = 'Bus: free within an hour of your first bus'; }
    else if (gbp === 0) { validity = 'capped'; label = 'Bus: free, you have hit the daily cap'; }
    else if (gbp < BUS_TARIFF.singleGbp) { validity = 'capped'; label = `Bus: £${gbp.toFixed(2)}, the daily cap applies`; }
    // Zone-cap interaction and Hopper across Tube legs are unverified assumptions (TICK-P14-01).
    const confidence = (tflSpendGbp > 0 || Number.isFinite(zoneCapGbp)) && !travelcard ? 'estimate' : 'exact';
    if (stepFree) label += '. Step-free: low-floor bus with a ramp.';
    return { from, to, pence: Math.round(gbp * 100), minutes: null, validity, confidence, label };
  };
}

/**
 * Provider for the stacked solver (`{id, edgesFor(a, b, ctx) -> Edge[]}`).
 *
 * Stage 1 has no stop data, so it can only price a bus link it is told about: `links` lists the
 * station pairs a bus can cover, as `{from, to, minutes?}` using CRS codes, in either direction.
 * With no links, or with `enabled` false (the default), it offers nothing.
 *
 * A bus tap is not a ticket to carry, so edges count as 0 tickets and do not use up the
 * solver's ticket limit. `ctx.dayTaps` holds taps from other legs that day; the solver does not
 * yet carry a bus tap from earlier in the same plan.
 */
export function createBusProvider({ enabled = false, links = [] } = {}) {
  const price = createBusEdgeProvider({ enabled });
  const key = (x, y) => `${x}>${y}`;
  const byPair = new Map();
  for (const l of links) {
    if (!l || !l.from || !l.to) continue;
    byPair.set(key(l.from, l.to), l);
    byPair.set(key(l.to, l.from), l);
  }
  return {
    id: 'bus',
    edgesFor(a, b, ctx = {}) {
      if (!enabled) return [];
      // Registered once at load: buses stay off unless the journey options turn them on.
      if (ctx.options && ctx.options.buses !== true) return [];
      const link = byPair.get(key(a.crs, b.crs));
      if (!link) return [];
      const known = Number.isFinite(ctx.tapMinute);
      const edge = price(a.crs, b.crs, { ...ctx, tapMinute: known ? ctx.tapMinute : 0, dayTaps: known ? ctx.dayTaps : [] });
      if (!edge) return [];
      return [{
        ...edge,
        minutes: Number.isFinite(link.minutes) ? link.minutes : null,
        validity: { ok: true },
        confidence: known ? edge.confidence : 'estimate',
        type: 'bus',
        restriction: '',
        tickets: 0,
      }];
    },
  };
}
