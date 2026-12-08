import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bankHolidayMondays, loadTrains, parseMsn } from '../scripts/miner/timetable.mjs';

/** Builds an 80-column record from [column, text] pairs (zero-based columns). */
function rec(...parts) {
  let line = '';
  for (const [col, text] of parts) line = line.padEnd(col) + text;
  return line.padEnd(80);
}
const bs = (uid, { from = '261213', to = '270514', days = '1111100', bhx = ' ', status = 'P', cat = 'OO', stp = 'P' } = {}) =>
  rec([0, 'BSN'], [3, uid], [9, from], [15, to], [21, days], [28, bhx], [29, status], [30, cat], [32, '1A23'], [79, stp]);
const bx = (toc) => rec([0, 'BX'], [11, toc], [13, 'Y']);
const lo = (tpl, t, act = 'TB') => rec([0, 'LO'], [2, tpl], [10, t], [15, t], [29, act]);
const li = (tpl, arr, dep, act = 'T', wArr = arr, wDep = dep) =>
  rec([0, 'LI'], [2, tpl], [10, wArr], [15, wDep], [25, arr], [29, dep], [42, act]);
const lt = (tpl, t, act = 'TF') => rec([0, 'LT'], [2, tpl], [10, t], [15, t], [25, act]);
const cr = (tpl, cat) => rec([0, 'CR'], [2, tpl], [10, cat]);
const msn = (name, tpl, sub, main) => rec([0, 'A'], [5, name], [35, '2'], [36, tpl], [43, sub], [49, main]);

const MSN = [
  'A                             FILE-SPEC=05 1.00 17/11/26 18.08.01   26',
  msn('MILTON KEYNES CENTRAL', 'MKNSCEN', 'MKC', 'MKC'),
  msn('WATFORD JUNCTION', 'WATFDJ', 'WFJ', 'WFJ'),
  msn('LONDON EUSTON', 'EUSTON', 'EUS', 'EUS'),
  msn('LONDON ST PANCRAS', 'STPX', 'STP', 'STP'),
  msn('LONDON ST PANCRAS LL', 'STPXBOX', 'SPL', 'STP'),
  msn('LONDON ST PANCRAS INTL', 'STPANCI', 'SPX', 'SPX'),
  msn('READING 4/5/6', 'RDNG4AB', 'RDZ', 'RDG'),
  'L    LONDON EUSTON                  EUSTON',
].join('\r\n');

const simple = (uid, opts, toc = 'LM') => [bs(uid, opts), bx(toc), lo('MKNSCEN', '0900'), lt('EUSTON', '0940')];

async function load(t, lines, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'miner-tt-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'RJTTF999MSN.txt'), MSN);
  const ti = rec([0, 'TI'], [2, 'TIONLY'], [53, 'HRW']);
  await writeFile(join(dir, 'RJTTF999MCA.txt'), [rec([0, 'HD']), ti, ...lines, 'ZZ'.padEnd(80)].join('\r\n'));
  return loadTrains({ dir, date: '2027-01-12', appCrs: ['MKC', 'WFJ', 'EUS', 'HRW'], ...options });
}

test('MSN maps sub-TIPLOCs to the main CRS', () => {
  const map = parseMsn(MSN);
  for (const tiploc of ['STPX', 'STPXBOX', 'STPANCI']) assert.equal(map.get(tiploc), 'STP');
  assert.equal(map.get('RDNG4AB'), 'RDG');
  assert.equal(map.size, 7);
});

test('builds a train with its BX operator, TI fallback CRS and passing points only in its path', async (t) => {
  const { trains, meta } = await load(t, [
    bs('A00001'), bx('LM'), lo('MKNSCEN', '0900'),
    li('WATFDJ', '0000', '0000', '', '', ''), li('TIONLY', '0930', '0931'), lt('EUSTON', '0940'),
  ]);
  assert.equal(meta.sequence, '999');
  assert.deepEqual(trains, [{
    uid: 'A00001', headcode: '1A23', toc: 'LM',
    calls: [
      { crs: 'MKC', arr: null, dep: 540, pickUp: true, setDown: false },
      { crs: 'HRW', arr: 570, dep: 571, pickUp: true, setDown: true },
      { crs: 'EUS', arr: 580, dep: null, pickUp: false, setDown: true },
    ],
    path: ['MKC', 'WFJ', 'HRW', 'EUS'],
  }]);
});

test('STP precedence does not depend on file order and respects dates and days', async (t) => {
  const short = { from: '270112', to: '270112', days: '0100000' };
  const { trains, meta } = await load(t, [
    ...simple('C00001'), bs('C00001', { ...short, stp: 'C' }), // cancelled
    bs('C00002', { ...short, stp: 'C' }), ...simple('C00002'), // cancelled, with C first
    ...simple('C00003'), bs('C00003', { from: '270113', to: '270113', days: '0010000', stp: 'C' }), // another day
    ...simple('O00001', { ...short, stp: 'O' }, 'VT'), ...simple('O00001'), // overlay wins
    ...simple('O00002'), ...simple('O00002', { ...short, status: 'B', cat: 'BR', stp: 'O' }), // replaced by a bus
    ...simple('N00001', { ...short, status: '1', stp: 'N' }), // new STP train
    ...simple('W00001', { days: '1011111' }), // not on Tuesdays
    ...simple('W00002', { to: '270111' }), // expired
  ]);
  assert.deepEqual(trains.map((x) => [x.uid, x.toc]), [['C00003', 'LM'], ['N00001', 'LM'], ['O00001', 'VT']]);
  assert.equal(meta.cancelled, 2);
});

test('keeps public passenger trains only', async (t) => {
  const { trains } = await load(t, [
    ...simple('P00001', { cat: 'XX' }), ...simple('P00002', { cat: 'EE' }), ...simple('P00003', { cat: 'OU' }),
    ...simple('P00004', { status: 'B', cat: 'BR' }), ...simple('P00005', { status: 'S', cat: '  ' }),
    ...simple('P00006', { status: '5', cat: 'BR' }),
    bs('P00007'), bx('LM'), lo('MKNSCEN', '0900'), li('WATFDJ', '0920', '0921'), cr('EUSTON', 'EE'),
    li('EUSTON', '0940', '0950'), lt('TIONLY', '1000'), // runs empty after Euston
  ]);
  assert.deepEqual(trains.map((x) => x.uid), ['P00001', 'P00007']);
  assert.deepEqual(trains[1].calls.map((c) => [c.crs, c.arr, c.dep]), [['MKC', null, 540], ['WFJ', 560, 561], ['EUS', 580, null]]);
});

test('activity codes: set down only, pick up only, request and not advertised', async (t) => {
  const run = (uid, act) => [bs(uid), bx('VT'), lo('MKNSCEN', '0900'), li('WATFDJ', '0920', '0922', act), lt('EUSTON', '0940')];
  const { trains } = await load(t, [
    ...run('A1    ', 'D'), ...run('A2    ', 'U'), ...run('A3    ', 'R'), ...run('A4    ', 'T N'), ...run('A5    ', '-DT'),
  ]);
  const wfj = trains.map((x) => x.calls.find((c) => c.crs === 'WFJ')).map((c) => c && [c.arr, c.dep, c.pickUp, c.setDown]);
  assert.deepEqual(wfj, [
    [560, null, false, true], [null, 562, true, false], [560, 562, true, true], undefined, [560, 562, true, true],
  ]);
});

test('times continue past midnight and a genuine midnight call is kept', async (t) => {
  const { trains } = await load(t, [
    bs('M00001'), bx('LM'), lo('MKNSCEN', '2340'), li('WATFDJ', '0000', '0000', 'T', '2359H', '0000H'), lt('EUSTON', '0020'),
    bs('M00002'), bx('LM'), lo('MKNSCEN', '0900'), li('WATFDJ', '0000', '0000', 'T', '0920', '0922'), lt('EUSTON', '0940'),
  ]);
  assert.deepEqual(trains[0].calls.map((c) => [c.arr, c.dep]), [[null, 1420], [1440, 1440], [1460, null]]);
  assert.deepEqual(trains[1].calls.map((c) => c.crs), ['MKC', 'EUS']);
});

test('bank holiday Mondays stop schedules marked X', async (t) => {
  assert.deepEqual(bankHolidayMondays(2027), ['2027-03-29', '2027-05-03', '2027-05-31', '2027-08-30', '2027-12-27']);
  assert.deepEqual(bankHolidayMondays(2028).slice(0, 2), ['2028-01-03', '2028-04-17']);
  const lines = [...simple('B00001', { bhx: 'X' }), ...simple('B00002')];
  const uids = async (date) => (await load(t, lines, { date })).trains.map((x) => x.uid);
  assert.deepEqual(await uids('2027-05-03'), ['B00002']);
  assert.deepEqual(await uids('2027-05-10'), ['B00001', 'B00002']);
});

const REAL = fileURLToPath(new URL('../data/timetable_full', import.meta.url));
test('real data: a normal Tuesday', { skip: !existsSync(REAL) && 'data/timetable_full is absent' }, async () => {
  const { trains } = await loadTrains({ dir: REAL, date: '2027-01-12', appCrs: ['MKC', 'EUS', 'BDM', 'STP', 'BTN', 'RDG', 'WAT'] });
  const direct = (a, b, toc) => trains.filter((x) => {
    const i = x.calls.findIndex((c) => c.crs === a && c.pickUp);
    return x.toc === toc && i >= 0 && x.calls.slice(i + 1).some((c) => c.crs === b && c.setDown);
  }).length;
  for (const pair of [['MKC', 'EUS', 'VT'], ['MKC', 'EUS', 'LM'], ['BDM', 'BTN', 'TL'], ['RDG', 'WAT', 'SW']]) {
    assert.ok(direct(...pair) >= 20, pair.join(' '));
  }
});
