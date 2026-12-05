// Builds public/js/tfl-zones.js from the official TfL detailed station data CSVs + London stations.csv
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const DEFAULT_SRC_DIR = path.resolve(ROOT_DIR, 'data/tfl-station-data');
const DEFAULT_OUT_FILE = path.resolve(ROOT_DIR, 'public/js/tfl-zones.js');

function parseCliArgs(argv) {
  let input = null;
  let output = null;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--input' || arg === '-i') {
      input = argv[++i];
    } else if (arg.startsWith('--input=')) {
      input = arg.slice('--input='.length);
    } else if (arg === '--output' || arg === '-o') {
      output = argv[++i];
    } else if (arg.startsWith('--output=')) {
      output = arg.slice('--output='.length);
    } else if (!arg.startsWith('-') && !input) {
      input = arg;
    }
  }
  return { input, output, help };
}

const cli = parseCliArgs(process.argv.slice(2));
if (cli.help) {
  console.log('Usage: node scripts/build-tfl-zones.mjs [--input <dir>] [--output <file>]');
  console.log('Env vars: TFL_DATA_DIR, TFL_ZONES_OUT');
  console.log(`Defaults: --input ${DEFAULT_SRC_DIR} --output ${DEFAULT_OUT_FILE}`);
  process.exit(0);
}

const SRC_DIR = path.resolve(cli.input || process.env.TFL_DATA_DIR || DEFAULT_SRC_DIR);
const OUT_FILE = path.resolve(cli.output || process.env.TFL_ZONES_OUT || DEFAULT_OUT_FILE);

if (!fs.existsSync(SRC_DIR)) {
  console.error(`TfL station data directory not found: ${SRC_DIR}`);
  console.error('Pass --input <dir> or set TFL_DATA_DIR to the directory containing Platforms.csv, PlatformServices.csv, StationPoints.csv, Stations.csv, FeedInfo.csv, and London stations.csv.');
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\r' || c === '\n') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        if (row.some((v) => v.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += c;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((v) => v.length > 0)) rows.push(row);
  }
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (r[idx] ?? '').trim();
    });
    return obj;
  });
}

const LINE_LABELS = {
  bakerloo: 'Bakerloo',
  central: 'Central',
  circle: 'Circle',
  district: 'District',
  'hammersmith-city': 'Hammersmith & City',
  jubilee: 'Jubilee',
  metropolitan: 'Metropolitan',
  northern: 'Northern',
  piccadilly: 'Piccadilly',
  victoria: 'Victoria',
  'waterloo-city': 'Waterloo & City',
  elizabeth: 'Elizabeth line',
  dlr: 'DLR',
  liberty: 'Liberty',
  lioness: 'Lioness',
  mildmay: 'Mildmay',
  suffragette: 'Suffragette',
  weaver: 'Weaver',
  windrush: 'Windrush',
  thameslink: 'Thameslink',
  'national-rail': 'National Rail',
  tram: 'Tram',
  'london-cable-car': 'IFS Cloud Cable Car',
};

const TUBE_LINES = new Set([
  'Bakerloo',
  'Central',
  'Circle',
  'District',
  'Hammersmith & City',
  'Jubilee',
  'Metropolitan',
  'Northern',
  'Piccadilly',
  'Victoria',
  'Waterloo & City',
]);

// TfL Stations.csv hubs with on-site National Rail services lacking a national-rail row in PlatformServices.csv
const EXTRA_NR_TFL_IDS = new Set(['HUBWAT', 'HUBLEW', '940GZZDLSIT']);

// WCML/ECML/MML/BML/SWML/PDL/WRL stations already modelled directly in public/js/data.js STATIONS
const MAIN_DATA_EXCLUDED_NORM = new Set([
  'euston',
  'kings cross st pancras',
  'moorgate',
  'finsbury park',
  'victoria',
  'london bridge',
  'waterloo',
]);

// London stations.csv names that duplicate an entry already in TfL Stations.csv under another name
const LONDON_CSV_ALIASES = new Map([
  ['crossharbour and london arena', 'crossharbour'],
  ['custom house', 'custom house for excel'],
  ['kings cross', 'kings cross st pancras'],
  ['kings cross st pancras', 'kings cross st pancras'],
  ['st pancras', 'kings cross st pancras'],
]);

function normName(s) {
  return s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\./g, '')
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\bstation\b/g, '')
    .replace(/\bunderground\b/g, '')
    .replace(/\bdlr\b/g, '')
    .replace(/\btram stop\b/g, '')
    .replace(/[&]/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeZoneString(raw) {
  if (!raw) return '';
  if (/outside/i.test(raw)) return 'Outside';
  const parts = raw
    .split(/[|,/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  // Deduplicate and sort numerically
  const uniq = [...new Set(parts)].sort((a, b) => Number(a) - Number(b));
  return uniq.join('/');
}

function isZones1to3(zone) {
  return /^(1|1\/2|2|2\/3|3|3\/4|3\/Trams fare zone)$/.test(zone);
}

function haversineMetres(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 1. Read Platforms -> map PlatformUniqueId -> StationUniqueId
const platforms = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'Platforms.csv'), 'utf8'));
const platToStation = new Map();
for (const p of platforms) {
  if (p.UniqueId && p.StationUniqueId) {
    platToStation.set(p.UniqueId, p.StationUniqueId);
  }
}

// 2. Read PlatformServices -> map StationUniqueId -> Set<Line>
const services = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'PlatformServices.csv'), 'utf8'));
const stationLines = new Map();
for (const sv of services) {
  const stId = platToStation.get(sv.PlatformUniqueId);
  if (!stId || !sv.Line) continue;
  if (!stationLines.has(stId)) stationLines.set(stId, new Set());
  stationLines.get(stId).add(LINE_LABELS[sv.Line] || sv.Line);
}

// 3. Read StationPoints -> map StationUniqueId -> { lat, lon } (prefer non-Bus points so bus stops don't skew centroids)
const points = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'StationPoints.csv'), 'utf8'));
const stationPointBuckets = new Map();
for (const pt of points) {
  const lat = parseFloat(pt.Lat);
  const lon = parseFloat(pt.Lon);
  if (!pt.StationUniqueId || Number.isNaN(lat) || Number.isNaN(lon)) continue;
  if (!stationPointBuckets.has(pt.StationUniqueId)) {
    stationPointBuckets.set(pt.StationUniqueId, { rail: [], all: [] });
  }
  const bucket = stationPointBuckets.get(pt.StationUniqueId);
  bucket.all.push([lat, lon]);
  if (!/^Bus\b/i.test(pt.AreaName || '')) bucket.rail.push([lat, lon]);
}
const stationCoords = new Map();
for (const [id, bucket] of stationPointBuckets.entries()) {
  const pts = bucket.rail.length ? bucket.rail : bucket.all;
  const lat = +(pts.reduce((s, p) => s + p[0], 0) / pts.length).toFixed(5);
  const lon = +(pts.reduce((s, p) => s + p[1], 0) / pts.length).toFixed(5);
  stationCoords.set(id, [lat, lon]);
}

// 4. Read London stations.csv for postcodes, coordinates & additional National Rail / Tram stations
const londonRows = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'London stations.csv'), 'utf8'));
const londonByNorm = new Map();
for (const r of londonRows) {
  const k = normName(r.Station);
  if (!londonByNorm.has(k)) londonByNorm.set(k, r);
}

// 5. Read authoritative Oct 2026 TfL Stations.csv
const tflRows = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'Stations.csv'), 'utf8'));
const feedInfo = parseCsv(fs.readFileSync(path.join(SRC_DIR, 'FeedInfo.csv'), 'utf8'))[0] || {};

const merged = [];
const seenNorm = new Set();

for (const r of tflRows) {
  const zone = normalizeZoneString(r.FareZones);
  if (!r.Name || !zone) continue;
  const key = normName(r.Name);
  seenNorm.add(key);
  const extra = londonByNorm.get(key);
  const lineSet = new Set(stationLines.get(r.UniqueId) || []);
  if (EXTRA_NR_TFL_IDS.has(r.UniqueId)) lineSet.add('National Rail');
  const lines = [...lineSet].sort();
  const isTube = lines.some((l) => TUBE_LINES.has(l));
  const isNr = lines.includes('National Rail') || lines.includes('Thameslink');
  const coord = stationCoords.get(r.UniqueId);
  const lat = coord
    ? coord[0]
    : extra?.Latitude
      ? +parseFloat(extra.Latitude).toFixed(5)
      : null;
  const lon = coord
    ? coord[1]
    : extra?.Longitude
      ? +parseFloat(extra.Longitude).toFixed(5)
      : null;

  merged.push({
    name: r.Name.replace(/\s+Station$/i, '').trim(),
    zone,
    lines,
    postcode: extra?.Postcode || '',
    source: 'tfl',
    isNr,
    isTube,
    lat,
    lon,
    normKey: key,
  });
}

// 6. Append stations present in London stations.csv that are not already in TfL Stations.csv (e.g. suburban National Rail & Trams)
for (const r of londonRows) {
  const rawKey = normName(r.Station);
  const key = LONDON_CSV_ALIASES.get(rawKey) || rawKey;
  if (seenNorm.has(key)) continue;
  const zone = normalizeZoneString(r.Zone);
  if (!r.Station || !zone) continue;
  seenNorm.add(key);
  const isTram = zone === '3/4/5/6';
  const lat = r.Latitude ? +parseFloat(r.Latitude).toFixed(5) : null;
  const lon = r.Longitude ? +parseFloat(r.Longitude).toFixed(5) : null;
  merged.push({
    name: r.Station,
    zone,
    lines: isTram ? ['Tram'] : ['National Rail'],
    postcode: r.Postcode || '',
    source: 'london',
    isNr: !isTram,
    isTube: false,
    lat,
    lon,
    normKey: key,
  });
}

// 7. Compute nearest London Underground station for every Zone 1-3 National Rail station
const tubeStations = merged.filter((s) => s.isTube && s.lat != null && s.lon != null);
for (const s of merged) {
  if (!s.isNr || !isZones1to3(s.zone) || s.lat == null || s.lon == null) {
    s.nearestTube = null;
    continue;
  }
  if (s.isTube) {
    s.nearestTube = [s.name, s.zone, 0, 0];
    continue;
  }
  let best = null;
  for (const t of tubeStations) {
    const d = haversineMetres(s.lat, s.lon, t.lat, t.lon);
    if (!best || d < best.d) best = { t, d };
  }
  if (best) {
    const distM = Math.round(best.d);
    const walkMin = Math.max(1, Math.round((distM * 1.25) / 80));
    s.nearestTube = [best.t.name, best.t.zone, distM, walkMin];
  } else {
    s.nearestTube = null;
  }
}

merged.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

// Summary stats & verification for stdout
const byZone = new Map();
for (const s of merged) byZone.set(s.zone, (byZone.get(s.zone) || 0) + 1);
const z13Nr = merged.filter((s) => s.isNr && isZones1to3(s.zone));
const z13NrExclMain = z13Nr.filter((s) => !MAIN_DATA_EXCLUDED_NORM.has(s.normKey));
const z13NrMissingCoords = z13Nr.filter((s) => s.lat == null || s.lon == null);

console.log(`Merged ${merged.length} stations (${tflRows.length} from TfL Stations.csv, feed ${feedInfo.FeedStartDate || 'Oct 2026'})`);
console.log(`Tube stations: ${tubeStations.length} | Total NR: ${merged.filter((s) => s.isNr).length} | Z1-3 NR: ${z13Nr.length} (${z13NrExclMain.length} excl. main-line STATIONS) | Missing coords: ${z13NrMissingCoords.length}`);
console.log('Top zones:', [...byZone.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12));

const verifyNames = ['Putney', 'Wandsworth Town', 'Clapham Junction', 'Earlsfield', 'Balham', 'Wimbledon', 'Vauxhall', 'Stratford'];
console.log('Sample Z1-3 NR nearestTube checks:');
for (const n of verifyNames) {
  const st = merged.find((s) => s.name === n);
  console.log(`  ${n} (Z${st?.zone}, isNr=${st?.isNr}, isTube=${st?.isTube}) -> ${st?.nearestTube ? JSON.stringify(st.nearestTube) : 'null'}`);
}

// Compact array-of-tuples format to keep bundle lean
// [name, zone, linesString, postcode, flags (bit1=isNr, bit2=isTube), lat, lon, nearestTube?]
const compact = merged.map((s) => {
  const flags = (s.isNr ? 1 : 0) | (s.isTube ? 2 : 0);
  const tuple = [s.name, s.zone, s.lines.join(' · '), s.postcode, flags, s.lat, s.lon];
  if (s.nearestTube) tuple.push(s.nearestTube);
  return tuple;
});

const output = `// Auto-generated from official TfL station data (Feed: ${feedInfo.FeedStartDate || '2026-10-20'}) + London stations directory
// Total stations: ${merged.length}
export const TFL_FEED_DATE = ${JSON.stringify((feedInfo.FeedStartDate || '2026-10-20').slice(0, 10))};

// Tuple format: [name, zone, lines, postcode, flags, lat, lon, nearestTube?]
// flags: bit 1 = isNr, bit 2 = isTube; nearestTube = [name, zone, distM, walkMin]
const RAW_TFL_STATIONS = ${JSON.stringify(compact)};

export const TFL_STATIONS = RAW_TFL_STATIONS.map(([name, zone, lines, postcode, flags, lat, lon, nt]) => ({
  name,
  zone,
  lines: lines ? lines.split(' · ') : [],
  linesText: lines,
  postcode,
  isNr: Boolean(flags & 1),
  isTube: Boolean(flags & 2),
  lat,
  lon,
  nearestTube: nt ? { name: nt[0], zone: nt[1], distM: nt[2], walkMin: nt[3] } : null,
}));
`;

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, output, 'utf8');
console.log(`Wrote ${OUT_FILE} (${(output.length / 1024).toFixed(1)} KiB)`);
