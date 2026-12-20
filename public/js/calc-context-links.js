import { $, escapeHtml } from './ui-utils.js';
import { MULTI_TERMINUS_GROUPS } from './journey-planner.js';
import { RDM_STATIONS } from './rdm-stations.js';
import { resolveStation } from './tfl-lookup.js';

// Shared lazy state keeps london-graph.js and osi-data.js out of the static boot graph
const CTX_STATE_KEY = Symbol.for('ticket-tapper.calcContextState');
const ctxState = (globalThis[CTX_STATE_KEY] ||= {
  londonNodes: null,
  findOsiBetween: null,
  findSameNlcOsis: null,
  loaded: false,
  loadPromise: null,
});

export async function ensureContextDataLoaded() {
  if (ctxState.loaded) {
    return {
      londonNodes: ctxState.londonNodes,
      findOsiBetween: ctxState.findOsiBetween,
      findSameNlcOsis: ctxState.findSameNlcOsis,
    };
  }
  if (!ctxState.loadPromise) {
    ctxState.loadPromise = Promise.all([
      import('./london-graph.js'),
      import('./osi-data.js'),
    ])
      .then(([graphMod, osiMod]) => {
        ctxState.londonNodes = graphMod.LONDON_NODES || null;
        ctxState.findOsiBetween = osiMod.findOsiBetween || null;
        ctxState.findSameNlcOsis = osiMod.findSameNlcOsis || null;
        ctxState.loaded = true;
        return {
          londonNodes: ctxState.londonNodes,
          findOsiBetween: ctxState.findOsiBetween,
          findSameNlcOsis: ctxState.findSameNlcOsis,
        };
      })
      .catch((err) => {
        ctxState.loadPromise = null;
        throw err;
      });
  }
  return ctxState.loadPromise;
}

export function isContextDataLoaded() {
  return ctxState.loaded;
}

// Warm lazily in the background without adding static boot/modulepreload requests
void ensureContextDataLoaded().catch(() => {});

let renderToken = 0;

function normStationKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/^nr:/, '')
    .replace(/\b(london|international|intl|rail station|underground station)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveLondonNodeId(station, tflName) {
  const nodes = ctxState.londonNodes;
  if (!nodes) return null;
  const candidates = [tflName, station?.crs, station?.name].filter(Boolean);
  for (const c of candidates) {
    const upper = String(c).trim().toUpperCase();
    if (Object.hasOwn(nodes, upper)) return upper;
    const key = normStationKey(c);
    if (!key) continue;
    if (key.includes('kings cross') || key.includes('king s cross')) return 'KGX';
    if (key.includes('st pancras')) return Object.hasOwn(nodes, 'STP') ? 'STP' : 'KGX';
    if (key.includes('highbury') && key.includes('islington')) return 'HHY';
    if (key.includes('shepherd') && key.includes('bush')) return 'SPB';
    if (key.includes('earls court') || key.includes('earl s court')) return 'ECT';
    if (key === 'east putney') return 'EPU';
    for (const node of Object.values(nodes)) {
      if (normStationKey(node.name) === key) return node.id;
    }
  }
  return null;
}

const CORRIDOR_DEFAULT_ORIGINS = {
  WCML: 'EUS',
  ECML: 'KGX,STP,MOG',
  MML: 'STP,ZFD,BFR',
  BML: 'VIC,LBG,BFR',
  SWML: 'WAT,CLJ',
  PDL: 'WAT,CLJ',
  WRL: 'WAT,CLJ',
  WNR: 'WAT,CLJ',
  SHP: 'WAT,CLJ',
  HMC: 'WAT,CLJ',
  CSS: 'WAT,CLJ',
  HOU: 'WAT,CLJ',
  DKG: 'WAT,CLJ',
  COB: 'WAT,CLJ',
  CHY: 'WAT,CLJ',
  AON: 'WAT,CLJ',
  GWML: 'PAD',
  GEML: 'LST',
  SEML: 'CHX,LBG',
  HS1: 'STP',
};

/** The station code for a calculator station id (name, `NR:` id or code), or null when it has none. */
export function stationCrs(value, tflName = null) {
  return resolveNrCrs(resolveStation(value), tflName);
}

function resolveNrCrs(station, tflName) {
  const crs = String(station?.crs || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(crs) && !/^Z[1-6]$/.test(crs)) return crs;
  if (crs && (MULTI_TERMINUS_GROUPS[crs] || RDM_STATIONS[crs])) return crs;
  const key = normStationKey(tflName || station?.name);
  if (!key) return null;
  for (const rdm of Object.values(RDM_STATIONS)) {
    if (normStationKey(rdm.name) === key) return rdm.crs;
  }
  return null;
}

function mapPathfinderRailcard(rc) {
  const s = String(rc || '').replace(/\s*Railcard$/i, '').trim();
  return ['16-25', '26-30', 'Senior', 'Disabled Persons'].includes(s) ? s : 'None';
}

export function buildContextualLinksData(res) {
  if (!res || res.sameStation || res.walkingEgg) return { links: [], osiHints: [] };
  if (!ctxState.loaded) void ensureContextDataLoaded().catch(() => {});

  const links = [];
  const fromCrs = resolveNrCrs(res.fromStn, res.input?.fromTflName);
  // The engine can swap the To station for a Zone 1 stand-in on cross-London trips, so read the
  // station the user actually picked first and only then fall back to the resolved one.
  const pickedTo = res.input?.to ? resolveStation(res.input.to) : null;
  const toCrs = resolveNrCrs(pickedTo, res.input?.toTflName) || resolveNrCrs(res.toStn, res.input?.toTflName);
  const outerCrs = resolveNrCrs(res.outerStation, null);
  const plannerDest = toCrs || outerCrs || fromCrs;

  if (plannerDest) {
    const matchedStn = [pickedTo, res.toStn, res.outerStation, res.fromStn].find(
      (s) => String(s?.crs || '').trim().toUpperCase() === plannerDest
    );
    const destLabel =
      MULTI_TERMINUS_GROUPS[plannerDest]?.label ||
      RDM_STATIONS[plannerDest]?.name ||
      matchedStn?.name ||
      plannerDest;
    const params = { to: plannerDest };
    if (!MULTI_TERMINUS_GROUPS[plannerDest]) {
      const corridorKey =
        (matchedStn?.route && CORRIDOR_DEFAULT_ORIGINS[matchedStn.route] ? matchedStn.route : null) ||
        res.corridor?.route ||
        res.route;
      const defaultOrigins = CORRIDOR_DEFAULT_ORIGINS[corridorKey];
      if (defaultOrigins) params.origins = defaultOrigins;
    }
    const qs = new URLSearchParams(params).toString();
    links.push({
      kind: 'planner',
      href: `/planner?${qs}`,
      label: `Next trains to ${destLabel} (${plannerDest})`,
    });
  }

  const nFrom = resolveLondonNodeId(res.fromStn, res.input?.fromTflName);
  const nTo = resolveLondonNodeId(res.toStn, res.input?.toTflName);
  const hasDistinctNodes = Boolean(nFrom && nTo && nFrom !== nTo);
  const isZoneOrCross =
    res.lowOrder === 0 ||
    res.route === 'TL' ||
    res.route === 'XR' ||
    res.isCrossLondon ||
    res.isPureTube ||
    res.londonAddon > 0 ||
    (res.input?.londonZones && !/^None\b/i.test(res.input.londonZones));

  if (hasDistinctNodes || isZoneOrCross) {
    const win =
      /peak/i.test(res.input?.travelWindow) && !/off-peak/i.test(res.input?.travelWindow) ? 'peak' : 'offpeak';
    const rc = mapPathfinderRailcard(res.input?.railcard);
    if (hasDistinctNodes) {
      const qs = new URLSearchParams({ from: nFrom, to: nTo, window: win, rc }).toString();
      const nodes = ctxState.londonNodes;
      const fromName = (nodes && Object.hasOwn(nodes, nFrom) && nodes[nFrom]?.name) || nFrom;
      const toName = (nodes && Object.hasOwn(nodes, nTo) && nodes[nTo]?.name) || nTo;
      links.push({
        kind: 'cross-london',
        href: `/cross-london?${qs}`,
        label: `Cross-London routes (${fromName} to ${toName})`,
      });
    } else {
      const qs = new URLSearchParams({ window: win, rc }).toString();
      links.push({
        kind: 'cross-london',
        href: `/cross-london?${qs}`,
        label: 'Explore cross-London routes',
      });
    }
  }

  const osiHints = [];
  const pairOsi =
    ctxState.findOsiBetween && (fromCrs || nFrom) && (toCrs || nTo)
      ? ctxState.findOsiBetween(nFrom || fromCrs, nTo || toCrs)
      : null;
  if (pairOsi) {
    osiHints.push(`${pairOsi.nameA} <-> ${pairOsi.nameB} (${pairOsi.mins} min ${pairOsi.type})`);
  } else if (ctxState.findSameNlcOsis) {
    const checkKeys = [
      ...new Set([plannerDest, nFrom, nTo, res.input?.fromTflName, res.input?.toTflName].filter(Boolean)),
    ];
    for (const k of checkKeys) {
      const same = ctxState.findSameNlcOsis(k);
      if (same.length > 0) {
        osiHints.push(`Same-station OSI at ${same[0].nameA} (${same[0].minsAB} min ${same[0].type})`);
        break;
      }
    }
  }

  return { links, osiHints };
}

export function renderContextualLinks(res) {
  const slot = $('calc-context-links');
  if (!slot) return;
  const token = ++renderToken;
  const { links, osiHints } = buildContextualLinksData(res);
  if (links.length === 0) {
    slot.hidden = true;
    slot.innerHTML = '';
  } else {
    const linksHtml = links
      .map((l) => `<a class="btn compact calc-context-link" href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`)
      .join('');
    const osiBadgeHtml = osiHints.length
      ? `<span class="pill osi" title="TfL Out-of-Station Interchange window">OSI</span><span class="calc-context-osi">${escapeHtml(osiHints[0])}</span>`
      : '';

    slot.hidden = false;
    slot.innerHTML = `<span class="calc-context-label">Live &amp; routing tools</span>${linksHtml}${osiBadgeHtml}`;
  }
  if (!ctxState.loaded) {
    ensureContextDataLoaded()
      .then(() => {
        if (token === renderToken && $('calc-context-links') === slot) {
          renderContextualLinks(res);
        }
      })
      .catch(() => {});
  }
}
