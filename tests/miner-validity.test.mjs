import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadValidity } from '../scripts/miner/validity.mjs';

const DATE = '2027-01-12';
const t = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(2));
/** train('LM', 'MKC 0900', 'EUS 0945') */
const train = (toc, ...stops) => ({
  uid: 'C00001', toc, calls: stops.map((s) => ({ crs: s.slice(0, 3), arr: t(s.slice(4)), dep: t(s.slice(4)) })),
});
const header = (code, out, ret, types = 'NN') => `RRHC${code}${'TEST'.padEnd(30)}${out.padEnd(50)}${ret.padEnd(50)}${types}Y`;
const route = (code, name) => `RR${code}311229990101201801012018${name.padEnd(16)}${name}`;

const RST = [
  'RRDC0111202606032027', 'RRDF0703202731122999',
  header('MK', 'NOT FOR ARR LDN BEFORE 1300', 'NO DEPART LONDON BEFORE 1030 & 1600-1900'),
  'RHDCMK01020402YYYYYNN',
  'RTRCMK0001O04301259AEUSTAN', 'RTRCMK0001R04301029DEUSTAN', 'RTRCMK0002R16001859DEUSTAN',
  'RTRFMK0001O00012359AEUSTAN', // future file: must be ignored
  header('B1', 'VALID AFTER 0929 MON-FRI', 'VALID AFTER 0929 MON-FRI', 'PP'),
  'RTRCB10001O04300929D   TAN', 'RTRCB10002O04301000DBLYTAN',
  header('WE', 'RESTRICTIONS APPLY', ''), 'RHDCWE01020402NNNNNYY', 'RTRCWE0001O00012359D   TAN',
  header('TT', 'PEAK', ''), 'RTRCTT0001O00012359D   TAN', 'RTTCTT0001OVT',
  'RTRCTT0002O00012359D   TAN', 'RTDCTT0002O02010301YYYYYYY',
  header('SN', 'NOT ON CERTAIN TRAINS', ''), 'RSRCSNC00001ONN',
  header('SP', 'VALID ON CERTAIN TRAINS', '', 'PP'), 'RSRCSPC00001ONN',
  header('XX', 'PEAK RESTRICTIONS APPLY', 'BY ANY TRAIN'),
  header('AD', 'VALID ON DATE&TRAIN SHOWN ONLY', ''),
  'RCACWKEI      01010131NNNNNYY',
];
const RTE = [
  route('00000', 'ANY PERMITTED'), route('00023', 'LNR ONLY'), route('00469', 'AVANTI ONLY'),
  route('00481', 'LNER TRAINS ONLY'), route('00500', 'NOT GATWICK EXP'), route('00735', 'VIA STAINES'),
  route('00810', 'NOT VIA READING'), route('00100', 'VIA NOWHERE'), route('00101', 'MYSTERY ONLY'),
  route('00202', 'NOT LONDON'), route('00004', 'VIA BLACKHORS RD'), route('01476', 'LUMO STG ONLY'),
];
const RGK = [
  '00023,D,T,,N,,LM', '00023,L,3', '00469,D,T,,N,,GC', '00469,D,T,,N,,VT', '00469,L,3', '00481,D,X,,N,,GC', '00481,L,3',
  '00500,D,X,,N,,GX', '00500,L,3', '00735,D,A,SNS,N,,', '00735,L,3', '00810,D,E,RDG,N,,', '00810,L,3', '00202,L,0',
  '00004,D,L,,N,4,', '00004,L,3', '01476,D,T,,N,,LF', '01476,L,3',
];
// WAT -10- SNS -10- WKM -7- RDG; WAT -36- BSK -15- RDG
const RGD = ['WAT,SNS,10', 'SNS,WKM,10', 'WKM,RDG,7', 'WAT,BSK,36', 'BSK,RDG,15', 'BSK,SOU,30'];

async function fixture(ctx) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'miner-validity-'));
  ctx.after(() => rm(root, { recursive: true, force: true }));
  const dirFares = path.join(root, 'fares');
  const dirRouteing = path.join(root, 'routeing');
  await mkdir(dirFares);
  await mkdir(dirRouteing);
  const save = (dir, name, lines) => writeFile(path.join(dir, name), ['/!! header', ...lines, ''].join('\r\n'), 'latin1');
  await save(dirFares, 'RJFAF001RST.txt', RST);
  await save(dirFares, 'RJFAF001RTE.txt', RTE);
  await save(dirRouteing, 'RJRG0001RGK.txt', RGK);
  await save(dirRouteing, 'RJRG0001RGD.txt', RGD);
  await save(dirRouteing, 'RJRG0001RGC.txt', ['EUS,Y,Y', 'STP,Y,Y', 'WAT,Y,Y', 'KPA,N,Y']);
  return loadValidity({ dirFares, dirRouteing, date: DATE });
}
const checker = (v) => (restriction, direction, tr, fromIdx = 0, toIdx = tr.calls.length - 1, ticket = 'CDR') =>
  v.ticketValid({ restriction, ticket, direction, train: tr, fromIdx, toIdx }).ok;

test('arrival and departure windows, inside and outside the passenger leg', async (ctx) => {
  const ok = checker(await fixture(ctx));
  const up = (arr) => train('LM', 'MKC 1200', 'WFJ 1230', `EUS ${arr}`);
  assert.equal(ok('MK', 'O', up('1259')), false);
  assert.equal(ok('MK', 'O', up('1300')), true);
  assert.equal(ok('MK', 'O', up('1259'), 0, 1), false, 'alighting early does not escape a London arrival bar');
  const down = (dep) => train('LM', `EUS ${dep}`, 'WFJ 1910', 'MKC 1930');
  assert.equal(ok('MK', 'R', down('1859')), false);
  assert.equal(ok('MK', 'R', down('1859'), 1, 2), false, 'joining late does not escape a London departure bar');
  assert.equal(ok('MK', 'R', down('1900')), true);
  assert.equal(ok('MK', 'O', train('EM', 'LUT 1400', 'STP 1430')), false, 'no rule for this terminal');
});

test('blank location is the boarding station; its own rule outranks earlier non-London calls', async (ctx) => {
  const ok = checker(await fixture(ctx));
  const tr = train('LM', 'RUG 0900', 'BLY 0925', 'LBZ 0935', 'EUS 1010');
  assert.equal(ok('B1', 'O', tr, 0), false);
  assert.equal(ok('B1', 'O', tr, 2), true);
  assert.equal(ok('B1', 'O', train('LM', 'MKC 0940', 'BLY 0945', 'EUS 1030')), false, 'named bar while aboard');
});

test('header days, row dates, row operators, train lists and calendars', async (ctx) => {
  const ok = checker(await fixture(ctx));
  const tr = train('LM', 'MKC 1400', 'EUS 1500');
  assert.equal(ok('WE', 'O', tr), true, 'header does not apply on a Tuesday');
  assert.equal(ok('TT', 'O', tr), true, 'VT-only row, and a row dated February');
  assert.equal(ok('TT', 'O', { ...tr, toc: 'VT' }), false);
  assert.equal(ok('SN', 'O', tr), false, 'negative train list');
  assert.equal(ok('SN', 'O', { ...tr, uid: 'C00002' }), true);
  assert.equal(ok('SP', 'O', tr), false, 'positive train list is never relied on');
  assert.equal(ok('XX', 'O', tr), false, 'words but no rules');
  assert.equal(ok('XX', 'R', tr), true);
  assert.equal(ok('AD', 'O', tr), false, 'booked train only');
  assert.equal(ok('ZZ', 'O', tr), false, 'unknown code');
  assert.equal(ok('', 'O', tr), true);
  assert.equal(ok('', 'O', tr, 0, 1, 'WKE'), false, 'ticket calendar is weekends only');
});

test('routes by operator, place and mode', async (ctx) => {
  const v = await fixture(ctx);
  const ok = (code, tr) => v.routeValid({ route: code, train: tr, fromIdx: 0, toIdx: tr.calls.length - 1 }).ok;
  const lnr = train('LM', 'MKC 1400', 'EUS 1500');
  assert.equal(ok('00000', lnr), true);
  assert.equal(ok('00023', lnr), true);
  assert.equal(ok('00023', { ...lnr, toc: 'VT' }), false);
  assert.deepEqual(v.routeInfo('00469').tocsOnly, ['VT'], 'RGK also lists GC');
  assert.deepEqual(v.routeInfo('00481').tocsOnly, ['GR'], 'RGK has exclusions only');
  assert.deepEqual(v.routeInfo('01476').tocsOnly, ['LF']);
  assert.equal(ok('00500', train('GX', 'VIC 1000', 'GTW 1030')), false);
  assert.equal(ok('00500', train('SN', 'VIC 1000', 'GTW 1030')), true);
  assert.equal(ok('00735', train('SW', 'WAT 1000', 'SNS 1030', 'RDG 1100')), true);
  assert.equal(ok('00735', train('SW', 'WAT 1000', 'WKM 1100')), true, 'passes Staines without calling');
  assert.equal(ok('00735', train('SW', 'WAT 1000', 'BSK 1045')), false);
  assert.equal(ok('00810', train('SW', 'WAT 1000', 'BSK 1045')), false, 'could have run via Reading');
  assert.equal(ok('00810', train('SW', 'BSK 1000', 'SOU 1030')), true);
  assert.equal(ok('00202', lnr), false);
  for (const code of ['00100', '00101', '00004', '99999']) assert.equal(ok(code, lnr), false, code);
});

const data = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const real = { dirFares: path.join(data, 'fares_full'), dirRouteing: path.join(data, 'routeing_guide'), date: DATE };
test('real feed matches its header wording', { skip: !(existsSync(real.dirFares) && existsSync(real.dirRouteing)) }, async () => {
  const v = await loadValidity(real);
  const ok = checker(v);
  assert.match(v.restrictionInfo('MK').out, /BEFORE 1300/);
  assert.equal(ok('MK', 'O', train('LM', 'MKC 1200', 'EUS 1255')), false);
  assert.equal(ok('MK', 'O', train('LM', 'MKC 1215', 'EUS 1305')), true);
  assert.equal(ok('KM', 'O', train('LM', 'EUS 1029', 'MKC 1110')), false);
  assert.equal(ok('KM', 'O', train('LM', 'EUS 1030', 'MKC 1110')), true);
  assert.equal(ok('B1', 'O', train('TL', 'RDT 0929', 'STP 1000')), false);
  assert.equal(ok('B1', 'O', train('TL', 'RDT 0930', 'STP 1000')), true);
  assert.equal(ok('FB', 'O', train('TL', 'BDM 1200', 'STP 1300')), false, 'weekends only');
  assert.deepEqual(v.routeInfo('00789').tocsOnly, ['TL']);
});
