#!/usr/bin/env node
// Builds public/js/planner-fares.js: the return tickets on sale between each pair of stations in the planner, and the
// departure times each one is barred from. Reads the Rail Data Marketplace files in data/ (see README): `npm run build:planner-fares`
//
// Instead of copying restriction-code text, every ticket is tested against the real direct trains on a Tuesday and a
// weekend (with the miner's rules), so train lists, arrival times and via rules are all covered. A weekend ticket must
// pass on both days. Evening Out and Sunday Out are left out: their rules are lists of trains that cannot be checked.
import fs from 'node:fs';
import path from 'node:path';
import { loadFares } from './miner/fares.mjs';
import { loadTrains } from './miner/timetable.mjs';
import { loadValidity } from './miner/validity.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dirFares = path.join(root, 'data', 'fares_full');
const dirTimetable = path.join(root, 'data', 'timetable_full');
const dirRouteing = path.join(root, 'data', 'routeing_guide');
const out = path.join(root, 'public', 'js', 'planner-fares.js');
for (const d of [dirFares, dirTimetable, dirRouteing]) {
  if (!fs.existsSync(d)) {
    console.error(`Missing ${path.relative(root, d)}. Download the Rail Data Marketplace files first (see README).`);
    process.exit(1);
  }
}
const DAYS = { weekday: ['2027-01-12'], weekend: ['2027-01-16', '2027-01-17'] };

// The planner imports the generated file, so it has to exist before the station pairs can be read.
if (!fs.existsSync(out)) fs.writeFileSync(out, 'export const PLANNER_FARES = {};\n');
const { MULTI_TERMINUS_GROUPS } = await import('../public/js/journey-planner.js');
const pairs = Object.values(MULTI_TERMINUS_GROUPS).flatMap((p) => p.origins.map((o) => [o, p.destination]));
const crsCodes = [...new Set(pairs.flat())].sort();

const book = await loadFares({ dir: dirFares, date: DAYS.weekday[0], crsCodes });
const days = [];
for (const [type, dates] of Object.entries(DAYS)) {
  for (const date of dates) {
    const validity = await loadValidity({ dirFares, dirRouteing, date });
    const { trains } = await loadTrains({ dir: dirTimetable, date, appCrs: crsCodes });
    days.push({ type, date, validity, trains });
  }
}

/** Barred departure ranges in minutes. They stretch to the nearest allowed train, so times between trains stay barred. */
function barredRanges(okByMinute) {
  const ranges = [];
  let lastOk = -1;
  let barred = false;
  for (const [minute, ok] of [...okByMinute].sort((a, b) => a[0] - b[0])) {
    if (!ok) { barred = true; continue; }
    if (barred) ranges.push([lastOk + 1, minute - 1]);
    barred = false;
    lastOk = minute;
  }
  if (barred) ranges.push([lastOk + 1, 1439]);
  return ranges;
}

const isBarred = (ranges, m) => ranges.some(([a, b]) => m >= a && m <= b);
const BUSY = 10; // departures at different times
const SKIP = new Set(['EVB', 'SUB']);
const dropped = [];
const fares = {};
for (const [from, to] of pairs) {
  const legs = days.flatMap((day) => day.trains.flatMap((train) => {
    const fromIdx = train.calls.findIndex((c) => c.crs === from && c.pickUp && c.dep != null);
    const toIdx = train.calls.findIndex((c, i) => i > fromIdx && c.crs === to && c.setDown && c.arr != null);
    return fromIdx < 0 || toIdx < 0 ? [] : [{ day, train, fromIdx, toIdx, minute: train.calls[fromIdx].dep % 1440 }];
  }));
  const tickets = [];
  for (const f of book.fares(from, to).filter((x) => x.type === 'R' && !SKIP.has(x.ticket))) {
    const onRoute = legs.filter((l) => l.day.validity.routeValid({ ...l, route: f.route }).ok);
    if (!onRoute.length) { dropped.push(`${from}-${to} ${f.ticket} ${f.route} ${days[0].validity.routeInfo(f.route).name}`); continue; }
    const tocs = [...new Set(onRoute.map((l) => l.train.toc))].sort();
    const barred = {};
    const usable = new Set();
    for (const type of Object.keys(DAYS)) {
      const byToc = {};
      const seen = {};
      for (const toc of tocs) {
        const mine = onRoute.filter((l) => l.day.type === type && l.train.toc === toc);
        const minutes = new Map();
        for (const l of mine) {
          const { ok } = l.day.validity.ticketValid({ ...l, restriction: f.restriction, ticket: f.ticket, route: f.route, direction: 'O' });
          minutes.set(l.minute, ok && minutes.get(l.minute) !== false);
        }
        if (!mine.length) continue;
        seen[toc] = minutes;
        byToc[toc] = barredRanges(minutes);
      }
      // A handful of trains cannot show when the peak is (LNER only sets down at Stevenage late at night), so an operator
      // like that follows the busier ones. If its own trains disagree with them, its own barred times apply as well.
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
      // Operators with no bars are listed too, so the planner can tell them from operators it has no data for
      if (Object.values(byToc).some((r) => r.length)) barred[type] = byToc;
    }
    if (!usable.size) continue;
    const all = new Set(legs.map((l) => l.train.toc));
    tickets.push({
      usable,
      row: {
        ticket: f.ticket, name: f.name, price: f.pence / 100, code: f.restriction,
        ...(tocs.length < all.size ? { tocs } : {}),
        ...barred,
      },
    });
  }
  // Leave out any ticket that another one matches or beats on price for every train it covers
  tickets.sort((a, b) => a.row.price - b.row.price || b.usable.size - a.usable.size || (a.row.ticket < b.row.ticket ? -1 : 1));
  const kept = [];
  for (const t of tickets) if (!kept.some((k) => [...t.usable].every((x) => k.usable.has(x)))) kept.push(t);
  if (kept.length) fares[`${from}-${to}`] = kept.map((t) => t.row);
}

const sequence = (dir) => fs.readdirSync(dir).map((f) => /^RJ[A-Z]+(\d+)DAT/.exec(f)?.[1]).find(Boolean) || null;
const meta = {
  days: DAYS, faresSequence: sequence(dirFares), timetableSequence: sequence(dirTimetable),
  publisher: 'Rail Delivery Group', attribution: 'National Rail',
  disclaimer: 'Licensed data is provided on an "as is" basis. Neither Rail Delivery Group nor National Rail endorses Ticket Tapper.',
};
fs.writeFileSync(
  out,
  '// GENERATED by scripts/build-planner-fares.mjs. Do not edit by hand; run `npm run build:planner-fares`.\n' +
    '// Return tickets from the boarding station. weekday / weekend: by operator, the departure times (minutes after midnight) it is barred from.\n' +
    `export const PLANNER_FARES_META = ${JSON.stringify(meta)};\n` +
    `export const PLANNER_FARES = {\n${Object.entries(fares).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n')}\n};\n`
);
console.log(`Wrote ${path.relative(root, out)}: ${Object.keys(fares).length} of ${pairs.length} station pairs have fares`);
if (process.argv.includes('--verbose')) console.log(dropped.join('\n'));
