import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXTRA_STATIONS, EXTRA_STATION_BY_CRS } from '../scripts/miner/extra-stations.mjs';
import {
  DEFAULT_MCT_MINUTES,
  findOneChangeItineraries,
  getMinConnectionTime,
  journeyRouteValid,
  loadConnectionTimes,
  parseAlfLinks,
  parseMsnConnectionTimes,
} from '../scripts/miner/interchange.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

const NEW_34_CODES = [
  '1A', '4N', '4P', '9A', '9O', 'B6', 'B8', 'B9', 'BC', 'BH', 'C5', 'CZ',
  'D1', 'D4', 'D6', 'F7', 'GN', 'GO', 'GP', 'GQ', 'L5', 'WV', 'WW', 'YB',
  'YD', 'YF', 'YG', 'YH', 'YI', 'YN', 'YP', 'YV', 'YW', 'YX',
];

const call = (crs, arr, dep, over = {}) => ({
  crs,
  arr,
  dep,
  pickUp: dep != null,
  setDown: arr != null,
  ...over,
});

const train = (uid, toc, stops) => ({
  uid,
  headcode: '1A00',
  toc,
  calls: stops.map(([crs, arr, dep, over]) => call(crs, arr, dep, over)),
});

test('boj-restrictions.json resolves all 34 new restriction codes as booleans and preserves existing keys', () => {
  const boj = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/miner/boj-restrictions.json'), 'utf8'));
  assert.ok(typeof boj.checked === 'string' && boj.checked >= '2026-12-09');
  assert.ok(boj.codes && typeof boj.codes === 'object');

  for (const code of NEW_34_CODES) {
    assert.equal(typeof boj.codes[code], 'boolean', `Missing or non-boolean BOJ entry for ${code}`);
  }
  for (const [code, val] of Object.entries(boj.codes)) {
    assert.equal(typeof val, 'boolean', `Non-boolean value for ${code}`);
  }
  // Existing entries preserved
  assert.equal(boj.codes['3A'], false);
  assert.equal(boj.codes['5F'], false);
  assert.equal(boj.codes.LK, false);
  assert.equal(boj.codes.SK, false);
  assert.equal(boj.codes.B1, true);
  assert.equal(boj.codes.YC, true);
  assert.equal(boj.codes.YU, true);
  // Conservative false for codes unconfirmed (404) on National Rail
  assert.equal(boj.codes['9O'], false);
  assert.equal(boj.codes.BH, false);
  assert.equal(boj.codes.F7, false);
});

test('EXTRA_STATIONS exports the 5 WCML North stations beyond MKC with appStations shape', () => {
  assert.equal(EXTRA_STATIONS.length, 5);
  assert.deepEqual(
    EXTRA_STATIONS.map((s) => [s.crs, s.name, s.order]),
    [
      ['NMP', 'Northampton', 14],
      ['LBK', 'Long Buckby', 15],
      ['RUG', 'Rugby', 16],
      ['COV', 'Coventry', 17],
      ['BHM', 'Birmingham New Street', 18],
    ],
  );
  for (const s of EXTRA_STATIONS) {
    assert.equal(s.route, 'WCML');
    assert.deepEqual(s.routes, ['WCML']);
    assert.equal(EXTRA_STATION_BY_CRS.get(s.crs), s);
  }
  assert.equal(EXTRA_STATION_BY_CRS.size, 5);
});

test('parseMsnConnectionTimes parses official MCT fields and falls back conservatively to 5 min', () => {
  const sampleMsn = [
    '/!! Start of file',
    'A                             FILE-SPEC=05 1.00 17/11/26 18.08.01   26            ',
    'A    BIRMINGHAM NEW STREET         3BHAMNWSBHM   BHM14070 6286712                 ',
    'A    LONDON EUSTON                 3EUSTON EUS   EUS15295 6182715                 ',
    'A    MILTON KEYNES CENTRAL         2MKNSCENMKC   MKC14841 62380 5                 ',
    'A    HAYWARDS HEATH                2HYWRDSHHHE   HHE15330 61240 3                 ',
    'A    LONDON ST PANCRAS             3STPX   STP   STP15301 6183215                 ',
    'A    LONDON ST PANCRAS LL          9STPXBOXSPL   STP15301 6183215                 ',
    'A    LONDON ST PANCRAS INTL        9STPXINTLSPX   SPX15301 6183235                 ',
    'A    BLANK MCT STATION             0BLNKMCTBLK   BLK14000 62000                   ',
  ].join('\n');

  const mct = parseMsnConnectionTimes(sampleMsn);
  assert.equal(mct.get('BHM'), 12);
  assert.equal(mct.get('EUS'), 15);
  assert.equal(mct.get('MKC'), 5);
  assert.equal(mct.get('HHE'), 3);
  assert.equal(mct.get('STP'), 15);
  assert.equal(mct.has('BLK'), false);

  assert.equal(DEFAULT_MCT_MINUTES, 5);
  assert.equal(getMinConnectionTime(mct, 'BHM'), 12);
  assert.equal(getMinConnectionTime(mct, 'HHE'), 3);
  assert.equal(getMinConnectionTime(mct, 'BLK'), 5);
  assert.equal(getMinConnectionTime(mct, 'UNKNOWN'), 5);
});

test('parseAlfLinks and loadConnectionTimes read MSN and ALF files cleanly', async () => {
  const sampleAlf = [
    'M=WALK,O=AFK,D=ASI,T=5,S=0001,E=2359,P=4,R=0000001',
    'M=TRANSFER,O=AMR,D=CFO,T=34,S=0700,E=2359,P=4,F=29/11/2026,U=29/11/2026,R=0000001',
  ].join('\n');
  const links = parseAlfLinks(sampleAlf);
  assert.equal(links.length, 2);
  assert.deepEqual(links[0], {
    mode: 'WALK', from: 'AFK', to: 'ASI', minutes: 5, start: 1, end: 1439, priority: 4, days: '0000001',
  });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'interchange-test-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'RJTTF024MSN.txt'),
      'A    RUGBY                         2RUGBY  RUG   RUG14512 62759 5                 \n' +
        'A    BIRMINGHAM NEW STREET         3BHAMNWSBHM   BHM14070 6286712                 \n',
      'latin1',
    );
    fs.writeFileSync(path.join(tmp, 'RJTTF024ALF.txt'), sampleAlf, 'latin1');
    const loaded = await loadConnectionTimes({ dir: tmp });
    assert.equal(loaded.minConnectionMinutes('RUG'), 5);
    assert.equal(loaded.minConnectionMinutes('BHM'), 12);
    assert.equal(loaded.minConnectionMinutes('NMP'), 5);
    assert.equal(loaded.alfLinks.length, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('findOneChangeItineraries filters by MCT, call permissions, and windowCheck', () => {
  const mct = new Map([['MKC', 5], ['BHM', 12]]);
  const trains = [
    // Leg 1: NMP 09:00 -> MKC 09:20 -> BLY 09:26 (does not go to EUS)
    train('L1', 'LM', [
      ['NMP', null, 540],
      ['MKC', 560, 562],
      ['BLY', 566, null],
    ]),
    // Too tight at MKC: dep 09:24 (4 min < 5 min MCT)
    train('TIGHT', 'VT', [
      ['MKC', 563, 564],
      ['EUS', 595, null],
    ]),
    // Exact MCT at MKC: dep 09:25 (5 min >= 5 min MCT)
    train('VALID', 'VT', [
      ['MKC', 564, 565],
      ['EUS', 596, null],
    ]),
    // Pick-up-only / set-down-only violation at MKC
    train('NO_PICKUP', 'VT', [
      ['MKC', 570, null, { pickUp: false, setDown: true }],
      ['EUS', 602, null],
    ]),
    // Self-connection (same UID) should never match
    train('L1', 'LM', [
      ['MKC', 570, 575],
      ['EUS', 610, null],
    ]),
  ];

  const found = findOneChangeItineraries({
    trains,
    fromCrs: 'NMP',
    toCrs: 'EUS',
    minTransferMinutes: mct,
  });

  assert.equal(found.length, 1);
  assert.equal(found[0].hubCrs, 'MKC');
  assert.equal(found[0].leg1.uid, 'L1');
  assert.equal(found[0].leg2.uid, 'VALID');
  assert.equal(found[0].transferMinutes, 5);
  assert.equal(found[0].minTransferMinutes, 5);
  assert.equal(found[0].dep, 540);
  assert.equal(found[0].arr, 596);

  // Station with higher MCT (BHM = 12 min) rejects 11-min connection and accepts 12-min
  const bhmTrains = [
    train('A1', 'LM', [['COV', null, 600], ['BHM', 620, null]]),
    train('B_TIGHT', 'VT', [['BHM', null, 631], ['RUG', 660, null]]),
    train('B_OK', 'VT', [['BHM', null, 632], ['RUG', 665, null]]),
  ];
  const bhmFound = findOneChangeItineraries({
    trains: bhmTrains,
    fromCrs: 'COV',
    toCrs: 'RUG',
    minTransferMinutes: mct,
  });
  assert.equal(bhmFound.length, 1);
  assert.equal(bhmFound[0].leg2.uid, 'B_OK');
  assert.equal(bhmFound[0].transferMinutes, 12);

  // windowCheck filters out departures outside window
  assert.equal(
    findOneChangeItineraries({
      trains,
      fromCrs: 'NMP',
      toCrs: 'EUS',
      minTransferMinutes: mct,
      windowCheck: ({ dep }) => dep >= 600,
    }).length,
    0,
  );
});

test('findOneChangeItineraries rejects non-permitted routes via validity.routeValid', () => {
  const trains = [
    train('L1', 'LM', [['NMP', null, 540], ['MKC', 560, 562]]),
    train('V_BAD', 'XX', [['MKC', 568, 570], ['EUS', 600, null]]),
    train('V_OK', 'VT', [['MKC', 578, 580], ['EUS', 610, null]]),
  ];
  const validity = {
    routeValid: ({ route, train: t }) => {
      if (route === 'AVANTI_OR_LM' && t.toc === 'XX') {
        return { ok: false, reason: 'XX not permitted' };
      }
      return { ok: true, reason: 'permitted' };
    },
  };

  const found = findOneChangeItineraries({
    trains,
    fromCrs: 'NMP',
    toCrs: 'EUS',
    route: 'AVANTI_OR_LM',
    validity,
  });
  assert.equal(found.length, 1);
  assert.equal(found[0].leg2.uid, 'V_OK');

  // Also rejects when leg 1 fails routeValid
  const rejectLeg1 = {
    routeValid: ({ train: t }) => (t.uid === 'L1' ? { ok: false, reason: 'barred route' } : { ok: true }),
  };
  assert.equal(
    findOneChangeItineraries({
      trains,
      fromCrs: 'NMP',
      toCrs: 'EUS',
      validity: rejectLeg1,
    }).length,
    0,
  );
});

test('P09-09 restriction codes: every code the miner meets is listed (2U bars outward break of journey)', () => {
  const boj = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/miner/boj-restrictions.json'), 'utf8'));
  for (const code of '2Q 2R 2T 2X 4F 4J BX DI DJ G1 GI GK LD LI PB PG ST WH WN WP WX XI YJ YQ'.split(' ')) {
    assert.equal(boj.codes[code], true, code);
  }
  assert.equal(boj.codes['2U'], false);
  assert.equal(boj.codes.WK, undefined, 'WK page unreadable: stays unlisted, so treated as barred');
});

test('findOneChangeItineraries never doubles back past the change station', () => {
  // A -> B -> C -> H on leg 1, then H -> C -> D: riding through C and back again
  const t1 = train('T1', 'XX', [['A', null, 600], ['B', 610, 611], ['C', 620, 621], ['H', 630, null]]);
  const t2 = train('T2', 'XX', [['H', null, 640], ['C', 650, 651], ['D', 700, null]]);
  const t3 = train('T3', 'XX', [['C', null, 630], ['D', 640, null]]);
  const res = findOneChangeItineraries({ trains: [t1, t2, t3], fromCrs: 'A', toCrs: 'D', minTransferMinutes: 5 });
  assert.ok(res.length > 0);
  assert.ok(res.every((r) => r.hubCrs === 'C'), 'no change at H');
});

// Routeing: route R is only valid via M and not via X; route OP is only valid on operator AA
function fakeValidity() {
  return {
    routeValid({ route, train: t, fromIdx, toIdx }) {
      const stops = t.calls.slice(fromIdx, toIdx + 1).map((c) => c.crs);
      if (route === 'R') {
        if (stops.includes('X')) return { ok: false, reason: 'not via X' };
        if (!stops.includes('M')) return { ok: false, reason: 'not via M' };
        return { ok: true, reason: 'R' };
      }
      if (route === 'OP') return t.toc === 'AA' ? { ok: true, reason: 'AA only' } : { ok: false, reason: `${t.toc} not allowed` };
      return { ok: true, reason: 'any permitted' };
    },
  };
}

test('journeyRouteValid checks the whole journey, so a change off the permitted route is refused', () => {
  const v = fakeValidity();
  const via = (hub, toc2 = 'AA') => findOneChangeItineraries({
    trains: [
      train('L1', 'AA', [['A', null, 600], ['M', 610, 611], [hub, 620, null]]),
      train('L2', toc2, [[hub, null, 630], ['D', 650, null]]),
    ],
    fromCrs: 'A',
    toCrs: 'D',
    minTransferMinutes: 5,
  })[0];
  // Via M then a change at H: on route R. Leg 2 alone (H -> D) does not pass M, yet the through ticket is fine.
  assert.equal(journeyRouteValid(v, 'R', via('H')).ok, true);
  assert.equal(v.routeValid({ route: 'R', train: via('H').leg2.train, fromIdx: 0, toIdx: 1 }).ok, false);
  // Changing at X takes the journey off route R
  const offRoute = journeyRouteValid(v, 'R', via('X'));
  assert.equal(offRoute.ok, false);
  assert.match(offRoute.reason, /not via X/);
  // An operator-only route needs both trains run by that operator
  assert.equal(journeyRouteValid(v, 'OP', via('H')).ok, true);
  assert.equal(journeyRouteValid(v, 'OP', via('H', 'BB')).ok, false);
});
