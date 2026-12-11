#!/usr/bin/env node
// Builds public/js/explain-data.js for the "Why this price?" explainer from the Rail Data Marketplace files in data/ (not in git):
// `npm run build:explain-data`. Add `--terminus-only` for pairs with a London terminus at one end, `--data-dir <dir>` for another
// data folder. TICK-P10-02, ADR-0008.
import fs from 'node:fs';
import path from 'node:path';
import { loadFares } from './miner/fares.mjs';
import { loadValidity } from './miner/validity.mjs';
import { MINE_DATE, RAILCARD_FEED_CODES, appStations, tfl } from './miner/app-context.mjs';
import { ROUTE_META, STATIONS } from '../public/js/data.js';
import { THROUGH_LINES, explainPairs, explainSourceHash } from './explain/scope.mjs';

// The three day types the restriction bars are given for (a weekday, a Saturday and a Sunday)
const DAY_DATES = { wd: MINE_DATE, sa: process.env.TT_WEEKEND_DATE || '2027-01-16', su: process.env.TT_SUNDAY_DATE || '2027-01-17' };
const root = path.resolve(import.meta.dirname, '..');
const terminusOnly = process.argv.includes('--terminus-only');
const dataFlag = process.argv.indexOf('--data-dir');
const dataRoot = dataFlag > 0 && process.argv[dataFlag + 1] ? path.resolve(process.argv[dataFlag + 1]) : path.join(root, 'data');
const dirs = { fares: path.join(dataRoot, 'fares_full'), routeing: path.join(dataRoot, 'routeing_guide') };
for (const d of Object.values(dirs)) {
  if (!fs.existsSync(d)) {
    console.error(`Missing ${path.relative(root, d)}. Download the Rail Data Marketplace files first (see README).`);
    process.exit(1);
  }
}
const generated = (dir) => {
  const f = fs.readdirSync(dir).find((n) => /DAT\.txt$/i.test(n));
  const m = f && /Generated:\s+(\d\d)\/(\d\d)\/(\d{4})/.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const sequence = (dir) => fs.readdirSync(dir).map((f) => /^RJ[A-Z]+(\d+)DAT/.exec(f)?.[1]).find(Boolean) || null;

const pairs = explainPairs(appStations, { terminusOnly });
const crsCodes = appStations.map((s) => s.crs).sort();
const railcardCodes = Object.values(RAILCARD_FEED_CODES);
const book = await loadFares({ dir: dirs.fares, date: MINE_DATE, crsCodes, railcards: railcardCodes });
const validity = {};
for (const [day, date] of Object.entries(DAY_DATES)) validity[day] = await loadValidity({ dirFares: dirs.fares, dirRouteing: dirs.routeing, date });

const tickets = {};
const routes = {};
const restrictions = {};
const tocs = {};
const fares = {};
const stationsUsed = new Set();
let fareCount = 0;
const noFares = [];
for (const [a, b] of pairs) {
  let any = false;
  for (const [from, to] of [[a, b], [b, a]]) {
    const list = book.fares(from, to);
    if (!list.length) continue;
    any = true;
    fares[`${from}${to}`] = list
      .map((f) => {
        tickets[f.ticket] ||= [f.name, f.type, f.dayOnly ? 1 : 0];
        routes[f.route] ||= null;
        if (f.restriction) restrictions[f.restriction] ||= null;
        tocs[f.toc] ||= tfl.tocName(f.toc);
        fareCount++;
        // Railcards valid on the ticket, as a bitmask over meta.railcards (feed codes)
        const cards = railcardCodes.reduce((m, c, i) => (book.railcardDiscount(f, c) != null ? m | (1 << i) : m), 0);
        // [ticket, pence, restriction, route, operator, break of journey: bit 1 out, bit 2 return, railcards]
        return [f.ticket, f.pence, f.restriction || '', f.route, f.toc, (f.boj?.out ? 1 : 0) | (f.boj?.ret ? 2 : 0), cards];
      })
      .sort((x, y) => x[1] - y[1] || (x[0] + x[3] < y[0] + y[3] ? -1 : 1));
  }
  if (any) {
    stationsUsed.add(a);
    stationsUsed.add(b);
  } else noFares.push(`${a}-${b}`);
}
const operators = {};
for (const code of Object.keys(routes)) {
  const r = validity.wd.routeInfo(code);
  routes[code] = [r.name, r.tocsOnly, r.tocsNot];
  for (const t of [...(r.tocsOnly || []), ...(r.tocsNot || [])]) operators[t] = tfl.tocName(t);
}
for (const code of Object.keys(restrictions)) {
  const info = Object.fromEntries(Object.entries(validity).map(([day, v]) => [day, v.restrictionInfo(code)]));
  // Bars with the same rule at several stations (the London termini) are grouped: [kind, 'EUS PAD ...', from, to, operators]
  const group = (list) => {
    const byRule = new Map();
    for (const [kind, loc, from, to, ops] of list) {
      const key = JSON.stringify([kind, from, to, ops]);
      if (!byRule.has(key)) byRule.set(key, { kind, locs: [], from, to, ops });
      byRule.get(key).locs.push(loc);
    }
    return [...byRule.values()].map((r) => [r.kind, r.locs.join(' '), r.from, r.to, r.ops]);
  };
  const bars = {};
  for (const [day, i] of Object.entries(info)) {
    let value = null; // nothing barred: the day is left out
    if (!i.applies) value = 0; // the restriction does not apply on that day type
    else if (i.bars.out.length || i.bars.ret.length) value = [group(i.bars.out), group(i.bars.ret)];
    if (value === null) continue;
    bars[day] = day !== 'wd' && JSON.stringify(value) === JSON.stringify(bars.wd) ? 1 : value; // 1 = same as the weekday
  }
  // [name, outward text, return text, bars by day type (absent = nothing barred, 0 = does not apply), 1 if it lists trains]
  restrictions[code] = [info.wd.name, info.wd.out, info.wd.ret, bars, info.wd.trainRules ? 1 : 0];
}

const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
const stations = Object.fromEntries(appStations.filter((s) => stationsUsed.has(s.crs)).map((s) => [s.crs, s.name]).sort(([x], [y]) => (x < y ? -1 : 1)));
const meta = {
  schemaVersion: 1,
  generatedFor: MINE_DATE,
  dayDates: DAY_DATES,
  faresSequence: sequence(dirs.fares),
  feedGenerated: generated(dirs.fares),
  corridors: [...new Set(appStations.filter((x) => stationsUsed.has(x.crs)).flatMap((x) => x.routes))].map((id) => [id, ROUTE_META[id]?.long || id]),
  throughLines: THROUGH_LINES.map((t) => [t.id, t.id === 'TL' ? 'Thameslink' : 'Elizabeth line']),
  railcards: railcardCodes,
  railcardNames: Object.keys(RAILCARD_FEED_CODES),
  outsideNetworkArea: STATIONS.filter((x) => x.networkRcArea === false && stationsUsed.has(x.crs)).map((x) => x.crs).sort(),
  sourceHash: explainSourceHash(),
  terminusOnly,
  stations: Object.keys(stations).length,
  pairs: Object.keys(fares).length,
  fares: fareCount,
  basis: 'Adult standard class walk-up fares, no Railcard. Quota fares (Advance, Lumo fixed-train) are not in the feed.',
  licence:
    'Contains data from Rail Delivery Group and National Rail under the Rail Data Marketplace licence, provided "as is". Neither endorses Ticket Tapper.',
};
const lines = (o) => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
const out = path.join(root, 'public', 'js', 'explain-data.js');
fs.writeFileSync(
  out,
  '// GENERATED by scripts/build-explain-data.mjs. Do not edit by hand; run `npm run build:explain-data`.\n' +
    '// fares: "FROMTO" -> [[ticket, pence, restriction, route, operator, break of journey bits (1 out, 2 return), railcards bitmask over meta.railcards]] cheapest first\n' +
    '// tickets: code -> [name, S single or R return, 1 if a day ticket]; routes: code -> [name, operators only, operators excluded]\n' +
    '// restrictions: code -> [name, outward text, return text, bars by day type wd/sa/su, 1 if it lists trains]; a bar is [D depart, A arrive, V via; stations; from; to (minutes); operators or null]; 1 = same as weekday, 0 = does not apply\n' +
    `export const EXPLAIN_DATA = {"meta":${JSON.stringify(meta)},\n"stations":${JSON.stringify(stations)},\n"tocs":${JSON.stringify(sortKeys(tocs))},\n"operators":${JSON.stringify(sortKeys(operators))},\n` +
    `"tickets":{\n${lines(sortKeys(tickets))}\n},\n"routes":{\n${lines(sortKeys(routes))}\n},\n"restrictions":{\n${lines(sortKeys(restrictions))}\n},\n"fares":{\n${lines(fares)}\n}};\n`
);
const kb = (fs.statSync(out).size / 1024).toFixed(1);
console.log(`Wrote ${path.relative(root, out)}: ${meta.pairs} directed pairs, ${fareCount} fares, ${Object.keys(routes).length} routes, ${Object.keys(restrictions).length} restrictions, ${kb} KB`);
if (noFares.length) console.log(`No fares in the feed for ${noFares.length} in-scope pairs (e.g. ${noFares.slice(0, 6).join(', ')})`);
