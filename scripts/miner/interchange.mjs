// Minimum connection times (MSN / ALF) and 1-change itinerary builder (TICK-P09-05).
// Build-time only, pure ESM, zero runtime dependencies.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Conservative default minimum connection time (minutes) when a station has no MSN MCT entry. */
export const DEFAULT_MCT_MINUTES = 5;

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const hhmm = (s) => (/^\d{4}$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(2)) : null);

async function findOptionalFile(dir, suffix) {
  const re = new RegExp(`^RJTTF(\\d+)\\.?${suffix}(\\.txt)?$`, 'i');
  const hits = (await readdir(dir)).filter((f) => re.test(f)).sort();
  return hits.length ? join(dir, hits.at(-1)) : null;
}

/**
 * Parses official station Minimum Connection Times (minutes) from a CIF MSN file (`RJTTF*.MSN.txt`).
 * Columns (0-indexed): 43..46 subsidiary CRS, 49..52 main CRS, 63..65 minimum change time (minutes).
 * Maps `SPL` -> `STP` (matching timetable.mjs) without letting international `SPX` (35m) overwrite domestic `STP` (15m).
 * @param {string} text
 * @returns {Map<string, number>} CRS -> MCT minutes
 */
export function parseMsnConnectionTimes(text) {
  const map = new Map();
  if (!text) return map;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('A    ') || line.includes('FILE-SPEC=')) continue;
    const main = line.slice(49, 52);
    const sub = line.slice(43, 46);
    const raw = /^[A-Z]{3}$/.test(main) ? main : sub;
    if (!/^[A-Z]{3}$/.test(raw)) continue;
    const crs = raw === 'SPL' ? 'STP' : raw;
    const mctStr = line.slice(63, 65).trim();
    if (!/^\d+$/.test(mctStr)) continue;
    const mins = Number(mctStr);
    if (mins <= 0) continue;
    const prev = map.get(crs);
    if (prev === undefined || mins > prev) map.set(crs, mins);
  }
  return map;
}

/**
 * Parses inter-station Additional Link File (`RJTTF*.ALF.txt`) fixed-link transfer durations.
 * @param {string} text
 * @returns {Array<{ mode: string, from: string, to: string, minutes: number, start: number|null, end: number|null, priority: number|null, days: string|null }>}
 */
export function parseAlfLinks(text) {
  const links = [];
  if (!text) return links;
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('/') || !line.startsWith('M=')) continue;
    const kv = {};
    for (const part of line.split(',')) {
      const eq = part.indexOf('=');
      if (eq > 0) kv[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
    }
    const mins = Number(kv.T);
    if (!kv.M || !kv.O || !kv.D || !Number.isFinite(mins) || mins < 0) continue;
    links.push({
      mode: kv.M,
      from: kv.O,
      to: kv.D,
      minutes: mins,
      start: kv.S ? hhmm(kv.S) : null,
      end: kv.E ? hhmm(kv.E) : null,
      priority: kv.P != null && /^\d+$/.test(kv.P) ? Number(kv.P) : null,
      days: kv.R || null,
    });
  }
  return links;
}

/**
 * Loads official MCT and ALF tables from a CIF `timetable_full` directory.
 * @param {{ dir: string }} options
 */
export async function loadConnectionTimes({ dir }) {
  const [msnPath, alfPath] = await Promise.all([findOptionalFile(dir, 'MSN'), findOptionalFile(dir, 'ALF')]);
  if (!msnPath) throw new Error(`No RJTTF*MSN file in ${dir}`);
  const [msnText, alfText] = await Promise.all([
    readFile(msnPath, 'latin1'),
    alfPath ? readFile(alfPath, 'latin1') : Promise.resolve(''),
  ]);
  const mctByCrs = parseMsnConnectionTimes(msnText);
  const alfLinks = parseAlfLinks(alfText);
  return {
    mctByCrs,
    alfLinks,
    minConnectionMinutes: (crs, fallback = DEFAULT_MCT_MINUTES) => getMinConnectionTime(mctByCrs, crs, fallback),
  };
}

/**
 * Resolves minimum connection time (minutes) at `crs` from a Map, object, function, number, or loader result,
 * falling back conservatively to `DEFAULT_MCT_MINUTES` (5 min) when no station MCT exists.
 */
export function getMinConnectionTime(source, crs, fallback = DEFAULT_MCT_MINUTES) {
  if (typeof source === 'number' && Number.isFinite(source)) return source;
  if (typeof source === 'function') {
    const val = source(crs);
    return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  }
  const table = source?.mctByCrs ?? source;
  if (table instanceof Map) {
    const val = table.get(crs);
    return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  }
  if (table && typeof table === 'object') {
    const val = table[crs];
    return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  }
  return fallback;
}

const canBoard = (c) => c && c.pickUp !== false && c.dep != null;
const canAlight = (c) => c && c.setDown !== false && c.arr != null;

function passesWindow(windowCheck, info) {
  if (!windowCheck) return true;
  if (typeof windowCheck === 'function') return Boolean(windowCheck(info));
  if (Array.isArray(windowCheck)) return info.dep >= windowCheck[0] && info.dep <= windowCheck[1];
  if (typeof windowCheck === 'object') {
    if (windowCheck.from != null && info.dep < windowCheck.from) return false;
    if (windowCheck.to != null && info.dep > windowCheck.to) return false;
    if (windowCheck.outBy != null && info.dep > windowCheck.outBy) return false;
    if (windowCheck.arrBy != null && info.arr > windowCheck.arrBy) return false;
  }
  return true;
}

/**
 * Finds valid 1-change itineraries from `fromCrs` to `toCrs`:
 * - Leg 1 boards at `fromCrs` and alights at `hubCrs`
 * - Leg 2 boards at `hubCrs` at least `MCT` minutes after Leg 1's arrival and alights at `toCrs`
 * - Waits no longer than `maxTransferMinutes` (default 90) at the hub
 * - Rejects self-connections, direct-past-destination double-backs, and any leg failing `validity.routeValid`
 */
export function findOneChangeItineraries({
  trains,
  fromCrs,
  toCrs,
  minTransferMinutes,
  maxTransferMinutes = 90, // bounds the search; nobody plans a 3-hour change
  route = '00000',
  windowCheck = null,
  validity = null,
}) {
  if (!Array.isArray(trains) || !trains.length || !fromCrs || !toCrs || fromCrs === toCrs) return [];

  // Index candidate second legs by hubCrs -> sorted by departure time at hubCrs.
  const secondLegsByHub = new Map();
  for (const t2 of trains) {
    if (!t2?.calls?.length) continue;
    const j2 = t2.calls.findIndex((c) => c.crs === toCrs && canAlight(c));
    if (j2 <= 0) continue;
    for (let h2 = 0; h2 < j2; h2++) {
      const ch = t2.calls[h2];
      if (ch.crs === fromCrs || ch.crs === toCrs || !canBoard(ch)) continue;
      // Avoid leg 2 passing/calling back through fromCrs between hub and destination.
      let passesOrigin = false;
      for (let k = h2 + 1; k < j2; k++) {
        if (t2.calls[k].crs === fromCrs) { passesOrigin = true; break; }
      }
      if (passesOrigin) continue;
      if (validity?.routeValid && !validity.routeValid({ route, train: t2, fromIdx: h2, toIdx: j2 })?.ok) continue;
      let list = secondLegsByHub.get(ch.crs);
      if (!list) { list = []; secondLegsByHub.set(ch.crs, list); }
      list.push({ train: t2, h2, j2, dep2: ch.dep, arr2: t2.calls[j2].arr });
    }
  }
  if (!secondLegsByHub.size) return [];
  for (const list of secondLegsByHub.values()) {
    list.sort((a, b) => a.dep2 - b.dep2 || a.arr2 - b.arr2 || byText(a.train.uid, b.train.uid));
  }

  const results = [];
  for (const t1 of trains) {
    if (!t1?.calls?.length) continue;
    const i1 = t1.calls.findIndex((c) => c.crs === fromCrs && canBoard(c));
    if (i1 < 0) continue;
    const dep1 = t1.calls[i1].dep;

    for (let h1 = i1 + 1; h1 < t1.calls.length; h1++) {
      const c1h = t1.calls[h1];
      if (c1h.crs === toCrs) break; // already reached destination directly; do not double back
      if (c1h.crs === fromCrs || !canAlight(c1h)) continue;
      const hubCrs = c1h.crs;
      const candidates = secondLegsByHub.get(hubCrs);
      if (!candidates?.length) continue;

      if (validity?.routeValid && !validity.routeValid({ route, train: t1, fromIdx: i1, toIdx: h1 })?.ok) continue;

      const arr1 = c1h.arr;
      const mct = getMinConnectionTime(minTransferMinutes, hubCrs, DEFAULT_MCT_MINUTES);
      const earliestDep2 = arr1 + mct;

      // Binary search first candidate with dep2 >= earliestDep2.
      let lo = 0;
      let hi = candidates.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (candidates[mid].dep2 < earliestDep2) lo = mid + 1;
        else hi = mid;
      }

      for (let k = lo; k < candidates.length; k++) {
        const c2 = candidates[k];
        const transferMinutes = c2.dep2 - arr1;
        if (transferMinutes > maxTransferMinutes) break;
        if (c2.train === t1 || (t1.uid && c2.train.uid === t1.uid)) continue;
        // No doubling back: leg 2 must not call where leg 1 already called (riding past the change and back)
        let doubles = false;
        for (let k = c2.h2 + 1; k <= c2.j2 && !doubles; k++) {
          const crs = c2.train.calls[k].crs;
          for (let m = i1; m < h1; m++) if (t1.calls[m].crs === crs) { doubles = true; break; }
        }
        if (doubles) continue;

        const info = {
          fromCrs,
          toCrs,
          hubCrs,
          dep: dep1,
          arr: c2.arr2,
          duration: c2.arr2 - dep1,
          transferMinutes,
          minTransferMinutes: mct,
          leg1: {
            train: t1,
            uid: t1.uid,
            toc: t1.toc,
            fromCrs,
            toCrs: hubCrs,
            fromIdx: i1,
            toIdx: h1,
            dep: dep1,
            arr: arr1,
          },
          leg2: {
            train: c2.train,
            uid: c2.train.uid,
            toc: c2.train.toc,
            fromCrs: hubCrs,
            toCrs,
            fromIdx: c2.h2,
            toIdx: c2.j2,
            dep: c2.dep2,
            arr: c2.arr2,
          },
        };
        if (!passesWindow(windowCheck, info)) continue;
        results.push(info);
      }
    }
  }

  results.sort(
    (a, b) =>
      a.dep - b.dep ||
      a.arr - b.arr ||
      a.transferMinutes - b.transferMinutes ||
      byText(a.hubCrs, b.hubCrs) ||
      byText(a.leg1.uid || '', b.leg1.uid || '') ||
      byText(a.leg2.uid || '', b.leg2.uid || '')
  );
  return results;
}

/** The two trains of a 1-change itinerary joined into one journey, origin to destination, for whole-route checks. */
export function joinedJourney({ leg1, leg2 }, toc = leg1.train.toc) {
  const calls = [
    ...leg1.train.calls.slice(leg1.fromIdx, leg1.toIdx + 1),
    ...leg2.train.calls.slice(leg2.fromIdx + 1, leg2.toIdx + 1),
  ];
  const ridden = (leg) => {
    const p = leg.train.path;
    if (!p) return null;
    const a = p.indexOf(leg.fromCrs);
    const b = a < 0 ? -1 : p.indexOf(leg.toCrs, a + 1);
    return b > a ? p.slice(a, b + 1) : null;
  };
  const p1 = ridden(leg1);
  const p2 = ridden(leg2);
  const path = p1 && p2 ? [...p1, ...p2.slice(1)] : undefined;
  return { uid: `${leg1.train.uid || ''}+${leg2.train.uid || ''}`, toc, calls, path };
}

/**
 * Is a through ticket on `route` valid for the whole journey, change included? Checks the joined origin-to-destination
 * journey against the routeing rules (not each leg alone), once per operator, so an "X only" route needs both trains to
 * be X. Returns { ok, unsure?, reason }; unsure when the data cannot say.
 */
export function journeyRouteValid(validity, route, itin) {
  const tocs = [...new Set([itin.leg1.train.toc, itin.leg2.train.toc])];
  let unsure = null;
  for (const toc of tocs) {
    const train = joinedJourney(itin, toc);
    const v = validity.routeValid({ route, train, fromIdx: 0, toIdx: train.calls.length - 1 });
    if (!v?.ok && !v?.unsure) return v || { ok: false, reason: 'no answer' };
    if (!v.ok) unsure = v;
  }
  return unsure || { ok: true, reason: 'whole journey on a permitted route' };
}
