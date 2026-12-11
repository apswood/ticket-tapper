// The savings ladder (M10, TICK-P10-06): cheaper ways to make the journey someone has seen a price for, cheapest first, each with
// the saving, what you give up (the Convenience Cost) and how sure we are. Pure ESM. Published fares are `exact`; a split from the
// mined data is `mined` (priced for one date); the user's own quota price is the reference and is never predicted.
import { faresAt, priceWithRailcard } from './explain.js';

/** Savings under this are not worth the trade (matches the calculator's split threshold). */
export const MIN_SAVING_PENCE = 10;
const pound = (pence) => `£${(pence / 100).toFixed(2)}`;
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minutesOf = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
  return m ? +m[1] * 60 + +m[2] : null;
};
const same = (a, b) => a.ticket === b.ticket && a.route === b.route && a.pence === b.pence;

/** The splits-data window for a journey: the calculator's travel windows, from the day type and time. */
export function splitWindow(dayKind, minutes) {
  if (dayKind !== 'wd') return 'Weekend';
  return minutes != null && (minutes < 570 || (minutes >= 960 && minutes < 1140)) ? 'Weekday Peak' : 'Weekday Off-Peak';
}

function operatorGiveUp(c) {
  if (c.validOnOperator === false) return null;
  return / only$/i.test(c.operators) ? `Only valid on ${c.operators.replace(/ only$/i, '')} trains` : /^Any operator except/.test(c.operators) ? c.operators : null;
}

/**
 * input: the same object given to explainPrice; result: what it returned; extra.splits: the RAIL_SPLITS data or null.
 * Returns { reference, rows, notes } where rows is sorted by new price.
 */
export function buildLadder(data, result, input, extra = {}) {
  const out = { reference: null, rows: [], notes: [] };
  if (result.state === 'out-of-scope' || input.price === undefined || input.price === '' || input.price === null) return out;
  const seen = Math.round(Number(input.price) * 100);
  if (!Number.isFinite(seen)) return out;
  const ref = ['exact', 'ambiguous'].includes(result.state) && result.matches.length ? result.matches[0] : null;
  const wantType = ref ? ref.type : /\breturn\b/i.test(input.fareName || '') ? 'R' : 'S';
  out.reference = { pence: seen, label: ref ? `${ref.name} (${ref.ticket})` : 'The price you saw', type: wantType, asSeen: result.state === 'quota' || !ref };
  const rows = [];
  const push = (row) => {
    if (row.savingPence >= MIN_SAVING_PENCE) rows.push({ confidence: 'exact', giveUp: [], ...row });
  };
  const minutes = minutesOf(input.time);

  // 1. Cheaper published tickets that work for the train and time already given
  const now = result.candidates.filter((c) => c.type === wantType);
  for (const c of now) {
    if (c.pence >= seen || c.validOnOperator === false || c.when.status === 'barred') continue;
    const give = [];
    const op = operatorGiveUp(c);
    if (op) give.push(op);
    if (c.when.status === 'check') give.push(`Check before you buy: ${c.when.notes[0]}`);
    if (c.routeRuleCheck) give.push('Route conditions apply');
    push({ kind: 'cheaper-ticket', title: `${c.name} (${c.ticket})`, newPence: c.pence, savingPence: seen - c.pence, giveUp: give, detail: c.operators });
  }

  // 2. Cheaper tickets that are barred at this time but open earlier or later
  if (input.date && minutes != null) {
    for (const c of now) {
      if (c.pence >= seen || c.when.status !== 'barred' || c.validOnOperator === false) continue;
      const bar = c.when.bars[0];
      const tries = [[bar.to + 1, 'later'], [bar.from - 1, 'earlier']];
      for (const [t, dir] of tries) {
        if (t < 0 || t >= 1440) continue;
        const there = faresAt(data, input, clock(t)).find((x) => same(x, c));
        if (!there || there.when.status === 'barred') continue;
        const diff = Math.abs(t - minutes);
        const give = [`Leave ${dir === 'later' ? 'from' : 'before'} ${clock(dir === 'later' ? t : t + 1)} (${diff >= 60 ? `${Math.floor(diff / 60)} h ${diff % 60 ? `${diff % 60} min ` : ''}` : `${diff} min `}${dir} than ${clock(minutes)})`];
        const op = operatorGiveUp(c);
        if (op) give.push(op);
        if (there.when.status === 'check') give.push(`Check before you buy: ${there.when.notes[0]}`);
        push({ kind: `${dir}-train`, title: `${c.name} (${c.ticket})`, newPence: c.pence, savingPence: seen - c.pence, giveUp: give, detail: `${c.operators}. Barred ${clock(bar.from)} to ${clock(bar.to)}.` });
      }
    }
  }

  // 3. A Railcard on the fare you saw (the chosen card, or the two that save most)
  if (ref) {
    const cards = input.railcard && input.railcard !== 'None' ? [input.railcard] : data.meta.railcardNames;
    const priced = cards
      .map((card) => ({ card, line: priceWithRailcard(data, { ...ref, railcard: null }, card, input) }))
      .filter((x) => x.line && x.line.applies && x.line.saving >= MIN_SAVING_PENCE)
      .sort((a, b) => b.line.saving - a.line.saving)
      .slice(0, input.railcard ? 1 : 2);
    for (const { card, line } of priced) {
      const give = [`Needs a ${card}, bought separately, and you must qualify for it`];
      if (line.minimumFareApplied) give.push('A minimum fare applies, so the discount is smaller than a third');
      push({ kind: 'railcard', title: `${ref.name} (${ref.ticket}) with a ${card}`, newPence: line.pence, savingPence: line.saving, giveUp: give, detail: line.note });
    }
  }

  // 4. A split from the mined data, where there is one for this journey
  if (extra.splits && input.date) {
    const dayKind = result.day?.kind || 'wd';
    const window = splitWindow(dayKind, minutes);
    const t = (i) => extra.splits.texts[i];
    const rows4 = extra.splits.splits[`${String(input.from).toUpperCase()}-${String(input.to).toUpperCase()}`] || [];
    const type = wantType === 'R' ? 'Return (Same Day)' : 'Single (One-Way)';
    const hit = rows4.find((r) => t(r[0]) === window && t(r[1]) === type);
    if (hit) {
      const legs = hit[7].map(([to, pence, ticket, restriction]) => ({ to: t(to), pence, ticket: t(ticket), restriction: t(restriction) }));
      const total = legs.reduce((sum, l) => sum + l.pence, 0);
      const give = [
        `${legs.length} tickets instead of one: ${legs.map((l) => `${l.ticket} to ${l.to}`).join(', then ')}`,
        'The train must call at each split station',
      ];
      if (hit[10]) give.push(`Change trains at ${legs[0].to}`);
      push({ kind: 'split', title: `Split ticket (${legs.length} tickets)`, newPence: total, savingPence: seen - total, giveUp: give, confidence: 'mined', detail: `Mined for a ${window.toLowerCase()} train such as the ${hit[5]} (data for ${extra.splits.meta.generatedFor}). Check each ticket's restriction for your train.` });
    }
  }

  // Drop repeats of the same price and tickets, cheapest first
  const seenKeys = new Set();
  out.rows = rows.filter((r) => {
    const k = `${r.kind}|${r.title}|${r.newPence}|${r.giveUp[0] || ''}`;
    if (seenKeys.has(k)) return false;
    seenKeys.add(k);
    return true;
  }).sort((a, b) => a.newPence - b.newPence || (a.kind < b.kind ? -1 : 1));
  out.notes.push(out.rows.length ? 'Check the conditions on the ticket before you buy. Quota fares are not predicted.' : 'No cheaper published option for this journey at this time.');
  return out;
}
