// "Why this price?" decoder (M10, TICK-P10-03, ADR-0008). Pure ESM, no DOM, no network.
// Matches a price someone has seen against the real walk-up fares the feed lists for a station pair (explain-data.js),
// and says what the ticket is, which trains it is valid on, when it is barred and whether it looks like a limited-quota fare.
// The data is passed in, so the view can load it lazily and tests can use the generated module directly.
import { calcEffectiveFare, floorTo5p } from './engine.js?v=8';
import { restrictionDay } from './travel-date.js';

/** Match states of a result. `list` is the answer when no price was given. */
export const DAY_KINDS = ['wd', 'sa', 'su', 'bh'];
export const STATES = ['exact', 'ambiguous', 'type-only', 'quota', 'unknown', 'list', 'out-of-scope'];

// Fare names that only operators sell in limited numbers, and that never appear in the published fares
const QUOTA_NAME = /\b(lumo ?fixed|fixed[ -]?train|specified train|advance|limited (availability|quota))\b|lumofixed/i;
const DAY_LABEL = { wd: 'a weekday', sa: 'a Saturday', su: 'a Sunday', bh: 'a bank holiday' };
// Fares are revised once a year and the feed is a snapshot, so a date far from it may price differently
const FEED_WINDOW_DAYS = 120;

const pound = (pence) => `£${(pence / 100).toFixed(2)}`;
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dayMs = 86400000;
const parseDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0);
  return d.getMonth() === +m[2] - 1 ? d : null; // rejects rollovers such as 2026-02-31
};
const parseTime = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
};
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
const NAME_STOP = new Set(['valid', 'only', 'on', 'the', 'a', 'fare', 'ticket', 'adult', 'standard', 'class']);

function inWindow(t, from, to) {
  const f = from === 1 ? 0 : from; // 0001-2359 is the file's "all day"
  return f <= to ? t >= f && t <= to : t >= f || t <= to;
}

function operatorLabel(data, route) {
  const [name, only, not] = data.routes[route] || ['', null, null];
  const nameOf = (c) => data.operators?.[c] || c;
  if (only?.length) return { text: `${only.map(nameOf).join(' or ')} only`, only, not: null };
  if (not?.length) return { text: `Any operator except ${not.map(nameOf).join(', ')}`, only: null, not };
  const plain = /^(ANY PERMITTED|\.?)$/i.test((name || '').trim());
  return { text: plain ? 'Any permitted route' : titleCase(name || 'Any permitted'), only: null, not: null, rule: !plain };
}
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

/** Is a fare on this route valid on a train run by `operator` (a feed operator code)? null when no operator was given. */
function validOnOperator(label, operator) {
  if (!operator) return null;
  if (label.only && !label.only.includes(operator)) return false;
  if (label.not && label.not.includes(operator)) return false;
  return true;
}

/**
 * When a ticket is barred, for the outward journey from `from` at `minutes` on a day type.
 * status: open (nothing bars it), barred, check (a rule we cannot judge without the train: arrival times, via points, listed
 * trains) or not-applicable (the restriction does not apply on that day type).
 */
function evaluateWhen(data, code, dayKind, from, minutes, operator, direction = 0) {
  if (!code) return { status: 'open', code: '', name: '', text: '', bars: [], notes: ['No time restriction'] };
  const r = data.restrictions[code];
  if (!r) return { status: 'check', code, name: '', text: '', bars: [], notes: [`Unknown restriction ${code}`] };
  const [name, outText, retText, byDay, trainRules] = r;
  const key = dayKind === 'bh' ? 'su' : dayKind;
  let entry = byDay[key];
  if (entry === 1) entry = byDay.wd;
  const text = direction === 0 ? outText : retText;
  const base = { code, name, text };
  if (entry === 0) return { ...base, status: 'not-applicable', bars: [], notes: [`${code} does not apply on ${DAY_LABEL[dayKind]}`] };
  const noRules = entry === undefined;
  const list = noRules ? [] : entry[direction];
  const bars = [];
  const checks = [];
  for (const [kind, stations, f, t, tocs] of list) {
    const at = stations ? stations.split(' ') : [];
    if (tocs && operator && !tocs.includes(operator)) continue;
    if (kind === 'D' && (!at.length || at.includes(from))) {
      if (minutes != null && inWindow(minutes, f, t)) bars.push({ kind, station: from, from: f, to: t, text: `Barred leaving ${from} between ${clock(f)} and ${clock(t)}` });
    } else if (kind === 'A') checks.push(`Arrival rule: not valid arriving ${at.join('/') || 'at some stations'} between ${clock(f)} and ${clock(t)}`);
    else if (kind === 'V') checks.push(`Via rule at ${at.join('/')} between ${clock(f)} and ${clock(t)}`);
  }
  if (trainRules) checks.push('Valid only on trains listed by the operator');
  if (noRules && text && !/^no restriction/i.test(text) && !Object.keys(byDay).length) checks.push(`Rule not in the data: ${text}`);
  const status = bars.length ? 'barred' : checks.length ? 'check' : 'open';
  return { ...base, status, bars, notes: [...bars.map((b) => b.text), ...checks] };
}

/** Network and other Railcards on one fare, through the same calcEffectiveFare the calculator uses. */
function railcardLine(data, c, input, dayKind, minutes, month, from, to) {
  const card = input.railcard;
  if (!card || card === 'None') return null;
  const idx = data.meta.railcardNames.indexOf(card);
  if (idx < 0) return { card, applies: false, note: `${card} is not modelled for this fare` };
  const valid = (c.railcards & (1 << idx)) !== 0;
  const outside = data.meta.outsideNetworkArea.includes(from) || data.meta.outsideNetworkArea.includes(to);
  const ticketWindow = /anytime/i.test(c.name) ? 'Anytime' : /super off-peak/i.test(c.name) ? 'Super Off-Peak' : 'Off-Peak';
  const weekend = dayKind !== 'wd';
  const journeyType = c.type === 'S' ? 'Single (One-Way)' : 'Return (Same Day)';
  const eff = calcEffectiveFare(
    {
      baseAdultFare: c.pence / 100, singleFare: c.type === 'S' ? c.pence / 100 : null, isSingleLegPriced: true, isOpenReturn: !c.dayOnly,
      operator: 'Rail', travelWindow: ticketWindow, includesTravelcard: /travelcard/i.test(c.name),
      networkRcEligible: valid && !outside, y1625RcEligible: valid,
    },
    { railcard: card, travelWindow: weekend ? 'Weekend' : minutes != null && minutes < 600 ? 'Weekday Peak' : 'Weekday Off-Peak', journeyType, month },
  );
  const pence = Math.round(floorTo5p(eff.price) * 100);
  return {
    card, applies: eff.discounted, validOnTicket: valid, pence, saving: c.pence - pence, minimumFareApplied: Boolean(eff.clamped),
    note: !valid ? `${card} is not valid on this ticket (rail data)` : outside && card === 'Network Railcard' ? 'Outside the Network Railcard area' : eff.note,
  };
}

/** The published fares for a pair as they stand at another departure time (used for "leave earlier or later" options). */
export function faresAt(data, input, time) {
  return explainPrice(data, { from: input.from, to: input.to, date: input.date, time, operator: input.operator, railcard: input.railcard }).candidates;
}

/** What a Railcard does to one described fare on the entered date and time, through the calculator's own pricing. */
export function priceWithRailcard(data, candidate, card, input) {
  const date = parseDate(input.date);
  const minutes = parseTime(input.time);
  const dayKind = date ? restrictionDay(date) : 'wd';
  return railcardLine(data, candidate, { ...input, railcard: card }, dayKind, date ? minutes : null, date ? date.getMonth() + 1 : undefined, String(input.from).toUpperCase(), String(input.to).toUpperCase());
}

/** A feed fare as the explainer shows it. */
function describe(data, fare, ctx) {
  const [ticket, pence, restriction, route, toc, boj, railcards] = fare;
  const [name, type, dayOnly] = data.tickets[ticket] || [ticket, 'S', 0];
  const label = operatorLabel(data, route);
  const c = { ticket, name, type, dayOnly: Boolean(dayOnly), pence, restriction, route, routeName: data.routes[route]?.[0] || '', issuer: data.tocs[toc] || toc, boj, railcards };
  c.operators = label.text;
  c.validOnOperator = validOnOperator(label, ctx.operator);
  c.routeRuleCheck = Boolean(label.rule);
  c.when = evaluateWhen(data, restriction, ctx.dayKind, ctx.from, ctx.minutes, ctx.operator, 0);
  if (c.type === 'R') c.returnWhen = evaluateWhen(data, restriction, ctx.dayKind, ctx.to, null, null, 1);
  c.railcard = railcardLine(data, c, ctx.input, ctx.dayKind, ctx.minutes, ctx.month, ctx.from, ctx.to);
  c.breakOfJourney = { out: (boj & 1) !== 0, return: (boj & 2) !== 0 };
  c.usable = c.validOnOperator !== false && c.when.status !== 'barred';
  return c;
}

const article = (s) => (/^[aeiou]/i.test(s) ? 'an' : 'a');

function sentence(c) {
  const kind = `${c.name} (${c.ticket})`;
  const ops = c.validOnOperator === false ? ` It is not valid on the operator you chose (${c.operators}).` : '';
  const who = / only$/i.test(c.operators)
    ? `valid on ${c.operators.replace(/ only$/i, '')} trains only`
    : c.operators.startsWith('Any operator except') ? `valid on any operator except ${c.operators.slice('Any operator except '.length)}` : 'valid on any permitted route';
  let when;
  if (c.when.status === 'barred') when = `It is barred for departures from ${c.when.bars[0].station} between ${clock(c.when.bars[0].from)} and ${clock(c.when.bars[0].to)}, which includes the time you gave.`;
  else if (c.when.status === 'not-applicable') when = `Its time restriction (${c.restriction}) does not apply on this day, so nothing is barred.`;
  else if (c.when.status === 'check') when = `Check before you buy: ${c.when.notes[0].charAt(0).toLowerCase()}${c.when.notes[0].slice(1)}.`;
  else when = c.restriction ? `Nothing bars it at that time (restriction ${c.restriction}).` : 'It has no time restriction.';
  return `${pound(c.pence)} is ${article(kind)} ${kind}, ${who}. ${when}${ops}`;
}

/**
 * Explain a price.
 * input: { from, to (CRS codes), date 'YYYY-MM-DD', time 'HH:MM', price (pounds, optional), fareName (optional),
 *          operator (feed operator code of the train, optional), railcard (calculator Railcard name, optional) }
 * Returns { state, scope, day, asOf, warnings, candidates, matches, narrowing, explanation, quota? }.
 */
export function explainPrice(data, input = {}) {
  const from = String(input.from || '').toUpperCase();
  const to = String(input.to || '').toUpperCase();
  const meta = data.meta;
  const asOf = { faresSequence: meta.faresSequence, feedGenerated: meta.feedGenerated, generatedFor: meta.generatedFor, licence: meta.licence };
  const out = { state: 'unknown', scope: { ok: true, message: '' }, day: null, asOf, warnings: [], candidates: [], matches: [], narrowing: [], explanation: '' };

  const fares = data.fares[`${from}${to}`];
  if (!data.stations[from] || !data.stations[to] || from === to || !fares) {
    const why = !data.stations[from] || !data.stations[to] ? 'One of those stations is not in the explainer' : from === to ? 'Pick two different stations' : 'There are no published walk-up fares for that pair in the data';
    return { ...out, state: 'out-of-scope', scope: { ok: false, message: `${why}. Covered: journeys between stations on the corridors in Ticket Tapper. Other journeys may be missing or wrong.` }, explanation: `${why}, so no explanation is given.` };
  }

  const date = parseDate(input.date);
  const minutes = parseTime(input.time);
  if (!date) out.warnings.push('Date missing or invalid, so time restrictions are not checked.');
  if (input.time && minutes == null) out.warnings.push('Time not understood, so time restrictions are not checked.');
  const dayKind = date ? restrictionDay(date) : 'wd';
  out.day = date ? { kind: dayKind, label: DAY_LABEL[dayKind], minutes } : null;
  if (date && meta.feedGenerated) {
    const gen = parseDate(meta.feedGenerated);
    const gap = (date - gen) / dayMs;
    if (gap < 0) out.warnings.push(`That date is before the fares data was produced (${meta.feedGenerated}), so prices may differ.`);
    else if (gap > FEED_WINDOW_DAYS) out.warnings.push(`That date is more than ${FEED_WINDOW_DAYS} days after the fares data was produced (${meta.feedGenerated}). Fares may have changed.`);
  }
  const ctx = { from, to, dayKind, minutes: date ? minutes : null, operator: input.operator || '', input, month: date ? date.getMonth() + 1 : undefined };
  const candidates = fares.map((f) => describe(data, f, ctx));
  out.candidates = candidates;

  const wantType = /\breturn\b/i.test(input.fareName || '') ? 'R' : /\bsingle\b/i.test(input.fareName || '') ? 'S' : input.journeyType === 'return' ? 'R' : input.journeyType === 'single' ? 'S' : null;
  const tokens = words(input.fareName).filter((w) => !NAME_STOP.has(w) && !['single', 'return'].includes(w));
  const nameMatch = (c) => tokens.every((t) => words(`${c.name} ${c.ticket} ${c.operators}`).includes(t) || t.startsWith('avanti') && /avanti/i.test(c.operators));
  const hasPrice = input.price !== undefined && input.price !== null && input.price !== '' && Number.isFinite(Number(input.price));
  const pence = hasPrice ? Math.round(Number(input.price) * 100) : null;

  if (!hasPrice) {
    let list = candidates.filter((c) => !wantType || c.type === wantType);
    if (tokens.length) list = list.filter(nameMatch);
    out.state = 'list';
    out.matches = list;
    const usable = list.filter((c) => c.usable);
    out.explanation = usable.length
      ? `${usable.length} published fare${usable.length === 1 ? '' : 's'} can be used for that journey, from ${pound(usable[0].pence)}. ${sentence(usable[0])}`
      : 'No published walk-up fare is usable for that journey at that time with the details given.';
    return out;
  }

  let pool = candidates.filter((c) => c.pence === pence && (!wantType || c.type === wantType));
  const samePrice = pool;
  if (input.operator) {
    const ok = pool.filter((c) => c.validOnOperator !== false);
    if (ok.length !== pool.length) out.narrowing.push(`Operator ${input.operator}: ${pool.length - ok.length} fare${pool.length - ok.length === 1 ? '' : 's'} at that price not valid on that operator.`);
    pool = ok;
  }
  if (tokens.length && pool.length > 1) {
    const named = pool.filter(nameMatch);
    if (named.length) pool = named;
  }
  if (pool.length > 1 && date && minutes != null) {
    const open = pool.filter((c) => c.when.status !== 'barred');
    if (open.length && open.length < pool.length) {
      out.narrowing.push('Some fares at that price are barred at that departure time, so they were set aside.');
      pool = open;
    }
  }
  out.matches = pool;

  if (pool.length === 1) {
    out.state = 'exact';
    out.explanation = sentence(pool[0]);
    if (pool[0].when.status === 'barred') out.warnings.push('That fare is barred at the departure time you gave. Check the time: you may have seen it for a different train.');
    return out;
  }
  if (pool.length > 1) {
    out.state = 'ambiguous';
    const names = [...new Set(pool.map((c) => `${c.name} (${c.operators})`))];
    out.narrowing.push('Tell us the train operator, the fare name or the departure time to narrow it down.');
    out.explanation = `${pound(pence)} matches ${pool.length} published fares: ${names.join('; ')}.`;
    return out;
  }

  // No published fare at that price
  const cheapest = (wantType ? candidates.filter((c) => c.type === wantType) : candidates).filter((c) => c.usable).sort((a, b) => a.pence - b.pence)[0];
  const typeOnly = tokens.length ? candidates.filter((c) => (!wantType || c.type === wantType) && nameMatch(c)) : [];
  if (QUOTA_NAME.test(input.fareName || '')) {
    out.state = 'quota';
    out.quota = { reason: 'name', cheapestPublished: cheapest ? { pence: cheapest.pence, name: cheapest.name } : null };
  } else if (!input.fareName && cheapest && pence < candidates.filter((c) => !wantType || c.type === wantType).reduce((m, c) => Math.min(m, c.pence), Infinity)) {
    out.state = 'quota';
    out.quota = { reason: 'below-every-published-fare', cheapestPublished: cheapest ? { pence: cheapest.pence, name: cheapest.name } : null };
  } else if (typeOnly.length) {
    out.state = 'type-only';
    out.matches = typeOnly;
  } else {
    out.state = 'unknown';
  }
  if (samePrice.length && input.operator && !pool.length) out.narrowing.push('The price exists for this pair, but not on the operator you gave.');
  const near = cheapest ? ` The cheapest published ${wantType === 'R' ? 'return' : wantType === 'S' ? 'single' : 'fare'} for this journey is ${pound(cheapest.pence)} (${cheapest.name}).` : '';
  if (out.state === 'quota') {
    out.explanation = `${pound(pence)} is not a published walk-up fare for this pair. It looks like a limited-availability fixed-train or Advance-type fare, which the published fares do not include, so we can show it as seen but cannot verify or predict it.${near}`;
  } else if (out.state === 'type-only') {
    out.explanation = `We recognise the fare name but no published ${typeOnly[0].name} costs ${pound(pence)} for this pair: ${typeOnly.map((c) => `${pound(c.pence)} (${c.operators})`).join(', ')}.${near}`;
  } else {
    out.explanation = `${pound(pence)} does not match any published walk-up fare for this pair.${near} It may be a quota fare, a different date's price, or a different route.`;
  }
  return out;
}
