/**
 * Compact London Multi-Modal Transit Graph (Zones 1-6) for Cross-London Dijkstra Pathfinding (TICK-P06-05).
 *
 * Models National Rail (NR), London Underground (LU), London Overground (LO),
 * Elizabeth line (EL), and walking interchanges (WALK), including Zone 1 avoidance
 * orbital corridors (Mildmay / Windrush / Lioness) and Pink Card Reader stations.
 */

export const LONDON_NODES = Object.freeze({
  // Zone 1 Termini & Hubs
  EUS: { id: 'EUS', name: 'Euston', zones: [1], pinkReader: false, modes: ['NR', 'LU', 'LO'] },
  KGX: { id: 'KGX', name: "King's Cross St Pancras", zones: [1], pinkReader: false, modes: ['NR', 'LU'] },
  WAT: { id: 'WAT', name: 'Waterloo', zones: [1], pinkReader: false, modes: ['NR', 'LU'] },
  VIC: { id: 'VIC', name: 'Victoria', zones: [1], pinkReader: false, modes: ['NR', 'LU'] },
  PAD: { id: 'PAD', name: 'Paddington', zones: [1], pinkReader: false, modes: ['NR', 'LU', 'EL'] },
  LST: { id: 'LST', name: 'Liverpool Street', zones: [1], pinkReader: false, modes: ['NR', 'LU', 'EL', 'LO'] },
  LBG: { id: 'LBG', name: 'London Bridge', zones: [1], pinkReader: false, modes: ['NR', 'LU'] },
  ZFD: { id: 'ZFD', name: 'Farringdon', zones: [1], pinkReader: false, modes: ['NR', 'LU', 'EL'] },
  VXH: { id: 'VXH', name: 'Vauxhall', zones: [1, 2], pinkReader: false, modes: ['NR', 'LU'] },
  ECT: { id: 'ECT', name: "Earl's Court", zones: [1, 2], pinkReader: false, modes: ['LU'] },
  HMD: { id: 'HMD', name: 'Hammersmith (Dist/Picc)', zones: [2], pinkReader: false, modes: ['LU'] },
  HMC: { id: 'HMC', name: 'Hammersmith (C&H)', zones: [2], pinkReader: false, modes: ['LU'] },
  GHR: { id: 'GHR', name: 'Goldhawk Road', zones: [2], pinkReader: false, modes: ['LU'] },

  // Zone 2/3 Orbital & Overground Hubs (Zone 1 Avoidance Backbone)
  PUT: { id: 'PUT', name: 'Putney', zones: [2, 3], pinkReader: false, modes: ['NR'] },
  EPU: { id: 'EPU', name: 'East Putney', zones: [2, 3], pinkReader: false, modes: ['LU'] },
  CLJ: { id: 'CLJ', name: 'Clapham Junction', zones: [2], pinkReader: true, modes: ['NR', 'LO'] },
  WBP: { id: 'WBP', name: 'West Brompton', zones: [2], pinkReader: true, modes: ['LU', 'LO', 'NR'] },
  KPA: { id: 'KPA', name: 'Kensington (Olympia)', zones: [2], pinkReader: true, modes: ['LO', 'NR'] },
  SPB: { id: 'SPB', name: "Shepherd's Bush", zones: [2], pinkReader: false, modes: ['LO', 'LU'] },
  WIJ: { id: 'WIJ', name: 'Willesden Junction', zones: [2, 3], pinkReader: true, modes: ['LO', 'LU'] },
  WHP: { id: 'WHP', name: 'West Hampstead', zones: [2], pinkReader: false, modes: ['LO', 'LU', 'NR'] },
  CMR: { id: 'CMR', name: 'Camden Road', zones: [2], pinkReader: false, modes: ['LO'] },
  CTN: { id: 'CTN', name: 'Camden Town', zones: [2], pinkReader: false, modes: ['LU'] },
  HHY: { id: 'HHY', name: 'Highbury & Islington', zones: [2], pinkReader: true, modes: ['LO', 'LU', 'NR'] },
  SRA: { id: 'SRA', name: 'Stratford', zones: [2, 3], pinkReader: true, modes: ['LO', 'LU', 'EL', 'NR'] },
  FPK: { id: 'FPK', name: 'Finsbury Park', zones: [2], pinkReader: false, modes: ['LU', 'NR'] },
  CWX: { id: 'CWX', name: 'Canada Water', zones: [2], pinkReader: true, modes: ['LO', 'LU'] },

  // Outer Zone 3/4 Hubs
  WIM: { id: 'WIM', name: 'Wimbledon', zones: [3], pinkReader: true, modes: ['NR', 'LU'] },
  RMD: { id: 'RMD', name: 'Richmond', zones: [4], pinkReader: true, modes: ['NR', 'LU', 'LO'] },
  GUN: { id: 'GUN', name: 'Gunnersbury', zones: [3], pinkReader: true, modes: ['LU', 'LO'] },
});

// Undirected edges expanded to bidirectional adjacency during pathfinding
// mode: 'NR' (National Rail TOC), 'LU' (Tube), 'LO' (Overground), 'EL' (Elizabeth), 'WALK' (street walk)
export const LONDON_EDGES = Object.freeze([
  // Putney / South West London -> Zone 1 (Fastest NR / Tube)
  { from: 'PUT', to: 'CLJ', mins: 5, mode: 'NR', line: 'South Western Railway' },
  { from: 'PUT', to: 'EPU', mins: 5, mode: 'WALK', line: 'Walk (5 min to East Putney)', osi: true },
  { from: 'CLJ', to: 'VXH', mins: 5, mode: 'NR', line: 'South Western Railway' },
  { from: 'CLJ', to: 'WAT', mins: 9, mode: 'NR', line: 'South Western Railway' },
  { from: 'CLJ', to: 'VIC', mins: 7, mode: 'NR', line: 'Southern' },
  { from: 'VXH', to: 'WAT', mins: 4, mode: 'NR', line: 'South Western Railway' },

  // Fast Zone 1 Tube Links
  { from: 'VXH', to: 'EUS', mins: 11, mode: 'LU', line: 'Victoria line' },
  { from: 'VXH', to: 'VIC', mins: 3, mode: 'LU', line: 'Victoria line' },
  { from: 'VIC', to: 'EUS', mins: 8, mode: 'LU', line: 'Victoria line' },
  { from: 'WAT', to: 'EUS', mins: 10, mode: 'LU', line: 'Northern line' },
  { from: 'EUS', to: 'KGX', mins: 2, mode: 'LU', line: 'Victoria / Northern line' },
  { from: 'KGX', to: 'HHY', mins: 4, mode: 'LU', line: 'Victoria line' },
  { from: 'KGX', to: 'FPK', mins: 7, mode: 'LU', line: 'Victoria / Piccadilly line' },
  { from: 'EUS', to: 'CTN', mins: 4, mode: 'LU', line: 'Northern line' },
  { from: 'EPU', to: 'WBP', mins: 7, mode: 'LU', line: 'District line' },
  { from: 'WBP', to: 'ECT', mins: 2, mode: 'LU', line: 'District line' },
  { from: 'ECT', to: 'VIC', mins: 7, mode: 'LU', line: 'District line' },
  { from: 'ECT', to: 'PAD', mins: 11, mode: 'LU', line: 'District / Circle line' },
  { from: 'PAD', to: 'EUS', mins: 8, mode: 'LU', line: 'Circle / H&C (Euston Sq)' },
  { from: 'PAD', to: 'ZFD', mins: 8, mode: 'EL', line: 'Elizabeth line' },
  { from: 'ZFD', to: 'LST', mins: 3, mode: 'EL', line: 'Elizabeth line' },
  { from: 'LST', to: 'SRA', mins: 7, mode: 'EL', line: 'Elizabeth line' },
  { from: 'ZFD', to: 'KGX', mins: 3, mode: 'LU', line: 'Circle / Met / H&C' },
  { from: 'WAT', to: 'LBG', mins: 4, mode: 'LU', line: 'Jubilee line' },
  { from: 'LBG', to: 'CWX', mins: 4, mode: 'LU', line: 'Jubilee line' },
  { from: 'CWX', to: 'SRA', mins: 11, mode: 'LU', line: 'Jubilee line' },

  // London Overground Orbital Backbone (Zone 2/3 — Avoids Zone 1!)
  { from: 'CLJ', to: 'WBP', mins: 6, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'WBP', to: 'KPA', mins: 4, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'KPA', to: 'SPB', mins: 3, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'SPB', to: 'WIJ', mins: 6, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'WIJ', to: 'WHP', mins: 7, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'WHP', to: 'CMR', mins: 8, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'CMR', to: 'HHY', mins: 6, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'HHY', to: 'SRA', mins: 16, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'WIJ', to: 'EUS', mins: 17, mode: 'LO', line: 'Lioness line (Overground)' },
  { from: 'CLJ', to: 'CWX', mins: 18, mode: 'LO', line: 'Windrush line (Overground)' },
  { from: 'CWX', to: 'HHY', mins: 20, mode: 'LO', line: 'Windrush line (Overground)' },

  // Hammersmith Out-of-Station Interchange (Circle/H&C <-> District/Piccadilly) & West London
  { from: 'GHR', to: 'HMC', mins: 2, mode: 'LU', line: 'Circle / Hammersmith & City line' },
  { from: 'HMC', to: 'HMD', mins: 4, mode: 'WALK', line: 'Out-of-Station Interchange (4 min walk)', osi: true },
  { from: 'HMD', to: 'ECT', mins: 5, mode: 'LU', line: 'District / Piccadilly line' },
  { from: 'HMC', to: 'PAD', mins: 12, mode: 'LU', line: 'Circle / Hammersmith & City line' },
  { from: 'GHR', to: 'SPB', mins: 4, mode: 'LU', line: 'Circle / Hammersmith & City line' },

  // Walking Links for Zone-2 Exit / Avoiding Zone 1 Boundary
  { from: 'CMR', to: 'CTN', mins: 4, mode: 'WALK', line: 'Walk (4 min Camden Road - Camden Town)', osi: true },
  { from: 'CMR', to: 'EUS', mins: 14, mode: 'WALK', line: 'Walk (14 min Camden Road - Euston, stays Zone 2)' },

  // Outer Zone 3 / Zone 4 Connections
  { from: 'WIM', to: 'PUT', mins: 6, mode: 'NR', line: 'South Western Railway' },
  { from: 'WIM', to: 'EPU', mins: 6, mode: 'LU', line: 'District line' },
  { from: 'WIM', to: 'CLJ', mins: 8, mode: 'NR', line: 'South Western Railway' },
  { from: 'RMD', to: 'PUT', mins: 8, mode: 'NR', line: 'South Western Railway' },
  { from: 'RMD', to: 'GUN', mins: 5, mode: 'LO', line: 'Mildmay line (Overground)' },
  { from: 'GUN', to: 'WIJ', mins: 10, mode: 'LO', line: 'Mildmay line (Overground)' },
]);

export function buildAdjacency() {
  const adj = new Map();
  for (const id of Object.keys(LONDON_NODES)) adj.set(id, []);
  for (const e of LONDON_EDGES) {
    adj.get(e.from)?.push({ to: e.to, mins: e.mins, mode: e.mode, line: e.line });
    adj.get(e.to)?.push({ to: e.from, mins: e.mins, mode: e.mode, line: e.line });
  }
  return adj;
}
