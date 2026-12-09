import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { STATIONS } from '../public/js/data.js';
import { evaluateJourney, round2 } from '../public/js/engine.js';
import { RAIL_SPLITS } from '../public/js/rail-splits-data.js';
import { findRailSplit, compareRailSplit } from '../public/js/rail-splits.js';
import { priceSplitWithRailcard } from '../public/js/railcard-splits.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const FIXTURE_PATH = path.join(ROOT, 'tests', 'fixtures', 'split-benchmark.json');
const MIXED_WINDOWS = new Set(['Peak Out, Evening Back', 'Off-Peak Out, Peak Back']);
const TOLERANCE = 0.005;

function scoreRow(row, { railSplits, evaluateJourney: evalFn, stationByCrs }) {
  const refPrice = row.reference?.price;
  const railcard = row.railcard || 'None';
  const journeyType = row.journeyType;
  const travelWindow = row.travelWindow;

  if (row.reference?.usesAdvance === true) {
    return {
      id: row.id,
      corridor: row.corridor,
      route: `${row.fromCrs}-${row.toCrs}`,
      travelWindow,
      journeyType,
      railcard,
      status: 'cannot match',
      reason: 'advance-ticket-excluded',
      ourPrice: null,
      refPrice,
      diff: null,
      splitAt: [],
    };
  }

  const fromStn = stationByCrs.get(row.fromCrs);
  const toStn = stationByCrs.get(row.toCrs);
  // Mined-only journey ends (scripts/miner/extra-stations.mjs): no calculator to compare with, so take the mined split
  const minedOnly =
    (!fromStn || !toStn) && railcard === 'None'
      ? findRailSplit(railSplits, { fromCrs: row.fromCrs, toCrs: row.toCrs, travelWindow, journeyType })
      : null;
  if (minedOnly) return classify(row, minedOnly, minedOnly.price);
  if (!fromStn || !toStn) {
    return {
      id: row.id,
      corridor: row.corridor,
      route: `${row.fromCrs}-${row.toCrs}`,
      travelWindow,
      journeyType,
      railcard,
      status: 'missed',
      reason: 'station-outside-app',
      ourPrice: null,
      refPrice,
      diff: null,
      splitAt: [],
    };
  }

  const split = findRailSplit(railSplits, {
    fromCrs: row.fromCrs,
    toCrs: row.toCrs,
    travelWindow,
    journeyType,
  });

  if (!split) {
    let reason = 'no-split-found';
    if (MIXED_WINDOWS.has(travelWindow)) reason = 'no-mixed-day-split-found';
    else if (travelWindow === 'Weekend') reason = 'no-weekend-split-found';
    return {
      id: row.id,
      corridor: row.corridor,
      route: `${row.fromCrs}-${row.toCrs}`,
      travelWindow,
      journeyType,
      railcard,
      status: 'missed',
      reason,
      ourPrice: null,
      refPrice,
      diff: null,
      splitAt: [],
    };
  }

  const res = evalFn(
    {
      from: fromStn.name,
      to: toStn.name,
      railcard,
      travelWindow,
      journeyType,
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
    },
    { month: 6 }
  );
  // With a Railcard each leg is priced on its own, with its minimum fare (TICK-P09-04)
  const compared = railcard === 'None' ? compareRailSplit(res, split) : priceSplitWithRailcard(split, res);
  if (!compared) {
    return {
      id: row.id,
      corridor: row.corridor,
      route: `${row.fromCrs}-${row.toCrs}`,
      travelWindow,
      journeyType,
      railcard,
      status: 'missed',
      reason: 'through-or-calculator-cheaper',
      ourPrice: split.price,
      refPrice,
      diff: round2(split.price - refPrice),
      splitAt: split.legs.slice(0, -1).map((l) => l.to),
    };
  }

  return classify(row, compared.split, round2(compared.split.price));
}

function classify(row, split, ourPrice) {
  const refPrice = row.reference?.price;
  const railcard = row.railcard || 'None';
  const { travelWindow, journeyType } = row;
  const compared = { split };
  const diff = round2(ourPrice - refPrice);
  const splitAt = compared.split.legs.slice(0, -1).map((l) => l.to);

  if (ourPrice > refPrice + TOLERANCE) {
    return {
      id: row.id,
      corridor: row.corridor,
      route: `${row.fromCrs}-${row.toCrs}`,
      travelWindow,
      journeyType,
      railcard,
      status: 'missed',
      reason: 'dearer-than-reference',
      ourPrice,
      refPrice,
      diff,
      splitAt,
    };
  }

  return {
    id: row.id,
    corridor: row.corridor,
    route: `${row.fromCrs}-${row.toCrs}`,
    travelWindow,
    journeyType,
    railcard,
    status: ourPrice < refPrice - TOLERANCE ? 'beaten' : 'found',
    reason: null,
    ourPrice,
    refPrice,
    diff,
    splitAt,
  };
}

/**
 * Evaluates a split-ticket benchmark suite against mined splits and calculator options.
 * Advance rows (`cannot match`) are excluded from `summary.scorable`.
 */
export function scoreBenchmark(
  rows,
  { railSplits = RAIL_SPLITS, evaluateJourney: evalFn = evaluateJourney, stationByCrs } = {}
) {
  const crsMap =
    stationByCrs ||
    new Map(STATIONS.filter((s) => s.crs).map((s) => [s.crs, s]));

  const results = rows.map((row) =>
    scoreRow(row, { railSplits, evaluateJourney: evalFn, stationByCrs: crsMap })
  );

  const summary = {
    total: results.length,
    scorable: 0,
    excluded: 0,
    found: 0,
    beaten: 0,
    missed: 0,
    matched: 0,
    matchPct: 0,
    missReasons: {},
  };

  for (const r of results) {
    if (r.status === 'cannot match') {
      summary.excluded += 1;
      continue;
    }
    summary.scorable += 1;
    if (r.status === 'found') summary.found += 1;
    else if (r.status === 'beaten') summary.beaten += 1;
    else if (r.status === 'missed') {
      summary.missed += 1;
      summary.missReasons[r.reason] = (summary.missReasons[r.reason] || 0) + 1;
    }
  }

  summary.matched = summary.found + summary.beaten;
  summary.matchPct = summary.scorable
    ? Number(((summary.matched / summary.scorable) * 100).toFixed(1))
    : 0;

  return { results, summary };
}

function formatPrice(val) {
  return val == null ? '-' : `£${val.toFixed(2)}`;
}

function main() {
  const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));
  const output = scoreBenchmark(fixture.rows);

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(output, null, 2));
    return;
  }

  console.log(`Split-Ticket Benchmark (${fixture.rows.length} journeys, ${RAIL_SPLITS.meta.generatedFor})`);
  console.log('Data from National Rail, published by Rail Delivery Group, provided "as is". Neither endorses Ticket Tapper.\n');

  for (const r of output.results) {
    const tag = r.status.toUpperCase().padEnd(12);
    const reason = r.reason ? ` (${r.reason})` : '';
    console.log(
      `${tag} ${r.corridor.padEnd(4)} ${r.route} [${r.travelWindow}; ${r.journeyType}; RC=${r.railcard}] ours=${formatPrice(r.ourPrice)} ref=${formatPrice(r.refPrice)}${reason}`
    );
  }

  const s = output.summary;
  console.log('\nSummary:');
  console.log(
    `  Score: ${s.matched} / ${s.scorable} scorable (${s.matchPct}%) — found=${s.found}, beaten=${s.beaten}, missed=${s.missed}, cannot-match=${s.excluded}`
  );
  console.log('  Miss breakdown:');
  for (const [reason, count] of Object.entries(s.missReasons).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${reason}: ${count}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
