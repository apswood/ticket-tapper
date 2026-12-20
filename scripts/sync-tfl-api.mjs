#!/usr/bin/env node
/**
 * Build-time TfL Open Data API sync script (Node 22 ESM, zero external deps).
 *
 * Refreshes local gitignored TfL station data under data/tfl-station-data/ so
 * `npm run build:zones` can rebuild public/js/tfl-zones.js on demand while
 * keeping National Rail fares (fares_full) untouched and zero runtime
 * third-party API calls in the browser.
 *
 * Official endpoints:
 *   - https://api.tfl.gov.uk/stationdata/tfl-stationdata-detailed.zip
 *   - https://api.tfl.gov.uk/Line/thameslink/StopPoints
 *   - https://api.tfl.gov.uk/Journey/JourneyResults/{from}/to/{to} (CLI --verify-walk only)
 *
 * Attribution: Powered by TfL Open Data (Open Government Licence v2.0).
 * Optional env var: TFL_APP_KEY (never logged or written to any file/error).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
export const DEFAULT_OUT_DIR = path.resolve(ROOT_DIR, 'data/tfl-station-data');
export const ALLOWED_TFL_HOST = 'api.tfl.gov.uk';
export const TFL_LICENCE = 'OGL v2.0 — Powered by TfL Open Data';

export const TFL_STATION_DATA_ZIP_URL =
  'https://api.tfl.gov.uk/stationdata/tfl-stationdata-detailed.zip';
export const TFL_THAMESLINK_STOPPOINTS_URL =
  'https://api.tfl.gov.uk/Line/thameslink/StopPoints';
export const TFL_JOURNEY_RESULTS_BASE =
  'https://api.tfl.gov.uk/Journey/JourneyResults';

export const ALLOWED_WALKING_SPEEDS = new Set(['slow', 'average', 'fast']);
export const ALLOWED_MODES = new Set([
  'tube',
  'overground',
  'elizabeth-line',
  'dlr',
  'national-rail',
  'tram',
  'bus',
  'walking',
  'river-bus',
  'cable-car',
]);
export const ALLOWED_ACCESSIBILITY_PREFS = new Set([
  'NoRequirements',
  'NoSolidStairs',
  'NoEscalators',
  'StepFreeToVehicle',
  'StepFreeToPlatform',
]);

export const ZIP_LIMITS = Object.freeze({
  maxEntries: 500,
  maxEntryBytes: 64 * 1024 * 1024,
  maxTotalBytes: 128 * 1024 * 1024,
  maxCompressionRatio: 200,
});

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

/**
 * Redacts any TfL API key (raw, URI-encoded, or query-param value) from logs/errors.
 */
export function redactSecret(value, secret = '') {
  let out = String(value ?? '');
  if (secret && typeof secret === 'string' && secret.trim()) {
    const raw = secret.trim();
    out = out.split(raw).join('[REDACTED]');
    const encoded = encodeURIComponent(raw);
    if (encoded !== raw) {
      out = out.split(encoded).join('[REDACTED]');
    }
  }
  out = out.replace(/([?&]app_key=)[^&\s"'#]*/gi, '$1[REDACTED]');
  out = out.replace(/(\bapp_key\s*[:=]\s*["']?)[^"'\s&,}]+/gi, '$1[REDACTED]');
  return out;
}

/**
 * Validates that a URL strictly targets https://api.tfl.gov.uk on default port 443
 * with no embedded credentials, control characters, or backslashes.
 */
export function validateTflApiUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Invalid TfL API URL: must be a non-empty string');
  }
  if (CONTROL_CHARS_RE.test(rawUrl) || rawUrl.includes('\\')) {
    throw new Error('Invalid TfL API URL: disallowed control characters or backslashes');
  }
  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid TfL API URL: cannot parse "${redactSecret(trimmed).slice(0, 80)}"`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Disallowed TfL API protocol "${parsed.protocol}" (https: required)`);
  }
  if (parsed.hostname.toLowerCase() !== ALLOWED_TFL_HOST) {
    throw new Error(
      `Disallowed TfL API host "${parsed.hostname}" (only ${ALLOWED_TFL_HOST} is permitted)`
    );
  }
  if (parsed.username || parsed.password) {
    throw new Error('Disallowed credentials in TfL API URL');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error(
      `Disallowed TfL API port "${parsed.port}" (only default HTTPS port 443 is permitted)`
    );
  }
  return parsed.toString();
}

function getEffectiveAppKey(appKey) {
  const key = String(appKey ?? process.env.TFL_APP_KEY ?? '').trim();
  if (!key || key.startsWith('your-')) return '';
  if (CONTROL_CHARS_RE.test(key)) {
    throw new Error('Invalid TFL_APP_KEY: contains control characters');
  }
  return key;
}

export function buildTflUrl(baseUrl, queryParams = {}, appKey = '') {
  const validated = validateTflApiUrl(baseUrl);
  const url = new URL(validated);
  for (const [k, v] of Object.entries(queryParams)) {
    if (v === undefined || v === null || v === '') continue;
    url.searchParams.set(k, String(v));
  }
  if (appKey) {
    url.searchParams.set('app_key', appKey);
  }
  return validateTflApiUrl(url.toString());
}

export function sanitizeLocationParam(raw, fieldName = 'location') {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${fieldName}: expected a string`);
  }
  if (CONTROL_CHARS_RE.test(raw)) {
    throw new Error(`Invalid ${fieldName}: contains control characters`);
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) {
    throw new Error(`Invalid ${fieldName}: length must be 1..64`);
  }
  if (trimmed.includes('..') || /[/?#\\]/.test(trimmed)) {
    throw new Error(`Invalid ${fieldName}: disallowed path characters`);
  }
  if (!/^[A-Za-z0-9.,\s-]+$/.test(trimmed)) {
    throw new Error(`Invalid ${fieldName}: contains disallowed characters`);
  }
  return trimmed;
}

export function validateJourneyParams({
  from,
  to,
  date,
  time,
  maxWalkingMinutes,
  walkingSpeed,
  accessibilityPreference,
  mode,
} = {}) {
  const cleanFrom = sanitizeLocationParam(from, 'from');
  const cleanTo = sanitizeLocationParam(to, 'to');
  const out = { from: cleanFrom, to: cleanTo, query: {} };

  if (date !== undefined && date !== null && String(date).trim() !== '') {
    const d = String(date).trim();
    if (!/^\d{8}$/.test(d)) {
      throw new Error(`Invalid date "${d}": expected yyyyMMdd`);
    }
    const y = Number(d.slice(0, 4));
    const m = Number(d.slice(4, 6));
    const day = Number(d.slice(6, 8));
    const dt = new Date(Date.UTC(y, m - 1, day));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== day) {
      throw new Error(`Invalid calendar date "${d}"`);
    }
    out.query.date = d;
  }

  if (time !== undefined && time !== null && String(time).trim() !== '') {
    const t = String(time).trim();
    if (!/^\d{4}$/.test(t)) {
      throw new Error(`Invalid time "${t}": expected HHmm`);
    }
    const hh = Number(t.slice(0, 2));
    const mm = Number(t.slice(2, 4));
    if (hh > 23 || mm > 59) {
      throw new Error(`Invalid time "${t}": hours must be 00..23 and minutes 00..59`);
    }
    out.query.time = t;
  }

  if (maxWalkingMinutes !== undefined && maxWalkingMinutes !== null && maxWalkingMinutes !== '') {
    const n = Number(maxWalkingMinutes);
    if (!Number.isFinite(n)) {
      throw new Error(`Invalid maxWalkingMinutes "${maxWalkingMinutes}": expected a finite number`);
    }
    out.query.maxWalkingMinutes = Math.max(0, Math.min(120, Math.round(n)));
  }

  if (walkingSpeed !== undefined && walkingSpeed !== null && String(walkingSpeed).trim() !== '') {
    const speed = String(walkingSpeed).trim().toLowerCase();
    if (!ALLOWED_WALKING_SPEEDS.has(speed)) {
      throw new Error(
        `Invalid walkingSpeed "${speed}": expected one of ${[...ALLOWED_WALKING_SPEEDS].join('|')}`
      );
    }
    out.query.walkingSpeed = speed;
  }

  if (
    accessibilityPreference !== undefined &&
    accessibilityPreference !== null &&
    String(accessibilityPreference).trim() !== ''
  ) {
    const prefs = Array.isArray(accessibilityPreference)
      ? accessibilityPreference
      : String(accessibilityPreference).split(',');
    const cleanPrefs = prefs.map((p) => String(p).trim()).filter(Boolean);
    for (const p of cleanPrefs) {
      if (!ALLOWED_ACCESSIBILITY_PREFS.has(p)) {
        throw new Error(`Invalid accessibilityPreference "${p}"`);
      }
    }
    if (cleanPrefs.length) {
      out.query.accessibilityPreference = cleanPrefs.join(',');
    }
  }

  if (mode !== undefined && mode !== null && String(mode).trim() !== '') {
    const modes = Array.isArray(mode) ? mode : String(mode).split(',');
    const cleanModes = modes.map((m) => String(m).trim().toLowerCase()).filter(Boolean);
    for (const m of cleanModes) {
      if (!ALLOWED_MODES.has(m)) {
        throw new Error(`Invalid mode "${m}"`);
      }
    }
    if (cleanModes.length) {
      out.query.mode = cleanModes.join(',');
    }
  }

  return out;
}

export function buildProvenanceMeta({ source, endpoint, fetchedAt = new Date().toISOString(), extra = {} }) {
  return {
    source,
    endpoint: redactSecret(endpoint),
    fetchedAt,
    licence: TFL_LICENCE,
    ...extra,
  };
}

/**
 * Fetches a TfL API URL safely with strict host validation, redirect: 'error',
 * and secret redaction on any thrown error.
 */
export async function safeTflFetch(
  rawUrl,
  { fetchImpl = globalThis.fetch, appKey = '', headers = {}, timeoutMs = 30000 } = {}
) {
  const safeUrl = validateTflApiUrl(rawUrl);
  const controller = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(safeUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'ticket-tapper-tfl-sync/1.0 (build-time)',
        ...headers,
      },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(
        `TfL API returned HTTP ${res.status} for ${redactSecret(safeUrl, appKey)}`
      );
    }
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(redactSecret(msg, appKey));
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// --- Pure Node ZIP extraction (cross-platform, zero external deps) ---

/**
 * Validates a ZIP entry path against Zip-Slip traversal, absolute paths,
 * Windows drive letters, backslashes, and control characters.
 */
export function validateZipEntryName(entryName) {
  if (typeof entryName !== 'string' || !entryName.length) {
    throw new Error('Invalid ZIP entry name: empty or non-string');
  }
  if (CONTROL_CHARS_RE.test(entryName)) {
    throw new Error('Invalid ZIP entry name: contains control characters');
  }
  if (entryName.includes('\\')) {
    throw new Error(`Disallowed backslash in ZIP entry name "${entryName}"`);
  }
  if (entryName.startsWith('/') || /^[A-Za-z]:/.test(entryName)) {
    throw new Error(`Disallowed absolute path in ZIP entry name "${entryName}"`);
  }
  const parts = entryName.split('/');
  for (const part of parts) {
    if (part === '..') {
      throw new Error(`Disallowed path traversal in ZIP entry name "${entryName}"`);
    }
  }
  return entryName;
}

function findEocdOffset(buf) {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  throw new Error('Invalid ZIP archive: End of Central Directory record not found');
}

/**
 * Safely extracts a ZIP buffer into destDir using pure Node zlib.
 * Rejects Zip-Slip traversal, absolute paths, symlinks, encrypted entries,
 * excessive entry count, excessive uncompressed size, and zip-bomb ratios.
 */
export function extractZipSafe(zipBuffer, destDir, options = {}) {
  const buf = Buffer.isBuffer(zipBuffer) ? zipBuffer : Buffer.from(zipBuffer);
  const maxEntries = options.maxEntries ?? ZIP_LIMITS.maxEntries;
  const maxEntryBytes = options.maxEntryBytes ?? ZIP_LIMITS.maxEntryBytes;
  const maxTotalBytes = options.maxTotalBytes ?? ZIP_LIMITS.maxTotalBytes;
  const maxCompressionRatio = options.maxCompressionRatio ?? ZIP_LIMITS.maxCompressionRatio;

  const resolvedDest = path.resolve(destDir);
  const destPrefix = resolvedDest.endsWith(path.sep) ? resolvedDest : resolvedDest + path.sep;
  fs.mkdirSync(resolvedDest, { recursive: true });

  const eocdOffset = findEocdOffset(buf);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (totalEntries > maxEntries) {
    throw new Error(`ZIP entry count ${totalEntries} exceeds limit ${maxEntries}`);
  }
  if (cdOffset + cdSize > buf.length) {
    throw new Error('Invalid ZIP archive: Central Directory extends past end of buffer');
  }

  let cursor = cdOffset;
  let totalBytes = 0;
  const extractedFiles = [];

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error(`Invalid ZIP archive: bad Central Directory signature at entry ${i}`);
    }
    const flags = buf.readUInt16LE(cursor + 8);
    const method = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const externalAttrs = buf.readUInt32LE(cursor + 38);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buf.length) {
      throw new Error(`Invalid ZIP archive: truncated entry name at entry ${i}`);
    }
    const rawName = buf.toString('utf8', nameStart, nameEnd);
    cursor = nameEnd + extraLen + commentLen;

    if ((flags & 0x01) !== 0) {
      throw new Error(`Disallowed encrypted ZIP entry "${rawName}"`);
    }

    const unixMode = (externalAttrs >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`Disallowed symlink ZIP entry "${rawName}"`);
    }

    const safeName = validateZipEntryName(rawName);
    const targetPath = path.resolve(resolvedDest, safeName);
    if (targetPath !== resolvedDest && !targetPath.startsWith(destPrefix)) {
      throw new Error(`Disallowed path traversal target for ZIP entry "${rawName}"`);
    }

    if (safeName.endsWith('/')) {
      fs.mkdirSync(targetPath, { recursive: true });
      continue;
    }

    if (method !== 0 && method !== 8) {
      throw new Error(`Unsupported ZIP compression method ${method} for "${safeName}"`);
    }
    if (uncompressedSize > maxEntryBytes) {
      throw new Error(`ZIP entry "${safeName}" exceeds max uncompressed size ${maxEntryBytes}`);
    }
    if (totalBytes + uncompressedSize > maxTotalBytes) {
      throw new Error(`ZIP archive total uncompressed size exceeds limit ${maxTotalBytes}`);
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > maxCompressionRatio) {
      throw new Error(`ZIP entry "${safeName}" exceeds max compression ratio ${maxCompressionRatio}`);
    }

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid ZIP archive: bad Local File Header for "${safeName}"`);
    }
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.length) {
      throw new Error(`Invalid ZIP archive: truncated payload for "${safeName}"`);
    }

    const compressedData = buf.subarray(dataStart, dataEnd);
    let output;
    if (method === 0) {
      output = Buffer.from(compressedData);
    } else {
      output = zlib.inflateRawSync(compressedData, { maxOutputLength: maxEntryBytes });
    }

    if (output.length > maxEntryBytes) {
      throw new Error(`ZIP entry "${safeName}" inflated past max size ${maxEntryBytes}`);
    }
    if (totalBytes + output.length > maxTotalBytes) {
      throw new Error(`ZIP archive inflated past total size limit ${maxTotalBytes}`);
    }
    if (uncompressedSize > 0 && output.length !== uncompressedSize) {
      throw new Error(`ZIP entry "${safeName}" size mismatch (expected ${uncompressedSize}, got ${output.length})`);
    }

    totalBytes += output.length;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, output);
    extractedFiles.push(safeName);
  }

  return { extractedFiles, entryCount: totalEntries, totalBytes };
}

// --- Sync operations ---

export async function syncTflStationDataZip({
  outDir = DEFAULT_OUT_DIR,
  fetchImpl = globalThis.fetch,
  appKey,
  dryRun = false,
} = {}) {
  const effectiveKey = getEffectiveAppKey(appKey);
  const url = buildTflUrl(TFL_STATION_DATA_ZIP_URL, {}, effectiveKey);
  if (dryRun) {
    return {
      action: 'sync-station-data-zip',
      dryRun: true,
      endpoint: TFL_STATION_DATA_ZIP_URL,
      outDir: path.resolve(outDir),
      hasAppKey: Boolean(effectiveKey),
    };
  }
  const res = await safeTflFetch(url, { fetchImpl, appKey: effectiveKey });
  const zipBytes = Buffer.from(await res.arrayBuffer());
  const extracted = extractZipSafe(zipBytes, outDir);
  const meta = buildProvenanceMeta({
    source: 'tfl-stationdata-detailed-zip',
    endpoint: TFL_STATION_DATA_ZIP_URL,
    extra: {
      entryCount: extracted.entryCount,
      extractedFileCount: extracted.extractedFiles.length,
      totalBytes: extracted.totalBytes,
    },
  });
  const metaPath = path.join(path.resolve(outDir), 'tfl-station-data.meta.json');
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  return { ...extracted, metaPath, meta };
}

export async function syncThameslinkStopPoints({
  outDir = DEFAULT_OUT_DIR,
  fetchImpl = globalThis.fetch,
  appKey,
  dryRun = false,
} = {}) {
  const effectiveKey = getEffectiveAppKey(appKey);
  const url = buildTflUrl(TFL_THAMESLINK_STOPPOINTS_URL, {}, effectiveKey);
  const outPath = path.join(path.resolve(outDir), 'thameslink-stoppoints.json');
  if (dryRun) {
    return {
      action: 'sync-thameslink-stoppoints',
      dryRun: true,
      endpoint: TFL_THAMESLINK_STOPPOINTS_URL,
      outPath,
      hasAppKey: Boolean(effectiveKey),
    };
  }
  const res = await safeTflFetch(url, {
    fetchImpl,
    appKey: effectiveKey,
    headers: { Accept: 'application/json' },
  });
  const payload = await res.json();
  const stopPoints = Array.isArray(payload) ? payload : payload?.stopPoints || [];
  const doc = {
    ...buildProvenanceMeta({
      source: 'tfl-line-thameslink-stoppoints',
      endpoint: TFL_THAMESLINK_STOPPOINTS_URL,
      extra: { stopCount: stopPoints.length },
    }),
    stopPoints,
  };
  fs.mkdirSync(path.resolve(outDir), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  return { outPath, stopCount: stopPoints.length, meta: doc };
}

/**
 * Build-time helper to cross-check walk/transfer times against TfL Journey Planner.
 * Strictly for CLI / offline verification — never called from browser/runtime.
 */
export async function fetchTflJourneySample({
  from,
  to,
  date,
  time,
  maxWalkingMinutes,
  walkingSpeed,
  accessibilityPreference,
  mode,
  fetchImpl = globalThis.fetch,
  appKey,
  dryRun = false,
} = {}) {
  const validated = validateJourneyParams({
    from,
    to,
    date,
    time,
    maxWalkingMinutes,
    walkingSpeed,
    accessibilityPreference,
    mode,
  });
  const effectiveKey = getEffectiveAppKey(appKey);
  const baseEndpoint = `${TFL_JOURNEY_RESULTS_BASE}/${encodeURIComponent(validated.from)}/to/${encodeURIComponent(validated.to)}`;
  const publicUrl = buildTflUrl(baseEndpoint, validated.query, '');
  if (dryRun) {
    return {
      action: 'verify-walk',
      dryRun: true,
      endpoint: publicUrl,
      from: validated.from,
      to: validated.to,
      query: validated.query,
      hasAppKey: Boolean(effectiveKey),
    };
  }
  const url = buildTflUrl(baseEndpoint, validated.query, effectiveKey);
  const res = await safeTflFetch(url, {
    fetchImpl,
    appKey: effectiveKey,
    headers: { Accept: 'application/json' },
  });
  const data = await res.json();
  const journeys = (Array.isArray(data?.journeys) ? data.journeys : []).map((j) => ({
    duration: j.duration ?? null,
    startDateTime: j.startDateTime ?? null,
    arrivalDateTime: j.arrivalDateTime ?? null,
    legs: (Array.isArray(j.legs) ? j.legs : []).map((leg) => ({
      duration: leg.duration ?? null,
      mode: leg.mode?.id || leg.mode?.name || '',
      from: leg.departurePoint?.commonName || '',
      to: leg.arrivalPoint?.commonName || '',
      instruction: leg.instruction?.summary || '',
    })),
  }));
  return {
    ...buildProvenanceMeta({
      source: 'tfl-journey-results-sample',
      endpoint: publicUrl,
      extra: { from: validated.from, to: validated.to },
    }),
    journeys,
  };
}

export function parseCliArgs(argv) {
  const opts = {
    dryRun: false,
    outDir: DEFAULT_OUT_DIR,
    skipZip: false,
    thameslinkOnly: false,
    build: false,
    help: false,
    verifyWalk: null,
    date: undefined,
    time: undefined,
    maxWalkingMinutes: undefined,
    walkingSpeed: undefined,
    mode: undefined,
    accessibilityPreference: undefined,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--skip-zip') opts.skipZip = true;
    else if (arg === '--thameslink-only') opts.thameslinkOnly = true;
    else if (arg === '--build') opts.build = true;
    else if (arg === '--out' || arg === '-o') opts.outDir = path.resolve(argv[++i]);
    else if (arg.startsWith('--out=')) opts.outDir = path.resolve(arg.slice('--out='.length));
    else if (arg === '--verify-walk') {
      const from = argv[++i];
      const to = argv[++i];
      if (!from || !to) throw new Error('--verify-walk requires <from> <to>');
      opts.verifyWalk = { from, to };
    } else if (arg === '--date') opts.date = argv[++i];
    else if (arg.startsWith('--date=')) opts.date = arg.slice('--date='.length);
    else if (arg === '--time') opts.time = argv[++i];
    else if (arg.startsWith('--time=')) opts.time = arg.slice('--time='.length);
    else if (arg === '--max-walk-min') opts.maxWalkingMinutes = argv[++i];
    else if (arg.startsWith('--max-walk-min=')) opts.maxWalkingMinutes = arg.slice('--max-walk-min='.length);
    else if (arg === '--walking-speed') opts.walkingSpeed = argv[++i];
    else if (arg.startsWith('--walking-speed=')) opts.walkingSpeed = arg.slice('--walking-speed='.length);
    else if (arg === '--mode') opts.mode = argv[++i];
    else if (arg.startsWith('--mode=')) opts.mode = arg.slice('--mode='.length);
    else if (arg === '--accessibility') opts.accessibilityPreference = argv[++i];
    else if (arg.startsWith('--accessibility=')) opts.accessibilityPreference = arg.slice('--accessibility='.length);
    else throw new Error(`Unknown option: ${arg}`);
  }
  return opts;
}

function printHelp() {
  console.log(`Usage: node scripts/sync-tfl-api.mjs [options]

Build-time sync for official TfL Open Data (OGL v2.0 — Powered by TfL Open Data).
Optional env: TFL_APP_KEY (redacted from all logs, errors, and output files).

Options:
  --dry-run                Show planned requests without network/disk writes
  --out <dir>              Output directory (default: data/tfl-station-data)
  --skip-zip               Skip downloading tfl-stationdata-detailed.zip
  --thameslink-only        Only refresh thameslink-stoppoints.json
  --verify-walk <from> <to> Query TfL Journey Planner (build-time verification only)
  --date <yyyyMMdd>        Optional date for --verify-walk
  --time <HHmm>            Optional time for --verify-walk
  --max-walk-min <0..120>  Optional max walking minutes for --verify-walk
  --walking-speed <speed>  slow | average | fast (for --verify-walk)
  --mode <modes>           Comma-separated mode allowlist (for --verify-walk)
  --build                  Run scripts/build-tfl-zones.mjs after sync
  -h, --help               Show this help text
`);
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const actions = [];

  if (opts.verifyWalk) {
    const sample = await fetchTflJourneySample({
      from: opts.verifyWalk.from,
      to: opts.verifyWalk.to,
      date: opts.date,
      time: opts.time,
      maxWalkingMinutes: opts.maxWalkingMinutes,
      walkingSpeed: opts.walkingSpeed,
      mode: opts.mode,
      accessibilityPreference: opts.accessibilityPreference,
      dryRun: opts.dryRun,
    });
    console.log(JSON.stringify(sample, null, 2));
    return;
  }

  const runZip = !opts.skipZip && !opts.thameslinkOnly;
  if (runZip) {
    const zipResult = await syncTflStationDataZip({ outDir: opts.outDir, dryRun: opts.dryRun });
    actions.push(zipResult);
    if (opts.dryRun) {
      console.log(`[dry-run] GET ${zipResult.endpoint} -> ${zipResult.outDir} (app_key=${zipResult.hasAppKey ? 'set' : 'none'})`);
    } else {
      console.log(`Extracted ${zipResult.extractedFiles.length} files (${zipResult.totalBytes} bytes) into ${opts.outDir}`);
    }
  }

  const tlResult = await syncThameslinkStopPoints({ outDir: opts.outDir, dryRun: opts.dryRun });
  actions.push(tlResult);
  if (opts.dryRun) {
    console.log(`[dry-run] GET ${tlResult.endpoint} -> ${tlResult.outPath} (app_key=${tlResult.hasAppKey ? 'set' : 'none'})`);
  } else {
    console.log(`Wrote ${tlResult.stopCount} Thameslink stop points to ${tlResult.outPath}`);
  }

  if (opts.build) {
    const buildScript = path.join(ROOT_DIR, 'scripts', 'build-tfl-zones.mjs');
    const buildArgs = [buildScript, '--input', opts.outDir];
    const tlPath = path.join(opts.outDir, 'thameslink-stoppoints.json');
    if (opts.dryRun || fs.existsSync(tlPath)) {
      buildArgs.push('--thameslink-json', tlPath);
    }
    if (opts.dryRun) {
      console.log(`[dry-run] node ${buildArgs.join(' ')}`);
    } else {
      const proc = spawnSync(process.execPath, buildArgs, { stdio: 'inherit' });
      if (proc.status !== 0) {
        process.exit(proc.status || 1);
      }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().catch((err) => {
    const secret = process.env.TFL_APP_KEY || '';
    console.error(redactSecret(err?.message || err, secret));
    process.exit(1);
  });
}
