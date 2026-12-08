import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFares } from '../scripts/miner/fares.mjs';

const DATE = '2027-01-12';
const ALWAYS = '3112299901012020'; // end date, then start date

const pad = (s, n) => String(s).padEnd(n);
const num = (v, n) => String(v).padStart(n, '0');
const loc = (nlc, name, crs = '') => `RL70${nlc}0${ALWAYS}0101202070 ${nlc}${pad(name, 16)}${pad(crs, 3)}00000     ${nlc}  `;
const group = (nlc, name, dates = ALWAYS) => `RG70${nlc}0${dates}01012020${pad(name, 16)}`;
const member = (nlc, station, crs, end = '31122999') => `RM70${nlc}0${end}70${station}0${crs}`;
const cluster = (id, nlc, dates = ALWAYS) => `R${id}${nlc}${dates}`;
const validity = (code, out, ret, boj) => `${code}${ALWAYS}${pad('', 20)}${out}${ret}0000  ${boj}`;
const ticket = (code, name, type, val, { cls = '2', grp = 'S', pax = '001001', resv = 'N' } = {}) =>
  `R${code}${ALWAYS}01012020${pad(name, 15)}${cls}${type}${grp}31122999${pax}001000001000NNN${val}${pad(name, 20)}1${resv}AAA 000 N00101`;
const override = (o, d, route, code, pence, { railcard = '', restriction = '', dates = ALWAYS, suppress = 'N', composite = 'Y' } = {}) =>
  `R${o}${d}${route}${pad(railcard, 3)}${code}O${dates}01012020${suppress}${num(pence, 8)}00000000${pad(restriction, 2)}${composite}NN`;

let nextFlow = 0;
// fares: { SDR: 1000, CDR: [800, 'B1'] }
function flow(o, d, route, fares, { dir = 'S', dates = ALWAYS, toc = 'LBR' } = {}) {
  const id = num(++nextFlow, 7);
  return {
    rf: `RF${o}${d}${route}000A${dir}${dates}${toc}00Y${id}`,
    rt: Object.entries(fares).map(([code, f]) => {
      const [pence, restriction = ''] = [f].flat();
      return `RT${id}${code}${num(pence, 8)}${pad(restriction, 2)}`;
    }),
  };
}

const FLOWS = [
  // Station-level and group-level fares coexist; non-walk-up products are dropped.
  flow('1000', '1072', '00000', { SDR: 3000, CDR: [2000, 'B1'], '7DS': 9000, '0AE': 100, FDR: 5000, ADV: 500, SSU: 900, SOR: 99900, ODT: 150 }),
  flow('1000', '1444', '00043', { SDR: 2900 }, { toc: 'IWC' }),
  // Travelcards and U-zones.
  flow('1000', '0035', '00000', { ODT: [2500, 'B1'] }),
  flow('Q001', '0790', '00000', { SDR: 3300 }),
  // Station flow hides the whole cluster flow on its route, but not on another route.
  flow('1000', '2000', '00000', { SDR: 700 }),
  flow('Q001', 'Q002', '00000', { SDR: 600, CDR: 500 }),
  flow('Q001', 'Q002', '00700', { SDR: 650 }),
  flow('Q009', '2000', '00800', { SDR: 1 }),
  // One flow replaced by another from the mining date.
  flow('2000', '3000', '00000', { SDS: 400 }, { dates: '1101202701012020' }),
  flow('2000', '3000', '00000', { SDS: 450 }, { dates: '3112299912012027' }),
  flow('3000', '1000', '00000', { SDS: 320, SDR: 640, CDR: 500 }, { dir: 'R' }),
  // Thameslink: 4000 is north of the core, 5000 south of it.
  flow('4000', '1072', '01000', { SDR: 1000 }, { toc: 'FCC' }),
  flow('4000', '4452', '00208', { SDR: 1200 }, { toc: 'FCC' }),
  flow('5000', '1072', '00789', { SDR: 2000 }, { toc: 'FCC' }),
  flow('5000', '1555', '00208', { SDR: 2300 }, { toc: 'FCC' }),
  flow('1000', 'H100', '00009', { SDR: 50 }),
];

const FILES = {
  LOC: [
    loc('1000', 'ALPHA', 'AAA'), loc('2000', 'BRAVO', 'BBB'), loc('3000', 'CHARLIE', 'CCC'), loc('4000', 'NORTH', 'NNN'),
    loc('5000', 'SOUTH', 'SSS'), loc('1444', 'LONDON EUSTON', 'EUS'), loc('1555', 'LONDON ST PANCRS', 'STP'),
    loc('5148', 'LONDON BRIDGE', 'LBG'), loc('1072', 'LONDON TERMINALS'), loc('4452', 'LONDON THAMESLNK'),
    loc('0035', 'LONDON ZONES 1-6'), loc('0790', 'ZONE U12*  LONDN'), loc('H100', 'BRAVO+BUS'),
    group('1072', 'LONDON TERMINALS'), group('4452', 'LONDON THAMESLNK'), group('0035', 'LONDON ZONES 1-6'),
    group('0790', 'ZONE U12*  LONDN'), group('H100', 'BRAVO+BUS'),
    ...['1072', '0035', '0790'].flatMap((g) => [member(g, '1444', 'EUS'), member(g, '1555', 'STP'), member(g, '5148', 'LBG')]),
    member('4452', '1555', 'STP'), member('4452', '5148', 'LBG'), member('H100', '2000', 'BBB'),
    member('1072', '3000', 'CCC', '21092026'),
  ],
  FSC: [cluster('Q001', '1000'), cluster('Q002', '2000'), cluster('Q009', '1000', '1101202701012020')],
  TVL: [
    validity('81', '0100', '0100', 'YY'), validity('84', '0100', '0001', 'NY'), validity('87', '0100', '0000', 'YN'),
    validity('41', '0500', '0001', 'YY'), validity('40', '0200', '0000', 'YN'),
  ],
  TTY: [
    ticket('SDS', 'ANYTIME DAY S', 'S', '87'), ticket('SDR', 'ANYTIME DAY R', 'R', '81'), ticket('CDR', 'OFF-PEAK DAY R', 'R', '81'),
    ticket('OPR', 'SUPER OFFPEAK R', 'R', '84'), ticket('SOR', 'ANYTIME R', 'R', '41'), ticket('SOS', 'ANYTIME S', 'S', '40'),
    ticket('ODT', 'OFF-PEAK TCDSTD', 'R', '81'), ticket('SSU', 'SUPER OFF PK S', 'S', '87'), ticket('0AE', 'SMART SDR', 'R', '81'),
    ticket('7DS', 'SEVEN DAY', 'N', '81'), ticket('FDR', 'ANYTIME DAY R', 'R', '81', { cls: '1' }),
    ticket('ADV', 'ADVANCE', 'S', '87', { resv: 'B' }),
    // An allowed code that the feed has turned into a promotion or a group ticket is not a walk-up fare.
    ticket('DDR', 'OFF-PEAK DAY R', 'R', '81', { grp: 'P' }), ticket('PDR', 'SUP OFFPK DAY R', 'R', '81', { pax: '003003' }),
  ],
  TOC: ['FLBRLNLONDON NORTHWESTERN        '],
  NDF: [override('1000', '3000', '00000', 'SDR', 630)],
  NFO: [
    override('1000', '3000', '00000', 'SDR', 600, { restriction: 'ZZ' }),
    override('1000', '3000', '00000', 'CDR', 99999999),
    override('1000', '3000', '00000', 'OPR', 450),
    override('1000', '3000', '00000', 'SDS', 1, { railcard: 'YNG' }),
    override('1000', '3000', '00000', 'SDS', 2, { dates: '1101202701012020' }),
    override('1000', '3000', '00000', 'SDS', 3, { composite: 'N' }),
  ],
  FFL: [...FLOWS.map((f) => f.rf), ...FLOWS.flatMap((f) => f.rt)],
};

const brief = (fares) => fares.map((f) => `${f.ticket} ${f.pence} ${f.route} ${f.oNlc}-${f.dNlc}`);

describe('fares.mjs on fixture files', () => {
  let dir;
  let book;
  const load = (date) => loadFares({ dir, date, crsCodes: ['AAA', 'BBB', 'CCC', 'NNN', 'SSS', 'EUS', 'STP', 'LBG', 'Z1'] });

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'miner-fares-'));
    for (const [type, lines] of Object.entries(FILES)) {
      await writeFile(path.join(dir, `RJFAF001${type}.txt`), ['/!! Start of file', ...lines, '/!! End of file', ''].join('\r\n'), 'latin1');
    }
    book = await load(DATE);
  });
  after(() => rm(dir, { recursive: true, force: true }));

  test('returns station and group walk-up fares only, cheapest first', () => {
    assert.deepEqual(brief(book.fares('AAA', 'EUS')), ['CDR 2000 00000 1000-1072', 'SDR 2900 00043 1000-1444', 'SDR 3000 00000 1000-1072']);
    assert.deepEqual(book.fares('AAA', 'EUS')[0], {
      ticket: 'CDR', name: 'Off-Peak Day Return', type: 'R', dayOnly: true, pence: 2000, restriction: 'B1', route: '00000',
      toc: 'LBR', oNlc: '1000', dNlc: '1072', boj: { out: true, ret: true }, flowId: '0000001',
    });
  });

  test('gives Travelcard and U-zone fares only when asked for by NLC', () => {
    assert.deepEqual(brief(book.fares('AAA', '0035')), ['ODT 2500 00000 1000-0035']);
    assert.deepEqual(brief(book.fares('AAA', '0790')), ['SDR 3300 00000 1000-0790']);
    assert.deepEqual(book.fares('AAA', 'EUS', { dest: '0790' }), book.fares('AAA', '0790'));
  });

  test('a station flow replaces the whole cluster flow on the same route only', () => {
    assert.deepEqual(brief(book.fares('AAA', 'BBB')), ['SDR 650 00700 1000-2000', 'SDR 700 00000 1000-2000']);
  });

  test('uses the flows valid on the date', async () => {
    assert.deepEqual(brief(book.fares('BBB', 'CCC')), ['SDS 450 00000 2000-3000']);
    assert.deepEqual(brief((await load('2027-01-11')).fares('BBB', 'CCC')), ['SDS 400 00000 2000-3000']);
    assert.deepEqual(book.fares('CCC', 'BBB'), []);
  });

  test('applies non-derivable fares to a reversible flow in their own direction only', () => {
    assert.deepEqual(brief(book.fares('AAA', 'CCC')), ['SDS 320 00000 1000-3000', 'OPR 450 00000 1000-3000', 'SDR 600 00000 1000-3000']);
    assert.deepEqual(brief(book.fares('CCC', 'AAA')), ['SDS 320 00000 3000-1000', 'CDR 500 00000 3000-1000', 'SDR 640 00000 3000-1000']);
    const opr = book.fares('AAA', 'CCC')[1];
    assert.deepEqual([opr.flowId, opr.dayOnly, opr.boj], [null, false, { out: false, ret: true }]);
    assert.equal(book.fares('AAA', 'CCC')[2].restriction, 'ZZ');
  });

  test('London Terminals fares do not cover crossing the Thameslink core', () => {
    assert.deepEqual(brief(book.fares('NNN', 'STP')), ['SDR 1000 01000 4000-1072', 'SDR 1200 00208 4000-4452']);
    assert.deepEqual(brief(book.fares('NNN', 'LBG')), ['SDR 1200 00208 4000-4452']);
    assert.deepEqual(brief(book.fares('SSS', 'LBG')), ['SDR 2000 00789 5000-1072']);
    assert.deepEqual(brief(book.fares('SSS', 'STP')), ['SDR 2300 00208 5000-1555']);
  });

  test('exposes lookups and rejects codes that were not loaded', () => {
    assert.equal(book.nlcOf('EUS'), '1444');
    assert.equal(book.nameOf('EUS'), 'LONDON EUSTON');
    assert.equal(book.nlcOf('Z1'), null);
    assert.deepEqual(book.stats.unknownCrs, ['Z1']);
    assert.deepEqual([...book.ticketTypes.keys()].sort(), ['CDR', 'ODT', 'OPR', 'SDR', 'SDS', 'SOR', 'SOS']);
    assert.throws(() => book.fares('AAA', 'XXX'), /Unknown station/);
    assert.throws(() => book.fares('AAA', 'H100'), /not in crsCodes/);
  });
});

const realDir = fileURLToPath(new URL('../data/fares_full', import.meta.url));
test('real feed: known corridor fares', { skip: !existsSync(realDir) && 'data/fares_full is absent' }, async () => {
  const book = await loadFares({ dir: realDir, date: DATE, crsCodes: ['HML', 'EUS', 'LUT', 'SAC', 'STP', 'BTN', 'LBG'] });
  const price = (o, d, code) => book.fares(o, d).find((f) => f.ticket === code)?.pence;
  assert.equal(price('HML', 'EUS', 'DDR'), 2000);
  assert.equal(price('LUT', '0790', 'DDR'), 2330);
  assert.equal(price('SAC', '0790', 'CDR'), 2200);
  assert.equal(price('SAC', '0790', 'SDR'), 3250);
});
