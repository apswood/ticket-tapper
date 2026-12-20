// Offline River Thames & major pedestrian barrier table + Haversine walk estimator.
// Strictly lazy-loaded, pure local computation: zero DOM, zero network, zero geolocation (ADR-0004, ADR-0009).
// Sources: TfL Open Data station coordinates (tfl-zones.js), TfL / LBHF Hammersmith Bridge status (reopened to
// pedestrians & cyclists April 2025, closed to motor vehicles), Royal Borough of Greenwich foot tunnel status
// (Greenwich & Woolwich Foot Tunnels: pedestrian/cycle access open; lifts have historic outage/maintenance caveats).

export const STANDARD_WALK_PACE_MPM = 80; // ~4.8 km/h
export const STEP_FREE_WALK_PACE_MPM = 50; // ~3.0 km/h (accessible / step-free slower pace)
export const DEFAULT_DETOUR_FACTOR = 1.25;
export const MAX_AUTO_BRIDGE_DETOUR_RATIO = 1.9;
export const MAX_AUTO_BRIDGE_WALK_M = 2800;

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;

function isValidLatLon(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Local spherical Haversine distance in rounded integer metres.
 * Returns null if any coordinate is missing, non-finite, or out of range (never NaN).
 */
export function haversineMeters(lat1, lon1, lat2, lon2) {
  if (!isValidLatLon(lat1, lon1) || !isValidLatLon(lat2, lon2)) return null;
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(rLat1) * Math.cos(rLat2) * sinLon * sinLon;
  const clamped = Math.min(1, Math.max(0, h));
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(clamped)));
}

// Simplified River Thames centreline across Zones 1–6 (Hampton Court -> Erith).
// Used solely to detect straight-line river crossings so bogus as-the-crow-flies walks are never suggested.
export const THAMES_CENTERLINE = Object.freeze([
  Object.freeze([51.4036, -0.3375]), // Hampton Court
  Object.freeze([51.4106, -0.3065]), // Kingston Bridge
  Object.freeze([51.4289, -0.3208]), // Teddington Lock
  Object.freeze([51.4573, -0.3056]), // Richmond Bridge
  Object.freeze([51.4622, -0.3183]), // Richmond Lock
  Object.freeze([51.4660, -0.3105]), // Twickenham Bridge bend
  Object.freeze([51.4770, -0.3075]), // Isleworth / Syon reach
  Object.freeze([51.4867, -0.2876]), // Kew Bridge
  Object.freeze([51.4728, -0.2704]), // Chiswick Bridge
  Object.freeze([51.4731, -0.2526]), // Barnes Railway Bridge (north of Barnes Bridge stn)
  Object.freeze([51.4878, -0.2300]), // Hammersmith Bridge
  Object.freeze([51.4666, -0.2134]), // Putney Bridge
  Object.freeze([51.4646, -0.1879]), // Wandsworth Bridge
  Object.freeze([51.4765, -0.1725]), // Battersea Reach
  Object.freeze([51.4847, -0.1501]), // Chelsea Bridge
  Object.freeze([51.4877, -0.1271]), // Vauxhall Bridge
  Object.freeze([51.4945, -0.1228]), // Lambeth Bridge
  Object.freeze([51.5008, -0.1219]), // Westminster Bridge
  Object.freeze([51.5059, -0.1200]), // Golden Jubilee / Hungerford Footbridges
  Object.freeze([51.5088, -0.1168]), // Waterloo Bridge
  Object.freeze([51.5095, -0.1045]), // Blackfriars Bridge
  Object.freeze([51.5094, -0.0985]), // Millennium Bridge
  Object.freeze([51.5087, -0.0942]), // Southwark Bridge
  Object.freeze([51.5079, -0.0877]), // London Bridge
  Object.freeze([51.5055, -0.0754]), // Tower Bridge
  Object.freeze([51.5030, -0.0540]), // Wapping / Rotherhithe reach
  Object.freeze([51.5020, -0.0320]), // Limehouse Reach north
  Object.freeze([51.4920, -0.0250]), // Limehouse Reach south
  Object.freeze([51.4848, -0.0103]), // Greenwich Foot Tunnel
  Object.freeze([51.4855, -0.0030]), // Greenwich east bend
  Object.freeze([51.4930, -0.0040]), // Blackwall Reach south
  Object.freeze([51.5015, -0.0010]), // Blackwall Reach north
  Object.freeze([51.5055, 0.0055]), // Greenwich Peninsula tip
  Object.freeze([51.4990, 0.0130]), // Bugsby's Reach
  Object.freeze([51.4970, 0.0290]), // Thames Barrier west
  Object.freeze([51.4968, 0.0370]), // Thames Barrier
  Object.freeze([51.4955, 0.0623]), // Woolwich Foot Tunnel
  Object.freeze([51.4965, 0.0950]), // Gallions Reach / Barking Creek
  Object.freeze([51.5020, 0.1250]), // Abbey Wood / Barking Riverside reach
  Object.freeze([51.4950, 0.1800]), // Erith reach
]);

// Verified public pedestrian River Thames crossings (bridges & dedicated foot tunnels).
// Excludes vehicle-only Blackwall/Silvertown Tunnels and narrow road-tunnel footway Rotherhithe Tunnel.
export const THAMES_PEDESTRIAN_CROSSINGS = Object.freeze([
  Object.freeze({ name: 'Hampton Court Bridge', lat: 51.4036, lon: -0.3375, type: 'bridge' }),
  Object.freeze({ name: 'Kingston Bridge', lat: 51.4106, lon: -0.3065, type: 'bridge' }),
  Object.freeze({ name: 'Teddington Footbridge', lat: 51.4289, lon: -0.3208, type: 'footbridge' }),
  Object.freeze({ name: 'Richmond Bridge', lat: 51.4573, lon: -0.3056, type: 'bridge' }),
  Object.freeze({ name: 'Richmond Lock Footbridge', lat: 51.4622, lon: -0.3183, type: 'footbridge' }),
  Object.freeze({ name: 'Twickenham Bridge', lat: 51.4638, lon: -0.3145, type: 'bridge' }),
  Object.freeze({ name: 'Kew Bridge', lat: 51.4867, lon: -0.2876, type: 'bridge' }),
  Object.freeze({ name: 'Chiswick Bridge', lat: 51.4728, lon: -0.2704, type: 'bridge' }),
  Object.freeze({ name: 'Barnes Railway Bridge footway', lat: 51.4726, lon: -0.2528, type: 'footbridge' }),
  Object.freeze({
    name: 'Hammersmith Bridge',
    lat: 51.4878,
    lon: -0.2300,
    type: 'bridge',
    note: 'Open to pedestrians and cyclists (closed to motor vehicles).',
  }),
  Object.freeze({ name: 'Putney Bridge', lat: 51.4666, lon: -0.2134, type: 'bridge' }),
  Object.freeze({ name: 'Wandsworth Bridge', lat: 51.4646, lon: -0.1879, type: 'bridge' }),
  Object.freeze({ name: 'Battersea Bridge', lat: 51.4812, lon: -0.1725, type: 'bridge' }),
  Object.freeze({ name: 'Albert Bridge', lat: 51.4823, lon: -0.1665, type: 'bridge' }),
  Object.freeze({ name: 'Chelsea Bridge', lat: 51.4847, lon: -0.1501, type: 'bridge' }),
  Object.freeze({ name: 'Vauxhall Bridge', lat: 51.4877, lon: -0.1271, type: 'bridge' }),
  Object.freeze({ name: 'Lambeth Bridge', lat: 51.4945, lon: -0.1228, type: 'bridge' }),
  Object.freeze({ name: 'Westminster Bridge', lat: 51.5008, lon: -0.1219, type: 'bridge' }),
  Object.freeze({ name: 'Golden Jubilee Footbridges', lat: 51.5059, lon: -0.1200, type: 'footbridge' }),
  Object.freeze({ name: 'Waterloo Bridge', lat: 51.5088, lon: -0.1168, type: 'bridge' }),
  Object.freeze({ name: 'Blackfriars Bridge', lat: 51.5095, lon: -0.1045, type: 'bridge' }),
  Object.freeze({ name: 'Millennium Bridge', lat: 51.5094, lon: -0.0985, type: 'footbridge' }),
  Object.freeze({ name: 'Southwark Bridge', lat: 51.5087, lon: -0.0942, type: 'bridge' }),
  Object.freeze({ name: 'London Bridge', lat: 51.5079, lon: -0.0877, type: 'bridge' }),
  Object.freeze({ name: 'Tower Bridge', lat: 51.5055, lon: -0.0754, type: 'bridge' }),
  Object.freeze({
    name: 'Greenwich Foot Tunnel',
    lat: 51.4848,
    lon: -0.0103,
    type: 'foot-tunnel',
    stepFreeCaveat: 'Greenwich Foot Tunnel lifts have frequent outages — check before travelling step-free.',
  }),
  Object.freeze({
    name: 'Woolwich Foot Tunnel',
    lat: 51.4955,
    lon: 0.0623,
    type: 'foot-tunnel',
    stepFreeCaveat: 'Woolwich Foot Tunnel lifts can be out for maintenance — check before travelling step-free.',
  }),
]);

// Symmetric pair key using null-byte delimiter (no collision on station names/IDs).
function pairKey(a, b) {
  const x = String(a || '').trim().toLowerCase();
  const y = String(b || '').trim().toLowerCase();
  if (!x || !y) return '';
  return x < y ? `${x}\0${y}` : `${y}\0${x}`;
}

// Explicit verified barrier overrides & blocks (overrides straight-line & generic crossing heuristics).
// Checked symmetrically by station ID or station name.
const RAW_PAIR_OVERRIDES = [
  // Blocked cross-Thames traps (no adjacent footbridge within reasonable detour)
  {
    a: 'Chiswick',
    b: 'Kew Gardens',
    blocked: true,
    barrier: 'thames',
    crossingName: 'Kew Bridge',
    realWalkM: 3050,
    note: 'Crosses the River Thames — real walk via Kew Bridge is roughly 3.0 km (38+ min), not the straight-line 1.3 km.',
  },
  {
    a: 'Chiswick',
    b: 'Mortlake',
    blocked: true,
    barrier: 'thames',
    crossingName: 'Chiswick Bridge',
    realWalkM: 2550,
    note: 'Crosses the River Thames — detour via Chiswick Bridge is roughly 2.6 km.',
  },
  {
    a: 'Barnes',
    b: 'Putney Bridge',
    blocked: true,
    barrier: 'thames',
    crossingName: 'Hammersmith Bridge / Putney Bridge',
    realWalkM: 3600,
    note: 'Crosses the River Thames — nearest crossings (Hammersmith or Putney Bridge) make this roughly 3.6 km.',
  },
  {
    a: 'Barnes Bridge',
    b: 'Kew Gardens',
    blocked: true,
    barrier: 'thames',
    crossingName: 'Chiswick Bridge / Kew Bridge',
    realWalkM: 3400,
    note: 'Crosses the River Thames — detour via Chiswick Bridge or Kew Bridge is over 3.4 km.',
  },
  {
    a: 'Mortlake',
    b: 'Kew Gardens',
    blocked: true,
    barrier: 'thames',
    crossingName: 'Chiswick Bridge / Kew Bridge',
    realWalkM: 2650,
    note: 'Crosses the River Thames — no direct bridge; detour is over 2.6 km.',
  },
  {
    a: 'Greenwich',
    b: 'North Greenwich',
    blocked: true,
    barrier: 'thames-peninsula',
    crossingName: 'Thames Path (Greenwich Peninsula)',
    realWalkM: 4100,
    note: 'Greenwich Peninsula river bend — real riverside walk is roughly 4.1 km, not straight-line.',
  },
  {
    a: 'Cutty Sark for Maritime Greenwich',
    b: 'North Greenwich',
    blocked: true,
    barrier: 'thames-peninsula',
    crossingName: 'Thames Path (Greenwich Peninsula)',
    realWalkM: 3600,
    note: 'Greenwich Peninsula river bend — real riverside walk is roughly 3.6 km.',
  },
  {
    a: 'Deptford',
    b: 'Island Gardens',
    blocked: true,
    barrier: 'thames',
    crossingName: 'Greenwich Foot Tunnel',
    realWalkM: 2350,
    note: 'Crosses the River Thames — requires detouring via Greenwich Foot Tunnel (~2.4 km).',
  },
  {
    a: 'Deptford',
    b: 'Canary Wharf',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames with no direct pedestrian bridge.',
  },
  {
    a: 'Woolwich Dockyard',
    b: 'King George V',
    blocked: true,
    barrier: 'thames',
    crossingName: 'Woolwich Foot Tunnel',
    realWalkM: 2550,
    note: 'Crosses the River Thames — Woolwich Foot Tunnel sits east of Woolwich Dockyard (~2.6 km walk).',
  },
  {
    a: 'Woolwich Dockyard',
    b: 'London City Airport',
    blocked: true,
    barrier: 'thames-docks',
    note: 'Crosses the River Thames and Royal Docks with no direct pedestrian route.',
  },
  {
    a: 'Woolwich Dockyard',
    b: 'Pontoon Dock',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames with no adjacent pedestrian crossing.',
  },
  {
    a: 'Woolwich Dockyard',
    b: 'Gallions Reach',
    blocked: true,
    barrier: 'thames-docks',
    note: 'Crosses the River Thames and Royal Docks with no direct pedestrian crossing.',
  },
  {
    a: 'Woolwich',
    b: 'London City Airport',
    blocked: true,
    barrier: 'thames-docks',
    note: 'Crosses the River Thames and King George V Dock — no direct pedestrian route.',
  },
  {
    a: 'Woolwich Arsenal',
    b: 'London City Airport',
    blocked: true,
    barrier: 'thames-docks',
    note: 'Crosses the River Thames and King George V Dock — no direct pedestrian route.',
  },
  {
    a: 'Woolwich',
    b: 'Gallions Reach',
    blocked: true,
    barrier: 'thames-docks',
    note: 'Crosses the River Thames and Royal Docks — no direct pedestrian route.',
  },
  {
    a: 'Woolwich Arsenal',
    b: 'Gallions Reach',
    blocked: true,
    barrier: 'thames-docks',
    note: 'Crosses the River Thames and Royal Docks — no direct pedestrian route.',
  },
  {
    a: 'Charlton',
    b: 'Pontoon Dock',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames near the Thames Barrier — no public pedestrian crossing.',
  },
  {
    a: 'Charlton',
    b: 'London City Airport',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames — no public pedestrian crossing.',
  },
  {
    a: 'Wapping',
    b: 'Rotherhithe',
    blocked: true,
    barrier: 'thames-road-tunnel',
    crossingName: 'Rotherhithe Tunnel (not recommended on foot)',
    note: 'River Thames barrier — Rotherhithe Tunnel is a narrow road tunnel unsuitable for routine station walks.',
  },
  {
    a: 'North Greenwich',
    b: 'East India',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames — Blackwall and Silvertown Tunnels have no pedestrian footway.',
  },
  {
    a: 'North Greenwich',
    b: 'Blackwall',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames — Blackwall Tunnel is vehicle-only.',
  },
  {
    a: 'North Greenwich',
    b: 'Canning Town',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames with no direct pedestrian crossing.',
  },
  {
    a: 'North Greenwich',
    b: 'Royal Victoria',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames with no direct pedestrian crossing.',
  },
  {
    a: 'North Greenwich',
    b: 'Custom House for ExCel',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses the River Thames with no direct pedestrian crossing.',
  },
  {
    a: 'North Greenwich',
    b: 'Island Gardens',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses Blackwall Reach with no pedestrian bridge or tunnel.',
  },
  {
    a: 'North Greenwich',
    b: 'Canary Wharf',
    blocked: true,
    barrier: 'thames',
    note: 'Crosses Blackwall Reach with no pedestrian bridge or tunnel.',
  },
  {
    a: 'Woolwich',
    b: 'Beckton',
    blocked: true,
    barrier: 'thames-docks',
    note: 'Crosses the River Thames and Royal Docks with no direct pedestrian route.',
  },

  // Verified pedestrian bridge & foot-tunnel crossings (real walking distances)
  {
    a: 'Cutty Sark for Maritime Greenwich',
    b: 'Island Gardens',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Greenwich Foot Tunnel',
    realWalkM: 820,
    note: 'Via Greenwich Foot Tunnel (~820 m).',
    stepFreeCaveat: 'Greenwich Foot Tunnel lifts have frequent outages — check before travelling step-free.',
  },
  {
    a: 'Greenwich',
    b: 'Island Gardens',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Greenwich Foot Tunnel',
    realWalkM: 1320,
    note: 'Via Cutty Sark and Greenwich Foot Tunnel (~1.3 km).',
    stepFreeCaveat: 'Greenwich Foot Tunnel lifts have frequent outages — check before travelling step-free.',
  },
  {
    a: 'Woolwich',
    b: 'King George V',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Woolwich Foot Tunnel',
    realWalkM: 1450,
    note: 'Via Woolwich Foot Tunnel (~1.5 km).',
    stepFreeCaveat: 'Woolwich Foot Tunnel lifts can be out for maintenance — check before travelling step-free.',
  },
  {
    a: 'Woolwich Arsenal',
    b: 'King George V',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Woolwich Foot Tunnel',
    realWalkM: 1620,
    note: 'Via Woolwich Foot Tunnel (~1.6 km).',
    stepFreeCaveat: 'Woolwich Foot Tunnel lifts can be out for maintenance — check before travelling step-free.',
  },
  {
    a: 'Putney',
    b: 'Putney Bridge',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Putney Bridge',
    realWalkM: 1080,
    note: 'Via Putney Bridge (~1.1 km).',
  },
  {
    a: 'Barnes Bridge',
    b: 'Chiswick',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Barnes Railway Bridge footway',
    realWalkM: 1700,
    note: 'Via Barnes Railway Bridge pedestrian footway (~1.7 km).',
  },
  {
    a: 'Kew Bridge',
    b: 'Kew Gardens',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Kew Bridge',
    realWalkM: 1740,
    note: 'Via Kew Bridge (~1.7 km).',
  },
  {
    a: 'Wandsworth Town',
    b: 'Imperial Wharf',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Wandsworth Bridge',
    realWalkM: 1960,
    note: 'Via Wandsworth Bridge (~2.0 km).',
  },
  {
    a: 'Battersea Park',
    b: 'Sloane Square',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Chelsea Bridge',
    realWalkM: 2050,
    note: 'Via Chelsea Bridge (~2.1 km).',
  },
  {
    a: 'Vauxhall',
    b: 'Pimlico',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Vauxhall Bridge',
    realWalkM: 940,
    note: 'Via Vauxhall Bridge (~940 m).',
  },
  {
    a: 'Embankment',
    b: 'Waterloo',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Golden Jubilee Footbridges',
    realWalkM: 880,
    note: 'Via Golden Jubilee Footbridges (~880 m).',
  },
  {
    a: 'Westminster',
    b: 'Waterloo',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Westminster Bridge',
    realWalkM: 1030,
    note: 'Via Westminster Bridge (~1.0 km).',
  },
  {
    a: 'Blackfriars',
    b: 'Waterloo',
    blocked: false,
    barrier: 'thames',
    crossingName: 'Blackfriars Bridge',
    realWalkM: 1350,
    note: 'Via Blackfriars Bridge (~1.4 km).',
  },
  {
    a: 'Tower Hill',
    b: 'London Bridge',
    blocked: false,
    barrier: 'thames',
    crossingName: 'London Bridge',
    realWalkM: 1080,
    note: 'Via London Bridge (~1.1 km).',
  },
];

export const BARRIER_PAIR_OVERRIDES = new Map(
  RAW_PAIR_OVERRIDES.map((rule) => [pairKey(rule.a, rule.b), Object.freeze(rule)])
);

function lookupPairOverride(fromStn, toStn) {
  if (fromStn.id && toStn.id) {
    const byId = BARRIER_PAIR_OVERRIDES.get(pairKey(fromStn.id, toStn.id));
    if (byId) return byId;
  }
  if (fromStn.name && toStn.name) {
    const byName = BARRIER_PAIR_OVERRIDES.get(pairKey(fromStn.name, toStn.name));
    if (byName) return byName;
  }
  return null;
}

// Planar segment intersection check in (lon, lat) space (accurate to metres at London scale).
function segmentsIntersect(aLat, aLon, bLat, bLon, cLat, cLon, dLat, dLon) {
  const cross = (pLat, pLon, qLat, qLon, rLat, rLon) =>
    (qLon - pLon) * (rLat - pLat) - (qLat - pLat) * (rLon - pLon);
  const onSeg = (pLat, pLon, qLat, qLon, rLat, rLon) =>
    rLon >= Math.min(pLon, qLon) - 1e-9 &&
    rLon <= Math.max(pLon, qLon) + 1e-9 &&
    rLat >= Math.min(pLat, qLat) - 1e-9 &&
    rLat <= Math.max(pLat, qLat) + 1e-9;

  const d1 = cross(aLat, aLon, bLat, bLon, cLat, cLon);
  const d2 = cross(aLat, aLon, bLat, bLon, dLat, dLon);
  const d3 = cross(cLat, cLon, dLat, dLon, aLat, aLon);
  const d4 = cross(cLat, cLon, dLat, dLon, bLat, bLon);

  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  if (d1 === 0 && onSeg(aLat, aLon, bLat, bLon, cLat, cLon)) return true;
  if (d2 === 0 && onSeg(aLat, aLon, bLat, bLon, dLat, dLon)) return true;
  if (d3 === 0 && onSeg(cLat, cLon, dLat, dLon, aLat, aLon)) return true;
  if (d4 === 0 && onSeg(cLat, cLon, dLat, dLon, bLat, bLon)) return true;
  return false;
}

/** Returns true if the straight line between two valid coordinates crosses the Thames centreline. */
export function crossesThames(lat1, lon1, lat2, lon2) {
  if (!isValidLatLon(lat1, lon1) || !isValidLatLon(lat2, lon2)) return false;
  for (let i = 0; i < THAMES_CENTERLINE.length - 1; i++) {
    const p = THAMES_CENTERLINE[i];
    const q = THAMES_CENTERLINE[i + 1];
    if (segmentsIntersect(lat1, lon1, lat2, lon2, p[0], p[1], q[0], q[1])) {
      return true;
    }
  }
  return false;
}

function findBestCrossingRoute(fromStn, toStn) {
  let best = null;
  for (let i = 0; i < THAMES_PEDESTRIAN_CROSSINGS.length; i++) {
    const c = THAMES_PEDESTRIAN_CROSSINGS[i];
    const d1 = haversineMeters(fromStn.lat, fromStn.lon, c.lat, c.lon);
    const d2 = haversineMeters(c.lat, c.lon, toStn.lat, toStn.lon);
    if (d1 === null || d2 === null) continue;
    const total = d1 + d2;
    if (!best || total < best.straightViaM) {
      best = { crossing: c, straightViaM: total };
    }
  }
  return best;
}

/**
 * Estimates walking distance and minutes between two station records with barrier & Thames crossing checks.
 * Accepts options: { stepFree = false, stepFreeDetourMult = 1 }.
 */
export function estimateWalk(fromStn, toStn, opts = {}) {
  const stepFree = Boolean(opts.stepFree);
  const rawMult = opts.stepFreeDetourMult;
  const sfMult = stepFree && Number.isFinite(rawMult) && rawMult >= 1 && rawMult <= 2 ? rawMult : 1;
  const paceMpm = stepFree ? STEP_FREE_WALK_PACE_MPM : STANDARD_WALK_PACE_MPM;

  if (!fromStn || !toStn) {
    return {
      ok: false,
      distM: null,
      walkDistM: null,
      walkMin: null,
      detourFactor: null,
      barrierBlocked: false,
      barrierApplied: false,
      barrierNote: 'Missing station coordinates.',
      crossingName: null,
      stepFreeCaveat: null,
      paceMpm,
    };
  }

  const straightM = haversineMeters(fromStn.lat, fromStn.lon, toStn.lat, toStn.lon);
  if (straightM === null) {
    return {
      ok: false,
      distM: null,
      walkDistM: null,
      walkMin: null,
      detourFactor: null,
      barrierBlocked: false,
      barrierApplied: false,
      barrierNote: 'Invalid station coordinates.',
      crossingName: null,
      stepFreeCaveat: null,
      paceMpm,
    };
  }

  if (straightM === 0) {
    return {
      ok: true,
      distM: 0,
      walkDistM: 0,
      walkMin: 0,
      detourFactor: 1,
      barrierBlocked: false,
      barrierApplied: false,
      barrierNote: null,
      crossingName: null,
      stepFreeCaveat: null,
      paceMpm,
    };
  }

  const override = lookupPairOverride(fromStn, toStn);
  if (override) {
    if (override.blocked) {
      return {
        ok: false,
        distM: straightM,
        walkDistM: override.realWalkM ?? null,
        walkMin: null,
        detourFactor: override.realWalkM ? Math.round((override.realWalkM / straightM) * 100) / 100 : null,
        barrierBlocked: true,
        barrierApplied: true,
        barrierNote: override.note,
        crossingName: override.crossingName || null,
        stepFreeCaveat: null,
        paceMpm,
      };
    }
    const baseWalkM = Math.max(straightM, override.realWalkM || Math.round(straightM * DEFAULT_DETOUR_FACTOR));
    const walkDistM = Math.round(baseWalkM * sfMult);
    return {
      ok: true,
      distM: straightM,
      walkDistM,
      walkMin: Math.max(1, Math.ceil(walkDistM / paceMpm)),
      detourFactor: Math.round((walkDistM / straightM) * 100) / 100,
      barrierBlocked: false,
      barrierApplied: true,
      barrierNote: override.note,
      crossingName: override.crossingName || null,
      stepFreeCaveat: override.stepFreeCaveat || null,
      paceMpm,
    };
  }

  if (crossesThames(fromStn.lat, fromStn.lon, toStn.lat, toStn.lon)) {
    const best = findBestCrossingRoute(fromStn, toStn);
    if (!best) {
      return {
        ok: false,
        distM: straightM,
        walkDistM: null,
        walkMin: null,
        detourFactor: null,
        barrierBlocked: true,
        barrierApplied: true,
        barrierNote: 'Crosses the River Thames with no verified pedestrian crossing.',
        crossingName: null,
        stepFreeCaveat: null,
        paceMpm,
      };
    }
    const viaWalkM = Math.round(Math.max(straightM * 1.15, best.straightViaM * DEFAULT_DETOUR_FACTOR) * sfMult);
    const ratio = viaWalkM / straightM;
    if (ratio > MAX_AUTO_BRIDGE_DETOUR_RATIO || viaWalkM > MAX_AUTO_BRIDGE_WALK_M) {
      return {
        ok: false,
        distM: straightM,
        walkDistM: viaWalkM,
        walkMin: null,
        detourFactor: Math.round(ratio * 100) / 100,
        barrierBlocked: true,
        barrierApplied: true,
        barrierNote: `Crosses the River Thames — nearest crossing (${best.crossing.name}) makes this roughly ${(viaWalkM / 1000).toFixed(1)} km.`,
        crossingName: best.crossing.name,
        stepFreeCaveat: null,
        paceMpm,
      };
    }
    return {
      ok: true,
      distM: straightM,
      walkDistM: viaWalkM,
      walkMin: Math.max(1, Math.ceil(viaWalkM / paceMpm)),
      detourFactor: Math.round(ratio * 100) / 100,
      barrierBlocked: false,
      barrierApplied: true,
      barrierNote: best.crossing.note
        ? `Via ${best.crossing.name}. ${best.crossing.note}`
        : `Via ${best.crossing.name}.`,
      crossingName: best.crossing.name,
      stepFreeCaveat: best.crossing.stepFreeCaveat || null,
      paceMpm,
    };
  }

  const walkDistM = Math.round(straightM * DEFAULT_DETOUR_FACTOR * sfMult);
  return {
    ok: true,
    distM: straightM,
    walkDistM,
    walkMin: Math.max(1, Math.ceil(walkDistM / paceMpm)),
    detourFactor: Math.round((walkDistM / straightM) * 100) / 100,
    barrierBlocked: false,
    barrierApplied: false,
    barrierNote: null,
    crossingName: null,
    stepFreeCaveat: null,
    paceMpm,
  };
}
