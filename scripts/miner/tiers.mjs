// Per-pair ticket tiers for the runtime stacked solver (build time only).
// For one station pair, tests every one-way ticket against the real direct trains of the sample days (with the miner's
// route and restriction rules) and returns the tiers in the planner's shape: price, restriction code and the departure
// minutes each ticket is barred from, by operator. `checkTier` in journey-planner.js reads them unchanged.

/** Barred departure ranges in minutes. They stretch to the nearest allowed train, so times between trains stay barred. */
export function barredRanges(okByMinute) {
  const ranges = [];
  let lastOk = -1;
  let barred = false;
  for (const [minute, ok] of [...okByMinute].sort((a, b) => a[0] - b[0])) {
    if (!ok) {
      barred = true;
      continue;
    }
    if (barred) ranges.push([lastOk + 1, minute - 1]);
    barred = false;
    lastOk = minute;
  }
  if (barred) ranges.push([lastOk + 1, 1439]);
  return ranges;
}

const isBarred = (ranges, m) => ranges.some(([a, b]) => m >= a && m <= b);
const BUSY = 10; // departures at different times
// Evening Out and Sunday Out are lists of trains that cannot be checked
const SKIP = new Set(['EVB', 'SUB']);

/**
 * @param {object} p
 * @param {object} p.book fare book from loadFares
 * @param {{type:'weekday'|'weekend', date:string, validity:object, trains:object[]}[]} p.days
 * @param {string} p.from CRS
 * @param {string} p.to CRS
 * @param {string[]} [p.railcards] feed codes, in bit order, for the railcard mask
 * @returns {object[]} tiers, cheapest first; empty when no direct train serves the pair
 */
export function buildPairTiers({ book, days, from, to, railcards = [] }) {
  const legs = days.flatMap((day) =>
    day.trains.flatMap((train) => {
      const fromIdx = train.calls.findIndex((c) => c.crs === from && c.pickUp && c.dep != null);
      const toIdx = train.calls.findIndex((c, i) => i > fromIdx && c.crs === to && c.setDown && c.arr != null);
      return fromIdx < 0 || toIdx < 0 ? [] : [{ day, train, fromIdx, toIdx, minute: train.calls[fromIdx].dep % 1440 }];
    })
  );
  if (!legs.length) return [];
  const tickets = [];
  for (const f of book.fares(from, to).filter((x) => x.type === 'S' && !SKIP.has(x.ticket))) {
    const onRoute = legs.filter((l) => l.day.validity.routeValid({ ...l, route: f.route }).ok);
    if (!onRoute.length) continue;
    const tocs = [...new Set(onRoute.map((l) => l.train.toc))].sort();
    const barred = {};
    const usable = new Set();
    for (const type of ['weekday', 'weekend']) {
      const byToc = {};
      const seen = {};
      for (const toc of tocs) {
        const mine = onRoute.filter((l) => l.day.type === type && l.train.toc === toc);
        if (!mine.length) continue;
        const minutes = new Map();
        for (const l of mine) {
          const { ok } = l.day.validity.ticketValid({ ...l, restriction: f.restriction, ticket: f.ticket, route: f.route, direction: 'O' });
          minutes.set(l.minute, ok && minutes.get(l.minute) !== false);
        }
        seen[toc] = minutes;
        byToc[toc] = barredRanges(minutes);
      }
      // An operator with only a handful of trains follows the busier ones where its own trains agree with them
      const busy = Object.keys(seen).filter((toc) => seen[toc].size >= BUSY);
      const shared = busy.flatMap((toc) => byToc[toc]);
      for (const toc of busy.length ? Object.keys(seen).filter((t) => !busy.includes(t)) : []) {
        if ([...seen[toc]].every(([minute, ok]) => ok !== isBarred(shared, minute))) delete byToc[toc];
        else byToc[toc] = [...shared, ...byToc[toc]];
      }
      for (const toc of Object.keys(seen)) {
        const ranges = byToc[toc] || shared;
        for (const minute of seen[toc].keys()) if (!isBarred(ranges, minute)) usable.add(`${type}${toc}${minute}`);
      }
      if (Object.values(byToc).some((r) => r.length)) barred[type] = byToc;
    }
    if (!usable.size) continue;
    const all = new Set(legs.map((l) => l.train.toc));
    const mask = railcards.reduce((m, code, i) => {
      const d = book.railcardDiscount?.(f, code);
      return d ? m | (1 << i) : m;
    }, 0);
    tickets.push({
      usable,
      row: {
        ticket: f.ticket,
        name: f.name,
        price: f.pence / 100,
        code: f.restriction,
        ...(tocs.length < all.size ? { tocs } : {}),
        ...(railcards.length ? { rc: mask } : {}),
        ...barred,
      },
    });
  }
  // Leave out any ticket that another one matches or beats on price for every train it covers
  tickets.sort((a, b) => a.row.price - b.row.price || b.usable.size - a.usable.size || (a.row.ticket < b.row.ticket ? -1 : 1));
  const kept = [];
  for (const t of tickets) if (!kept.some((k) => [...t.usable].every((x) => k.usable.has(x)))) kept.push(t);
  return kept.map((t) => t.row);
}
