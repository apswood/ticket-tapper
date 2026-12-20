/**
 * Darwin LDBWS Departure Board handler & RDM Open Licence compliance module.
 *
 * Strictly implements ADR-0007 and the Rail Data Marketplace Data Sharing Agreement
 * (Open Licence — Live Departure Board P-d81d6eaf-8060-4467-a339-1c833e50cbbe):
 * - Attribution: National Rail (Schedule 1 s.8) & Rail Delivery Group (Clause 3.3.1)
 * - Non-endorsement & "as is" accuracy/liability disclaimer (Clauses 3.3.1, 3.3.2, 7.2)
 * - No raw "as is" third-party resale: same-origin guard + normalised value-added output (Schedule 1 s.10)
 * - Integrity & freshness: server-side secret x-apikey, 30s edge TTL, generatedAt timestamp (Clauses 3.1, 3.5)
 */

export const RDM_LDBWS_DEFAULT_BASE =
  'https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120/GetDepBoardWithDetails';

const ALLOWED_RDM_HOST = 'api1.raildata.org.uk';
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

/**
 * Self-contained allowlist of known UK/app 3-letter CRS station codes
 * (derived from public/js/data.js, public/js/rdm-stations.js, and
 * public/js/tfl-zones.js — zero runtime FS/data-module bloat in workerd).
 */
export const ALLOWED_CRS_CODES = Object.freeze(
  new Set([
    'AAP', 'ABW', 'ACC', 'ACT', 'AFK', 'AML', 'APS', 'BAL', 'BCE', 'BDM',
    'BDS', 'BFR', 'BHM', 'BKM', 'BKO', 'BLY', 'BNM', 'BNS', 'BOP', 'BPK',
    'BRE', 'BRS', 'BRX', 'BSH', 'BSK', 'BSP', 'BSY', 'BTN', 'BUG', 'CED',
    'CHM', 'CHX', 'CIR', 'CLJ', 'CLP', 'CMD', 'CNN', 'COL', 'COV', 'CPK',
    'CST', 'CTH', 'CTK', 'CTN', 'CUF', 'CWH', 'CWX', 'DEP', 'DID', 'DLJ',
    'DLK', 'DMK', 'DYP', 'EAD', 'EAL', 'EBD', 'ECR', 'EGH', 'ELS', 'ENC',
    'EPH', 'EUS', 'EXR', 'FEL', 'FLE', 'FLT', 'FNB', 'FNY', 'FOG', 'FPK',
    'FST', 'GDH', 'GDP', 'GLD', 'GMY', 'GNW', 'GPK', 'GPO', 'GTW', 'GUN',
    'HAN', 'HAT', 'HAY', 'HAZ', 'HDH', 'HDL', 'HDN', 'HDW', 'HGG', 'HGY',
    'HHE', 'HHY', 'HIT', 'HKC', 'HKW', 'HLN', 'HML', 'HMN', 'HNH', 'HOK',
    'HOX', 'HPD', 'HRN', 'HRO', 'HRW', 'HTE', 'HXX', 'IFD', 'IMW', 'INT',
    'IVR', 'KBN', 'KBW', 'KGL', 'KGX', 'KNL', 'KNR', 'KNT', 'KPA', 'KTN',
    'KTW', 'KWG', 'LBG', 'LBK', 'LBZ', 'LEA', 'LEW', 'LHS', 'LNY', 'LOF',
    'LST', 'LTN', 'LUT', 'MAI', 'MIL', 'MKC', 'MNP', 'MOG', 'MTL', 'MYB',
    'MYL', 'MZH', 'NBA', 'NEM', 'NMP', 'NRB', 'NSG', 'NSH', 'NWB', 'OKL',
    'OLD', 'ORP', 'OXF', 'PAD', 'PAL', 'PBO', 'PBR', 'PLU', 'PMR', 'PUT',
    'QPW', 'QRB', 'QRP', 'RAY', 'RDG', 'RDH', 'RDT', 'RMD', 'RMF', 'ROE',
    'RUG', 'SAC', 'SAT', 'SBP', 'SDC', 'SDE', 'SEV', 'SFA', 'SLO', 'SMG',
    'SNF', 'SNS', 'SOH', 'SOK', 'SPB', 'SQE', 'SRA', 'SRC', 'SRS', 'STE',
    'STL', 'STP', 'SUR', 'SVG', 'SVK', 'SVS', 'TAP', 'TBD', 'TBW', 'TCR',
    'TOM', 'TON', 'TOO', 'TRI', 'TTH', 'TUH', 'TWI', 'TWY', 'VIC', 'VIR',
    'VXH', 'WAE', 'WAL', 'WAT', 'WBP', 'WCB', 'WDT', 'WEA', 'WEH', 'WFH',
    'WFJ', 'WGC', 'WHD', 'WHP', 'WIH', 'WIJ', 'WIM', 'WKM', 'WLW', 'WMB',
    'WMG', 'WNT', 'WOK', 'WPE', 'WSW', 'WTM', 'WTN', 'WWA', 'WWC', 'WWD',
    'WWR', 'WYB', 'ZCW', 'ZFD', 'ZLW',
  ])
);

export function isAllowedCrs(code) {
  return typeof code === 'string' && CRS_RE.test(code) && ALLOWED_CRS_CODES.has(code);
}

/**
 * Validates RDM_LDBWS_BASE_URL before attaching the secret x-apikey header.
 * Strictly requires https://api1.raildata.org.uk on default port 443 with no
 * embedded credentials, control characters, or backslashes.
 */
export function validateRdmBaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Invalid RDM_LDBWS_BASE_URL');
  }
  if (CONTROL_CHARS_RE.test(rawUrl) || rawUrl.includes('\\')) {
    throw new Error('Invalid RDM_LDBWS_BASE_URL');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid RDM_LDBWS_BASE_URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Disallowed RDM_LDBWS_BASE_URL protocol');
  }
  if (parsed.hostname.toLowerCase() !== ALLOWED_RDM_HOST) {
    throw new Error('Disallowed RDM_LDBWS_BASE_URL host');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Disallowed credentials in RDM_LDBWS_BASE_URL');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Disallowed RDM_LDBWS_BASE_URL port');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export const RDM_LICENCE_ENVELOPE = Object.freeze({
  publisher: 'Rail Delivery Group',
  attribution: 'Powered by National Rail via Rail Data Marketplace',
  productId: 'P-d81d6eaf-8060-4467-a339-1c833e50cbbe',
  licence: 'Rail Data Marketplace Open Data Sharing Agreement',
  nonEndorsement:
    'Neither Rail Delivery Group nor National Rail endorses Ticket Tapper or its use of the data.',
  disclaimer:
    'Licensed data is provided on an "as is" basis without warranty of accuracy or fitness for purpose.',
});

const CRS_RE = /^[A-Z]{3}$/;
const MAX_ORIGINS = 6;
const CACHE_TTL_SECONDS = 30;

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function parseMinutes(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function diffMinutes(startHHMM, endHHMM) {
  const s = parseMinutes(startHHMM);
  const e = parseMinutes(endHHMM);
  if (s === null || e === null) return null;
  let d = e - s;
  if (d < -720) d += 1440; // past midnight rollover
  return d >= 0 ? d : null;
}

/**
 * Stable identity for one physical train across different stations' boards.
 * Prefers the RSID; otherwise operator + final destination + its booked arrival
 * there (identical on every board that shows the train).
 */
export function trainKeyFor(svc, callingPoints) {
  if (svc?.rsid) return `rsid:${svc.rsid}`;
  const last = callingPoints[callingPoints.length - 1];
  const destCrs = svc?.destination?.[0]?.crs || last?.crs || '';
  if (!last?.st) return null;
  return `sched:${svc?.operatorCode || ''}:${destCrs}:${last.st}`;
}

export function normalizeDarwinBoard(rawBoard, originCrs, filterToCrs) {
  const trainServices = Array.isArray(rawBoard?.trainServices) ? rawBoard.trainServices : [];
  const services = trainServices.map((svc) => {
    const std = svc.std || null;
    const etd = svc.etd || 'On time';
    const isCancelled = Boolean(svc.isCancelled) || /^cancelled$/i.test(etd);
    const effectiveDep = /^\d{2}:\d{2}$/.test(etd) ? etd : std;

    // GetDepBoardWithDetails returns both lists: previousCallingPoints ("called at",
    // with actual times in `at` once passed) and subsequentCallingPoints ("calling at").
    const readCallingPoints = (lists) => {
      const out = [];
      for (const list of Array.isArray(lists) ? lists : []) {
        const pts = Array.isArray(list?.callingPoint) ? list.callingPoint : [];
        for (const pt of pts) {
          out.push({
            crs: String(pt.crs || '').toUpperCase(),
            name: pt.locationName || pt.crs || '',
            st: pt.st || null,
            et: pt.et || (pt.at ? null : 'On time'),
            at: pt.at || null,
            isCancelled: Boolean(pt.isCancelled) || /^cancelled$/i.test(pt.et || ''),
          });
        }
      }
      return out;
    };
    const callingPoints = readCallingPoints(svc.subsequentCallingPoints);
    const previousCallingPoints = readCallingPoints(svc.previousCallingPoints);

    const destCall = filterToCrs
      ? callingPoints.find((p) => p.crs === filterToCrs)
      : callingPoints[callingPoints.length - 1] || null;
    const destArrTime = destCall
      ? (/^\d{2}:\d{2}$/.test(destCall.et) ? destCall.et : destCall.st)
      : null;

    return {
      serviceId: svc.serviceID || svc.serviceId || `${originCrs}-${std || 'unk'}`,
      originCrs,
      destinationCrs: filterToCrs || svc.destination?.[0]?.crs || null,
      destinationName: svc.destination?.[0]?.locationName || filterToCrs || '',
      std,
      etd,
      effectiveDep,
      isCancelled,
      cancelReason: svc.cancelReason || null,
      delayReason: svc.delayReason || null,
      platform: svc.platform || null,
      operator: svc.operator || 'National Rail',
      operatorCode: svc.operatorCode || null,
      callingPoints,
      previousCallingPoints,
      atd: svc.atd || null,
      // Retail Service ID: the same physical train carries the same RSID on every
      // station's board (LDBWS serviceID is per-location), so use it to match trains.
      rsid: svc.rsid || null,
      trainKey: trainKeyFor(svc, callingPoints),
      originOfService: svc.origin?.[0]?.locationName || null,
      finalDestinationCrs: svc.destination?.[0]?.crs || null,
      finalDestinationName: svc.destination?.[0]?.locationName || null,
      estimatedArrival: destArrTime,
      journeyMinutes: effectiveDep && destArrTime ? diffMinutes(effectiveDep, destArrTime) : null,
    };
  });

  return {
    originCrs,
    locationName: rawBoard?.locationName || originCrs,
    filterToCrs: filterToCrs || null,
    generatedAt: rawBoard?.generatedAt || new Date().toISOString(),
    nrccMessages: Array.isArray(rawBoard?.nrccMessages)
      ? rawBoard.nrccMessages.map((m) => (typeof m === 'string' ? m : m?.Value || '')).filter(Boolean)
      : [],
    services,
  };
}

const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Checks whether a request is permitted to access /api/departures under
 * RDM Open Licence Schedule 1 s.10 (no third-party raw feed resale).
 *
 * - Exact same-origin requests are always allowed.
 * - Optional comma-separated env.ALLOWED_ORIGINS provides exact extra origins.
 * - Localhost/127.0.0.1 origins are only allowed when the request itself targets
 *   localhost (local wrangler dev) or env.DEV_ALLOW_LOCALHOST === '1'.
 * - When Origin is absent, rejects cross-site Sec-Fetch-Site headers and honours
 *   optional env.REQUIRE_ORIGIN === '1'.
 */
export function isAllowedOrigin(request, env = {}) {
  const originHeader = request.headers.get('Origin');
  let reqUrl;
  try {
    reqUrl = new URL(request.url);
  } catch {
    return false;
  }

  if (!originHeader) {
    if (env?.REQUIRE_ORIGIN === '1') return false;
    const secFetchSite = (request.headers.get('Sec-Fetch-Site') || '').trim().toLowerCase();
    if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
      return false;
    }
    return true;
  }

  try {
    const origUrl = new URL(originHeader);
    if (origUrl.origin === reqUrl.origin) return true;

    const extraOrigins = String(env?.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (extraOrigins.includes(origUrl.origin)) return true;

    const devLocalAllowed =
      env?.DEV_ALLOW_LOCALHOST === '1' || LOCAL_DEV_HOSTS.has(reqUrl.hostname.toLowerCase());
    if (devLocalAllowed && LOCAL_DEV_HOSTS.has(origUrl.hostname.toLowerCase())) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Handles GET /api/departures.
 * Optional Cloudflare Workers Rate Limiting binding: env.DEPARTURES_RATE_LIMITER
 * with `.limit({ key }) => Promise<{ success: boolean }>`.
 */
export async function handleDepartures(request, env, ctx, { fetchImpl = fetch, cacheImpl } = {}) {
  if (request.method !== 'GET') {
    return jsonResponse({ ok: false, error: 'Method not allowed', licence: RDM_LICENCE_ENVELOPE }, 405);
  }

  if (!isAllowedOrigin(request, env)) {
    return jsonResponse(
      {
        ok: false,
        error: 'Cross-origin raw feed access is prohibited under RDM Open Licence Schedule 1 s.10.',
        licence: RDM_LICENCE_ENVELOPE,
      },
      403
    );
  }

  if (typeof env?.DEPARTURES_RATE_LIMITER?.limit === 'function') {
    const rateKey = request.headers.get('cf-connecting-ip') || 'global';
    const outcome = await env.DEPARTURES_RATE_LIMITER.limit({ key: rateKey });
    if (!outcome?.success) {
      return jsonResponse(
        {
          ok: false,
          error: 'Rate limit exceeded. Please retry shortly.',
          licence: RDM_LICENCE_ENVELOPE,
        },
        429,
        { 'Retry-After': String(CACHE_TTL_SECONDS), 'Cache-Control': 'no-store' }
      );
    }
  }

  const url = new URL(request.url);
  const rawOrigins = url.searchParams.get('origins') || url.searchParams.get('from') || '';
  const origins = rawOrigins
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  if (origins.length === 0 || origins.length > MAX_ORIGINS || origins.some((c) => !isAllowedCrs(c))) {
    return jsonResponse(
      {
        ok: false,
        error: `Provide 1 to ${MAX_ORIGINS} supported 3-letter UK station CRS codes via ?from=KGX or ?origins=STP,KGX,MOG`,
        licence: RDM_LICENCE_ENVELOPE,
      },
      400
    );
  }

  const toRaw = (url.searchParams.get('to') || '').trim().toUpperCase();
  if (toRaw && !isAllowedCrs(toRaw)) {
    return jsonResponse(
      { ok: false, error: 'Unsupported or invalid destination CRS code in ?to=', licence: RDM_LICENCE_ENVELOPE },
      400
    );
  }

  const rows = Math.min(Math.max(parseInt(url.searchParams.get('rows') || '10', 10) || 10, 1), 20);
  const apiKey = env?.RDM_LDBWS_API_KEY;
  if (!apiKey || apiKey.startsWith('your-')) {
    return jsonResponse(
      {
        ok: false,
        mode: 'unconfigured',
        error: 'Live departures require RDM_LDBWS_API_KEY configured in Cloudflare Worker secrets or .dev.vars.',
        generatedAt: new Date().toISOString(),
        licence: RDM_LICENCE_ENVELOPE,
      },
      503,
      { 'Cache-Control': 'no-store' }
    );
  }

  let base;
  try {
    base = env?.RDM_LDBWS_BASE_URL
      ? validateRdmBaseUrl(env.RDM_LDBWS_BASE_URL)
      : RDM_LDBWS_DEFAULT_BASE;
  } catch {
    return jsonResponse(
      {
        ok: false,
        mode: 'unconfigured',
        error: 'Invalid live departures endpoint configuration.',
        generatedAt: new Date().toISOString(),
        licence: RDM_LICENCE_ENVELOPE,
      },
      503,
      { 'Cache-Control': 'no-store' }
    );
  }

  const cache = cacheImpl ?? (typeof caches !== 'undefined' ? caches.default : null);
  const canonicalUrl = new URL(url.origin + '/api/departures');
  canonicalUrl.searchParams.set('origins', [...new Set(origins)].sort().join(','));
  if (toRaw) canonicalUrl.searchParams.set('to', toRaw);
  canonicalUrl.searchParams.set('rows', String(rows));
  const cacheKey = new Request(canonicalUrl.toString(), { method: 'GET' });

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const hitHeaders = new Headers(cached.headers);
      hitHeaders.set('X-Cache', 'HIT');
      return new Response(cached.body, { status: cached.status, headers: hitHeaders });
    }
  }

  const uniqueOrigins = [...new Set(origins)];

  try {
    const boards = await Promise.all(
      uniqueOrigins.map(async (crs) => {
        const upstream = new URL(`${base}/${crs}`);
        upstream.searchParams.set('numRows', String(rows));
        if (toRaw) {
          upstream.searchParams.set('filterCrs', toRaw);
          upstream.searchParams.set('filterType', 'to');
        }
        const res = await fetchImpl(upstream.toString(), {
          redirect: 'error',
          headers: {
            'x-apikey': apiKey,
            Accept: 'application/json',
          },
        });
        if (!res.ok) {
          throw new Error('Upstream RDM LDBWS request failed');
        }
        const data = await res.json();
        return normalizeDarwinBoard(data, crs, toRaw || null);
      })
    );

    const payload = {
      ok: true,
      mode: 'live',
      generatedAt: new Date().toISOString(),
      ttlSeconds: CACHE_TTL_SECONDS,
      query: { origins: uniqueOrigins, to: toRaw || null, rows },
      boards,
      licence: RDM_LICENCE_ENVELOPE,
    };

    const response = jsonResponse(payload, 200, {
      'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}, stale-while-revalidate=${CACHE_TTL_SECONDS}`,
      'X-Cache': 'MISS',
    });

    if (cache && ctx?.waitUntil) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    } else if (cache) {
      await cache.put(cacheKey, response.clone());
    }

    return response;
  } catch {
    return jsonResponse(
      {
        ok: false,
        mode: 'upstream-error',
        error: 'Failed to fetch live departures from Rail Data Marketplace.',
        generatedAt: new Date().toISOString(),
        licence: RDM_LICENCE_ENVELOPE,
      },
      502,
      { 'Cache-Control': 'no-store' }
    );
  }
}
