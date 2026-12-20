#!/usr/bin/env node
// Builds tests/fixtures/stack-solver-oracle.json: for real direct trains on the sample days, the calling points and what the
// miner (the build-time reference) finds as the cheapest chain of one-way tickets with 1 to 4 tickets. The solver test
// replays the same trains through the runtime solver and must match, to the penny.
// Needs the Rail Data Marketplace files in data/ (see README): `node scripts/build-stack-oracle.mjs`
import fs from 'node:fs';
import path from 'node:path';
import { loadFares } from './miner/fares.mjs';
import { loadTrains } from './miner/timetable.mjs';
import { loadValidity } from './miner/validity.mjs';
import { createPricer, createFareMemo, hhmm } from './miner/mine.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dirFares = path.join(root, 'data', 'fares_full');
const dirTimetable = path.join(root, 'data', 'timetable_full');
const dirRouteing = path.join(root, 'data', 'routeing_guide');
const DAYS = [
  { type: 'weekday', date: '2027-01-12' },
  { type: 'weekend', date: '2027-01-16' },
];
const MAX_TICKETS = 3;
const PER_JOURNEY = 24;
// Journeys where the through fare and the split fares disagree most, plus plain ones that must not change
const JOURNEYS = [
  ['WFJ', 'MKC'], ['EUS', 'MKC'], ['EUS', 'NMP'], ['WFJ', 'NMP'], ['HML', 'MKC'], ['EUS', 'RUG'],
  ['EUS', 'BHM'], ['WFJ', 'BHM'], ['MKC', 'BHM'], ['EUS', 'WFJ'], ['LBZ', 'WFJ'], ['MKC', 'EUS'], ['BHM', 'EUS'], ['NMP', 'WFJ'],
];
// The stations the runtime tickets cover (scripts/build-stack-tiers.mjs). Trains that call anywhere else on the way are left out.
const CORRIDOR = [
  'EUS', 'HRW', 'BSH', 'WFJ', 'KGL', 'APS', 'HML', 'BKM', 'TRI', 'CED', 'LBZ', 'BLY', 'MKC', 'WOL', 'NMP', 'LBK', 'RUG',
  'COV', 'CNL', 'THL', 'BKW', 'HIA', 'BHI', 'BHM',
];
const crsCodes = [...CORRIDOR].sort();

const out = { meta: { days: DAYS, maxTickets: MAX_TICKETS, corridor: CORRIDOR }, cases: [] };
const loaded = [];
for (const day of DAYS) {
  const validity = await loadValidity({ dirFares, dirRouteing, date: day.date });
  const { trains } = await loadTrains({ dir: dirTimetable, date: day.date, appCrs: crsCodes });
  loaded.push({ day, validity, trains });
}
// Pick the sample trains first, so the fares can be loaded for every station they call at
const picked = [];
for (const { day, validity, trains } of loaded) {
  for (const [from, to] of JOURNEYS) {
    const hits = trains
      .map((train) => {
        const i = train.calls.findIndex((c) => c.crs === from && c.pickUp && c.dep != null);
        const j = train.calls.findIndex((c, x) => x > i && c.crs === to && c.setDown && c.arr != null);
        return i >= 0 && j > i && train.calls.slice(i, j + 1).every((c) => CORRIDOR.includes(c.crs)) ? { train, i, j } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.train.calls[a.i].dep - b.train.calls[b.i].dep);
    // An even spread across the day, so peak, off-peak and evening are all in
    const step = Math.max(1, Math.floor(hits.length / PER_JOURNEY));
    for (const hit of hits.filter((_, n) => n % step === 0).slice(0, PER_JOURNEY)) picked.push({ day, validity, from, to, ...hit });
  }
}
// The whole train is priced, as the tickets were tested, and the answer for the stretch ridden is read off
const fareCrs = [...new Set(picked.flatMap((p) => p.train.calls.map((c) => c.crs)).concat(CORRIDOR))].sort();
const book = await loadFares({ dir: dirFares, date: DAYS[0].date, crsCodes: fareCrs });
const memo = createFareMemo();
for (const { day, validity, from, to, train, i, j } of picked) {
  const pricer = createPricer({ book, validity, out: train, ret: null, memo });
  const chains = pricer.chainsFor(train);
  const byTickets = {};
  for (let k = 1; k <= MAX_TICKETS; k++) {
    const pence = chains.cost[i][j][k];
    if (pence < chains.INF) byTickets[k] = pence;
  }
  out.cases.push({
    day: day.type,
    date: day.date,
    from,
    to,
    toc: train.toc,
    uid: train.uid,
    dep: hhmm(train.calls[i].dep),
    calls: train.calls.slice(i, j + 1).map((c) => ({
      crs: c.crs,
      arr: c.arr == null ? null : hhmm(c.arr),
      dep: c.dep == null ? null : hhmm(c.dep),
      pickUp: c.pickUp,
      setDown: c.setDown,
    })),
    miner: byTickets,
  });
}
const file = path.join(root, 'tests', 'fixtures', 'stack-solver-oracle.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(`Wrote ${path.relative(root, file)}: ${out.cases.length} trains`);
