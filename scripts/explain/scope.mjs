// Which station pairs the fare explainer covers, and the fingerprint of the code that builds its data (TICK-P10-02, ADR-0008).
// Pure and offline: tests use it without the feed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

/**
 * Corridor pairs that only join through London: Thameslink (Midland with Brighton) and the Elizabeth line (Great Western with Great
 * Eastern). `not` lists stations on a corridor that the through line does not serve: Victoria is a Brighton terminus but not on Thameslink.
 */
export const THROUGH_LINES = [
  { id: 'TL', a: 'MML', b: 'BML', not: ['VIC'] },
  { id: 'XR', a: 'GWML', b: 'GEML', not: [] },
];

/**
 * Unordered in-scope pairs [crsA, crsB, kind] with crsA < crsB, from the calculator's stations (appStations).
 * kind: 'corridor' (a shared corridor), 'TL' or 'XR'. `terminusOnly` keeps pairs with a London terminus (order 1) at one end.
 * Whether a pair has fares is the feed's call, not this function's.
 */
export function explainPairs(stations, { terminusOnly = false } = {}) {
  const pairs = [];
  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const [a, b] = stations[i].crs < stations[j].crs ? [stations[i], stations[j]] : [stations[j], stations[i]];
      if (terminusOnly && a.order !== 1 && b.order !== 1) continue;
      let kind = a.routes.some((r) => b.routes.includes(r)) ? 'corridor' : null;
      for (const t of THROUGH_LINES) {
        if (!kind && !t.not.includes(a.crs) && !t.not.includes(b.crs) && ((a.routes.includes(t.a) && b.routes.includes(t.b)) || (a.routes.includes(t.b) && b.routes.includes(t.a)))) kind = t.id;
      }
      if (kind) pairs.push([a.crs, b.crs, kind]);
    }
  }
  return pairs.sort((x, y) => (x[0] + x[1] < y[0] + y[1] ? -1 : 1));
}

/**
 * Fingerprint of the code that builds public/js/explain-data.js, so a test can tell when it needs re-running. Like the miner's
 * hash it leaves out the app's fares: the raw feed is not in git.
 */
export function explainSourceHash() {
  const h = crypto.createHash('sha256');
  for (const rel of [
    'scripts/build-explain-data.mjs', 'scripts/explain/scope.mjs', 'scripts/miner/app-context.mjs', 'scripts/miner/extra-stations.mjs',
    'scripts/miner/fares.mjs', 'scripts/miner/validity.mjs',
  ]) {
    h.update(rel).update(fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'));
  }
  return h.digest('hex').slice(0, 16);
}
