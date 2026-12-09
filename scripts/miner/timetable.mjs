// CIF timetable loader for the anomaly miner (RSPS5046). Build-time only, zero dependencies.
//
// Known limits:
// - Associations (AA) are not applied: each portion of a dividing or joining train, and each side of an NP
//   "next working", stays its own train, so through journeys that rely on an association are missed.
// - Trains belong to the date they START. Those that left on the previous day and call after midnight are absent.
// - ZTR (manual trains: ferries, coaches and similar) is not read.
import { createReadStream } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const DAY = 1440;
const STP_RANK = { C: 0, N: 1, O: 1, P: 2 };
// P = permanent passenger, 1 = STP passenger. Buses (B, 5), ships (S, 4), freight and trips are excluded.
const PUBLIC_STATUS = new Set(['P', '1']);
// Excludes unadvertised (OU, XU), staff (OS), empty stock (EE, EL, ES) and buses (BR, BS).
const PUBLIC_CATEGORY = new Set(['OL', 'OO', 'OW', 'XC', 'XD', 'XI', 'XR', 'XX', 'XZ']);
// MSN gives the high-speed/international platforms their own main CRS; the app has one St Pancras.
const CRS_ALIAS = { SPX: 'STP', SPL: 'STP' };

const iso = (d) => d.toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));

/** Bank holiday Mondays in England and Wales, including substitute days; one-off holidays are not known. */
export function bankHolidayMondays(year) {
  const firstMonday = (m) => utc(year, m, 1 + ((8 - utc(year, m, 1).getUTCDay()) % 7));
  const lastMonday = (m) => {
    const end = utc(year, m, 31);
    return utc(year, m, 31 - ((end.getUTCDay() + 6) % 7));
  };
  // Anonymous Gregorian computus.
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  const out = [utc(year, Math.floor(n / 31), (n % 31) + 2), firstMonday(5), lastMonday(5), lastMonday(8)];
  // New Year's Day falls on, or is moved to, a Monday when 1 January is a Saturday, Sunday or Monday.
  for (const d of [1, 2, 3]) if (utc(year, 1, d).getUTCDay() === 1) out.push(utc(year, 1, d));
  // Christmas and Boxing Day: a Monday from 25 to 28 December is always a holiday or a substitute.
  for (const d of [25, 26, 27, 28]) if (utc(year, 12, d).getUTCDay() === 1) out.push(utc(year, 12, d));
  return out.map(iso).sort();
}

async function findFile(dir, suffix) {
  const re = new RegExp(`^RJTTF(\\d+)\\.?${suffix}(\\.txt)?$`, 'i');
  const hits = (await readdir(dir)).filter((f) => re.test(f)).sort();
  if (!hits.length) throw new Error(`No RJTTF*${suffix} file in ${dir}`);
  const name = hits.at(-1);
  return { path: join(dir, name), sequence: name.match(re)[1] };
}

/** MSN -> Map(TIPLOC -> main CRS). Columns 44-46 hold the subsidiary CRS, 50-52 the main one. */
export function parseMsn(text) {
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('A    ') || line.includes('FILE-SPEC=')) continue;
    const tiploc = line.slice(36, 43).trim();
    const main = line.slice(49, 52);
    const crs = /^[A-Z]{3}$/.test(main) ? main : line.slice(43, 46);
    if (tiploc && /^[A-Z]{3}$/.test(crs)) map.set(tiploc, CRS_ALIAS[crs] ?? crs);
  }
  return map;
}

/** Yields arrays of lines, so the per-line cost is not an async hop. */
async function* lineBlocks(path) {
  let carry = '';
  for await (const chunk of createReadStream(path, { encoding: 'latin1', highWaterMark: 1 << 22 })) {
    const text = carry + chunk;
    const end = text.lastIndexOf('\n') + 1;
    carry = text.slice(end);
    yield text.slice(0, end);
  }
  if (carry) yield carry + '\n';
}

const hhmm = (s) => (/^\d{4}$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(2)) : null);

/** Public time, or null. '0000' only counts as midnight when the working time is within 15 minutes of it. */
function publicTime(pub, working) {
  const t = hhmm(pub);
  if (t !== 0) return t;
  const w = hhmm(working.slice(0, 4));
  return w !== null && (w <= 15 || w >= DAY - 15) ? 0 : null;
}

function activities(field) {
  const set = new Set();
  for (let i = 0; i < field.length; i += 2) {
    const code = field.slice(i, i + 2).trim();
    if (code) set.add(code);
  }
  return set;
}

/** Every station the train calls at or passes, in order (CIF lists passing points), for via / not-via route checks. */
function buildPath(body, tiplocCrs) {
  const path = [];
  for (const line of body) {
    if (line[0] !== 'L') continue;
    const crs = tiplocCrs.get(line.slice(2, 9).trim());
    if (crs && path.at(-1) !== crs) path.push(crs);
  }
  return path;
}

/** Builds the public calls of one schedule from its LO/LI/CR/LT lines. */
function buildCalls(body, category, tiplocCrs, unmapped) {
  const calls = [];
  let offset = 0;
  let last = null;
  let isPublic = PUBLIC_CATEGORY.has(category);
  const roll = (t) => {
    if (t === null) return null;
    if (last !== null && t + offset < last - DAY / 2) offset += DAY;
    last = t + offset;
    return last;
  };
  let arrPublic = isPublic;
  for (const line of body) {
    const type = line.slice(0, 2);
    if (type === 'CR') {
      // Applies from the next location's departure onwards.
      isPublic = PUBLIC_CATEGORY.has(line.slice(10, 12));
      continue;
    }
    let arr = null, dep = null, act;
    if (type === 'LO') {
      act = activities(line.slice(29, 41));
      dep = publicTime(line.slice(15, 19), line.slice(10, 15));
    } else if (type === 'LI') {
      act = activities(line.slice(42, 54));
      arr = publicTime(line.slice(25, 29), line.slice(10, 15));
      dep = publicTime(line.slice(29, 33), line.slice(15, 20));
    } else {
      act = activities(line.slice(25, 37));
      arr = publicTime(line.slice(15, 19), line.slice(10, 15));
    }
    const both = act.has('T') || (act.has('R') && !act.has('D') && !act.has('U'));
    const setDown = type !== 'LO' && arrPublic && (both || act.has('D') || act.has('TF'));
    const pickUp = type !== 'LT' && isPublic && (both || act.has('U') || act.has('TB'));
    arrPublic = isPublic;
    // Roll both times even when one is not public, so the clock stays right past midnight.
    arr = roll(arr);
    dep = roll(dep);
    if (!setDown) arr = null;
    if (!pickUp) dep = null;
    if (act.has('N') || (arr === null && dep === null)) continue;
    const tiploc = line.slice(2, 9).trim();
    const crs = tiplocCrs.get(tiploc);
    if (!crs) {
      unmapped.set(tiploc, (unmapped.get(tiploc) ?? 0) + 1);
      continue;
    }
    const prev = calls.at(-1);
    if (prev?.crs === crs) {
      // Two timing points at one station (for example a platform change after reversing).
      prev.arr ??= arr;
      prev.dep = dep ?? prev.dep;
    } else {
      calls.push({ crs, arr, dep, pickUp: false, setDown: false });
    }
    const call = calls.at(-1);
    call.pickUp = call.dep !== null;
    call.setDown = call.arr !== null;
  }
  return calls;
}

/**
 * Public passenger trains that start on each date in `dates` and call at two or more of `appCrs`,
 * streaming the MCA file once across all requested dates.
 * @param {{ dir: string, dates: string[], appCrs: Iterable<string> }} options
 */
export async function loadTrainsByDate({ dir, dates, appCrs }) {
  const contexts = dates.map((date) => {
    const day = new Date(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(day.getTime())) throw new Error(`Bad date: ${date}`);
    return {
      date,
      ymd: date.slice(2).replaceAll('-', ''),
      dayCol: 21 + ((day.getUTCDay() + 6) % 7), // the mask starts on Monday
      holiday: bankHolidayMondays(day.getUTCFullYear()).includes(date),
      byUid: new Map(), // uid -> { rank, train|null }
      schedulesOnDate: 0,
      duplicates: 0,
      current: null,
    };
  });
  const app = new Set([...appCrs].map((c) => CRS_ALIAS[c] ?? c));

  const mca = await findFile(dir, 'MCA');
  const msn = await findFile(dir, 'MSN');
  const tiplocCrs = parseMsn(await readFile(msn.path, 'latin1'));
  const unmapped = new Map();

  const finishCtx = (ctx) => {
    const { uid, rank, bs, toc, body } = ctx.current;
    ctx.current = null;
    ctx.schedulesOnDate++;
    const prev = ctx.byUid.get(uid);
    if (prev && prev.rank < rank) return;
    if (prev && prev.rank === rank) ctx.duplicates++;
    let train = null;
    if (rank > 0 && PUBLIC_STATUS.has(bs[29]) && !(ctx.holiday && bs[28] === 'X')) {
      const calls = buildCalls(body, bs.slice(30, 32), tiplocCrs, unmapped);
      const hits = new Set();
      for (const c of calls) if (app.has(c.crs)) hits.add(c.crs);
      if (hits.size >= 2) train = { uid, headcode: bs.slice(32, 36).trim(), toc, calls, path: buildPath(body, tiplocCrs) };
    }
    ctx.byUid.set(uid, { rank, train });
  };
  const finishAll = () => {
    for (const ctx of contexts) if (ctx.current) finishCtx(ctx);
  };

  for await (const text of lineBlocks(mca.path)) {
    let pos = 0;
    while (pos < text.length) {
      const nl = text.indexOf('\n', pos);
      const c0 = text.charCodeAt(pos);
      const c1 = text.charCodeAt(pos + 1);
      if (c0 === 66 && c1 === 83) { // BS: a new schedule, checked on dates and days before anything is copied
        finishAll();
        const from = text.slice(pos + 9, pos + 15);
        const to = text.slice(pos + 15, pos + 21);
        if (text[pos + 2] !== 'D') {
          let bs = null;
          let rank;
          for (const ctx of contexts) {
            if (from <= ctx.ymd && ctx.ymd <= to && text[pos + ctx.dayCol] === '1') {
              if (bs === null) {
                bs = text.slice(pos, nl).replace('\r', '').padEnd(80);
                rank = STP_RANK[bs[79]];
                if (rank === undefined) throw new Error(`Unknown STP indicator in: ${bs}`);
              }
              ctx.current = { uid: bs.slice(3, 9), rank, bs, toc: '', body: [] };
            }
          }
        }
      } else if (c0 === 66 && c1 === 88) { // BX
        const toc = text.slice(pos + 11, pos + 13).trim();
        for (const ctx of contexts) if (ctx.current) ctx.current.toc = toc;
      } else if (c0 === 76 || (c0 === 67 && c1 === 82)) { // LO LI LT CR
        const line = text.slice(pos, nl);
        for (const ctx of contexts) if (ctx.current) ctx.current.body.push(line);
      } else {
        finishAll();
        if (c0 === 84 && c1 === 73) { // TI: fallback CRS for TIPLOCs that are missing from MSN
          const tiploc = text.slice(pos + 2, pos + 9).trim();
          const crs = text.slice(pos + 53, pos + 56);
          if (!tiplocCrs.has(tiploc) && /^[A-Z]{3}$/.test(crs)) tiplocCrs.set(tiploc, CRS_ALIAS[crs] ?? crs);
        }
      }
      pos = nl + 1;
    }
  }
  finishAll();

  const unmappedTiplocs = Object.fromEntries([...unmapped].sort(([a], [b]) => (a < b ? -1 : 1)));
  const out = {};
  for (const ctx of contexts) {
    const trains = [];
    let cancelled = 0;
    for (const { rank, train } of ctx.byUid.values()) {
      if (rank === 0) cancelled++;
      if (train) trains.push(train);
    }
    trains.sort((a, b) => (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0));
    out[ctx.date] = {
      trains,
      meta: {
        date: ctx.date,
        sequence: mca.sequence,
        schedulesOnDate: ctx.schedulesOnDate,
        cancelled,
        duplicates: ctx.duplicates,
        trains: trains.length,
        unmappedTiplocs,
      },
    };
  }
  return out;
}

/**
 * Public passenger trains that start on `date` and call at two or more of `appCrs`.
 * @param {{ dir: string, date: string, appCrs: Iterable<string> }} options
 */
export async function loadTrains({ dir, date, appCrs }) {
  const res = await loadTrainsByDate({ dir, dates: [date], appCrs });
  return res[date];
}
