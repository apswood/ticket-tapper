import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  LONDON_NODES,
  LONDON_EDGES,
  getStaticAdjacency,
  buildAdjacency,
} from '../public/js/london-graph.js';
import {
  OSI_META,
  OSI_RULES,
  NODE_TO_OSI_NAMES,
  OUTER_CRS_TO_OSI_NAMES,
  isBetterOsi,
  getOsiWindowMins,
  findOsiBetween,
  findSameNlcOsis,
  getOsisForStation,
} from '../public/js/osi-data.js';
import { TFL_STATIONS } from '../public/js/tfl-zones.js';
import { findCrossLondonRoutes } from '../public/js/pathfinder.js';
import { staticImports } from '../scripts/build-dist.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

function haversineM(a, b) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

test('london-graph.js stays lean (< 35 KB raw) and strictly lazy-loaded outside static boot graphs', () => {
  const graphPath = path.join(ROOT, 'public', 'js', 'london-graph.js');
  const bytes = fs.statSync(graphPath).size;
  assert.ok(bytes < 35 * 1024, `Expected london-graph.js < 35 KB raw, got ${bytes} bytes`);

  const pubDir = path.join(ROOT, 'public');
  for (const page of ['index.html', 'why-this-price.html']) {
    const html = fs.readFileSync(path.join(pubDir, page), 'utf8');
    const entries = [...html.matchAll(/<script\s+type="module"\s+src="\.\/(js\/[^"]+)"/g)].map(
      (m) => m[1].split('?')[0]
    );
    const seen = new Set();
    const visit = (rel) => {
      if (seen.has(rel)) return;
      const file = path.join(pubDir, rel);
      if (!fs.existsSync(file)) return;
      seen.add(rel);
      for (const spec of staticImports(fs.readFileSync(file, 'utf8'))) {
        visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec.split('?')[0])));
      }
    };
    entries.forEach(visit);
    assert.equal(seen.has('js/london-graph.js'), false, `${page} statically imports london-graph.js`);
    assert.equal(seen.has('js/osi-data.js'), false, `${page} statically imports osi-data.js`);
  }
});

test('london-graph.js is fully connected, frozen, symmetric, and covers Zones 1-6 and all 7 modes', () => {
  const nodeIds = Object.keys(LONDON_NODES);
  assert.ok(nodeIds.length >= 90, `Expected >= 90 hubs, got ${nodeIds.length}`);
  assert.equal(Object.isFrozen(LONDON_NODES), true);
  assert.equal(Object.isFrozen(LONDON_EDGES), true);

  const validModes = new Set(['NR', 'LU', 'LO', 'EL', 'DLR', 'TRAM', 'WALK']);
  const seenZones = new Set();
  const seenModes = new Set();

  for (const id of nodeIds) {
    const n = LONDON_NODES[id];
    assert.equal(Object.isFrozen(n), true, `Node ${id} must be frozen`);
    assert.equal(n.id, id);
    assert.ok(Array.isArray(n.zones) && n.zones.length > 0, `Node ${id} missing zones`);
    assert.equal(Object.isFrozen(n.zones), true);
    for (const z of n.zones) {
      assert.ok(Number.isInteger(z) && z >= 1 && z <= 6, `Node ${id} has invalid zone ${z}`);
      seenZones.add(z);
    }
    assert.ok(Number.isFinite(n.lat) && n.lat >= 51.2 && n.lat <= 51.8, `Node ${id} lat out of range`);
    assert.ok(Number.isFinite(n.lon) && n.lon >= -0.6 && n.lon <= 0.35, `Node ${id} lon out of range`);
    assert.equal(Object.isFrozen(n.modes), true);
    for (const m of n.modes) assert.ok(validModes.has(m), `Node ${id} has invalid mode ${m}`);
  }
  assert.deepEqual([...seenZones].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);

  // Required corridor termini, Thameslink core, DLR, Tram, EL, and Z5-6 termini
  for (const req of [
    'EUS', 'KGX', 'STP', 'MOG', 'PAD', 'LST', 'VIC', 'LBG', 'WAT', 'CHX', 'CST', 'FST', 'MYB',
    'BFR', 'CTK', 'EPH', 'KTN', 'WHP', 'ECR', 'HNH', 'BRX', 'DMK', 'PMR', 'ZFD',
    'BNK', 'CNW', 'CNT', 'CUS', 'LCY', 'BEC', 'LEW', 'WEH', 'WWA',
    'TCR', 'BDS', 'ZLW', 'EAL', 'STL', 'HAY', 'HXX', 'HAF', 'HWV', 'RMF', 'ABW',
    'WIM', 'MIJ', 'WCY', 'BKJ', 'ELE', 'UPM', 'UXB', 'WRU', 'SUR', 'KNG', 'ORP', 'EPP',
  ]) {
    assert.equal(Object.hasOwn(LONDON_NODES, req), true, `Missing required hub ${req}`);
  }

  // Edge validity & uniqueness
  const edgeKeys = new Set();
  for (const e of LONDON_EDGES) {
    assert.equal(Object.isFrozen(e), true);
    assert.equal(Object.hasOwn(LONDON_NODES, e.from), true, `Dangling edge from ${e.from}`);
    assert.equal(Object.hasOwn(LONDON_NODES, e.to), true, `Dangling edge to ${e.to}`);
    assert.notEqual(e.from, e.to, `Self-loop at ${e.from}`);
    assert.ok(Number.isFinite(e.mins) && e.mins > 0, `Non-positive mins on ${e.from}->${e.to}`);
    assert.ok(validModes.has(e.mode), `Invalid edge mode ${e.mode}`);
    seenModes.add(e.mode);
    const key = `${[e.from, e.to].sort().join('-')}|${e.mode}|${e.line}`;
    assert.equal(edgeKeys.has(key), false, `Duplicate edge ${key}`);
    edgeKeys.add(key);
  }
  assert.deepEqual([...seenModes].sort(), [...validModes].sort());

  // Memoized read-only adjacency & symmetry
  const adj = getStaticAdjacency();
  assert.equal(getStaticAdjacency(), adj, 'getStaticAdjacency() must be memoized');
  assert.throws(() => adj.set('XXX', []), TypeError);
  assert.throws(() => adj.delete('EUS'), TypeError);
  assert.throws(() => adj.clear(), TypeError);

  const eusNeighbors = adj.get('EUS');
  assert.equal(Object.isFrozen(eusNeighbors), true);
  assert.equal(Object.isFrozen(eusNeighbors[0]), true);

  for (const [fromId, list] of adj.entries()) {
    for (const edge of list) {
      const rev = adj.get(edge.to).some(
        (r) => r.to === fromId && r.mins === edge.mins && r.mode === edge.mode && r.line === edge.line
      );
      assert.equal(rev, true, `Asymmetric edge ${fromId} -> ${edge.to}`);
    }
    // Deterministic sorting check
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      const cmp =
        a.to.localeCompare(b.to) ||
        a.mode.localeCompare(b.mode) ||
        a.mins - b.mins ||
        a.line.localeCompare(b.line);
      assert.ok(cmp <= 0, `Unsorted adjacency list at ${fromId}`);
    }
  }

  // buildAdjacency() returns a fresh mutable copy
  const mutable = buildAdjacency();
  assert.notEqual(mutable, adj);
  assert.equal(Object.isFrozen(mutable.get('EUS')), false);

  // Single connected component from EUS
  const visited = new Set(['EUS']);
  const queue = ['EUS'];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const nb of adj.get(cur)) {
      if (!visited.has(nb.to)) {
        visited.add(nb.to);
        queue.push(nb.to);
      }
    }
  }
  assert.equal(visited.size, nodeIds.length, 'Graph must be a single connected component');
});

test('london-graph.js coordinates match tfl-zones.js and Pink Card Reader set is exact', () => {
  const byName = new Map();
  for (const s of TFL_STATIONS) {
    if (!byName.has(s.name)) byName.set(s.name, []);
    byName.get(s.name).push(s);
  }
  const nameAlias = {
    'Battersea Power Station': ['Battersea Power Station', 'Battersea Power'],
    'Custom House': ['Custom House for ExCel', 'Custom House'],
    'St Pancras International': ["King's Cross St Pancras"],
    'Hammersmith (Dist/Picc)': ['Hammersmith'],
    'Hammersmith (C&H)': ['Hammersmith'],
    'West Hampstead': ['West Hampstead Thameslink', 'West Hampstead'],
  };
  for (const node of Object.values(LONDON_NODES)) {
    const tries = nameAlias[node.name] || [node.name];
    const matches = tries.flatMap((t) => byName.get(t) || []);
    assert.ok(matches.length > 0, `No tfl-zones.js record matched node ${node.id} (${node.name})`);
    const close = matches.some((m) => Math.abs(m.lat - node.lat) < 0.0001 && Math.abs(m.lon - node.lon) < 0.0001);
    assert.equal(close, true, `Coords mismatch for ${node.id} (${node.name})`);
  }

  const officialPinkReaders = [
    'BHO', 'CLJ', 'CWX', 'EAL', 'GPO', 'GUN', 'HAC', 'HHY', 'HKC',
    'KPA', 'RMD', 'RYL', 'SQE', 'SRA', 'WBP', 'WIJ', 'WIM', 'ZLW',
  ];
  const actualPinkReaders = Object.values(LONDON_NODES)
    .filter((n) => n.pinkReader)
    .map((n) => n.id)
    .sort();
  assert.deepEqual(actualPinkReaders, officialPinkReaders);
});

test('WALK edges respect Thames barriers and align with official OSI windows', () => {
  // South-of-river node IDs in central/inner London near the Thames walk corridor
  const allowedThamesWalkBridges = new Set(['BFR|SWK', 'EMB|WAT']);
  const northBank = new Set(['EMB', 'CHX', 'BFR', 'CST', 'MON', 'THL', 'TWG', 'ALD', 'ALE', 'FST', 'BNK', 'LST', 'MOG', 'KGX', 'STP', 'EUS', 'BKS', 'MYB', 'CTN', 'CMR', 'HMC', 'HMD', 'BWR', 'BWC', 'DLJ', 'DLK', 'HKC', 'HAC', 'KTN', 'KTW', 'SVS', 'STO', 'WHC', 'WMW', 'FOG', 'WNP', 'MNP', 'WGR']);
  const southBank = new Set(['WAT', 'WAE', 'SWK', 'PUT', 'EPU', 'CLP', 'CPN', 'BPS', 'BAK', 'NWX', 'NXG', 'WWC', 'WWA', 'WCY', 'ECR']);

  for (const e of LONDON_EDGES.filter((x) => x.mode === 'WALK')) {
    const pairKey = [e.from, e.to].sort().join('|');
    const crossesBank =
      (northBank.has(e.from) && southBank.has(e.to)) ||
      (southBank.has(e.from) && northBank.has(e.to));
    if (crossesBank) {
      assert.equal(
        allowedThamesWalkBridges.has(pairKey),
        true,
        `Unexpected cross-Thames WALK edge: ${e.from} <-> ${e.to}`
      );
    }

    const distM = haversineM(LONDON_NODES[e.from], LONDON_NODES[e.to]);
    assert.ok(distM <= 1800, `WALK edge ${e.from}->${e.to} unreasonably long (${Math.round(distM)}m)`);

    if (e.osi) {
      const fwd = findOsiBetween(e.from, e.to);
      const rev = findOsiBetween(e.to, e.from);
      assert.ok(fwd && rev, `WALK edge marked osi:true lacks OSI rule: ${e.from}<->${e.to}`);
      assert.ok(e.mins <= fwd.mins, `WALK ${e.from}->${e.to} (${e.mins}m) exceeds OSI ${fwd.mins}m`);
      assert.ok(e.mins <= rev.mins, `WALK ${e.to}->${e.from} (${e.mins}m) exceeds OSI ${rev.mins}m`);
    }
  }
});

test('osi-data.js metadata, mappings, and outer CRS keys are valid and deterministic', () => {
  assert.equal(OSI_META.asOf, '2026-03-01');
  assert.equal(OSI_META.count, 152);
  assert.equal(OSI_RULES.length, 152);
  assert.equal(OSI_META.source, 'data/tfl-osi-2026-03-01.csv');
  assert.match(OSI_META.licence, /TfL Open Data/i);
  assert.equal(Object.isFrozen(OSI_META), true);
  assert.equal(Object.isFrozen(OSI_RULES), true);
  assert.equal(Object.isFrozen(NODE_TO_OSI_NAMES), true);
  assert.equal(Object.isFrozen(OUTER_CRS_TO_OSI_NAMES), true);

  const csvText = fs.readFileSync(path.join(ROOT, 'data', 'tfl-osi-2026-03-01.csv'), 'utf8');
  const csvNames = new Set();
  for (const line of csvText.split(/\r?\n/).slice(3)) {
    if (!line.trim()) continue;
    const cols = line.split(',');
    if (cols[1]) csvNames.add(cols[1].trim());
    if (Number(cols[2]) !== 0 && cols[3]) csvNames.add(cols[3].trim());
  }

  const nodeKeys = Object.keys(NODE_TO_OSI_NAMES);
  assert.ok(nodeKeys.length >= 70, `Expected expanded NODE_TO_OSI_NAMES, got ${nodeKeys.length}`);
  assert.deepEqual(nodeKeys, [...nodeKeys].sort(), 'NODE_TO_OSI_NAMES keys should be sorted deterministically');
  for (const [id, aliases] of Object.entries(NODE_TO_OSI_NAMES)) {
    assert.equal(Object.hasOwn(LONDON_NODES, id), true, `Dangling NODE_TO_OSI_NAMES key: ${id}`);
    assert.equal(Object.isFrozen(aliases), true);
    for (const alias of aliases) {
      assert.equal(csvNames.has(alias), true, `Unknown CSV alias "${alias}" for ${id}`);
    }
  }

  for (const [crs, aliases] of Object.entries(OUTER_CRS_TO_OSI_NAMES)) {
    assert.equal(Object.hasOwn(LONDON_NODES, crs), false, `Outer CRS ${crs} duplicates LONDON_NODES`);
    for (const alias of aliases) {
      assert.equal(csvNames.has(alias), true, `Unknown CSV alias "${alias}" for outer CRS ${crs}`);
    }
  }

  const southend = findOsiBetween('SOC', 'SOV');
  assert.ok(southend);
  assert.equal(southend.contactlessOnly, true);
  assert.equal(southend.mins, 30);
});

test('osi-data.js fixes paperAllowed precedence bug and supports magMins/contactlessOnly safely', () => {
  const shortPaper = { paperAllowed: true, contactlessOnly: false, mins: 20, magMins: 0 };
  const longPayg = { paperAllowed: false, contactlessOnly: false, mins: 40, magMins: 0 };
  const longContactless = { paperAllowed: false, contactlessOnly: true, mins: 60, magMins: 0 };
  const shortPayg = { paperAllowed: false, contactlessOnly: false, mins: 20, magMins: 0 };
  const longerPaper = { paperAllowed: true, contactlessOnly: false, mins: 30, magMins: 0 };

  // Longer non-paper rule MUST NEVER overwrite a shorter paperAllowed rule
  assert.equal(isBetterOsi(longPayg, shortPaper), false);
  assert.equal(isBetterOsi(longContactless, shortPaper), false);
  assert.equal(isBetterOsi(shortPaper, longPayg), true);
  assert.equal(isBetterOsi(longerPaper, shortPaper), true);

  // Longer Contactless-Only MUST NEVER overwrite a shorter PAYG (Oyster+Contactless) rule
  assert.equal(isBetterOsi(longContactless, shortPayg), false);
  assert.equal(isBetterOsi(shortPayg, longContactless), true);

  // Equal priority compares mins, then magMins
  assert.equal(
    isBetterOsi({ ...shortPaper, magMins: 25 }, { ...shortPaper, magMins: 15 }),
    true
  );

  // Real dataset precedence: PAYG only beats Contactless Only at Lancaster Gate <-> Paddington
  const lcgPad = findOsiBetween('Lancaster Gate', 'Paddington NR');
  assert.ok(lcgPad);
  assert.equal(lcgPad.contactlessOnly, false);
  assert.equal(lcgPad.type, 'PAYG only');

  const mybPad = findOsiBetween('MYB', 'PAD');
  assert.ok(mybPad);
  assert.equal(mybPad.contactlessOnly, false);
  assert.equal(mybPad.type, 'PAYG only');

  // Filter options & magMins helper
  assert.equal(findOsiBetween('PUT', 'EPU', { requirePaper: true }), null);
  assert.ok(findOsiBetween('HMC', 'HMD', { requirePaper: true }));
  assert.equal(findOsiBetween('SOC', 'SOV', { excludeContactlessOnly: true }), null);
  assert.deepEqual(findSameNlcOsis('WGC', { excludeContactlessOnly: true }), []);

  const bankSame = findSameNlcOsis('BNK');
  assert.equal(bankSame.length, 1);
  assert.equal(getOsiWindowMins(bankSame[0], { paper: false }), 15);
  assert.equal(getOsiWindowMins(bankSame[0], { paper: true }), 25);

  const ham = findOsiBetween('HMC', 'HMD');
  assert.equal(getOsiWindowMins(ham, { paper: true }), 20);

  // Prototype-pollution safety
  assert.equal(findOsiBetween('__proto__', 'constructor'), null);
  assert.equal(findOsiBetween('toString', 'hasOwnProperty'), null);
  assert.deepEqual(findSameNlcOsis('constructor'), []);
  assert.deepEqual(getOsisForStation('prototype'), []);
});

test('expanded Z1-6 corridors route cleanly via pathfinder.js', () => {
  for (const [from, to] of [
    ['ABW', 'HXX'], // Elizabeth line east <-> west (Z4 <-> Z6)
    ['WIM', 'ECR'], // Tramlink corridor (Z3 <-> Z5)
    ['BNK', 'WWA'], // DLR corridor (Z1 <-> Z4)
    ['ZFD', 'ECR'], // Thameslink core <-> south (Z1 <-> Z5)
    ['BHO', 'BKG'], // Suffragette orbital (Z3 <-> Z4)
    ['ORP', 'UXB'], // Cross-London Z6 <-> Z6
  ]) {
    const res = findCrossLondonRoutes(from, to, { window: 'offpeak', railcard: 'None' });
    assert.equal(res.ok, true, `Expected route ${from} -> ${to}`);
    assert.ok(res.fastest.totalMins > 0);
    assert.ok(res.cheapest.totalMins > 0);
  }
});
