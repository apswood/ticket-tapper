/**
 * Dedicated Cross-London Pathfinder UI Controller (#cross-london).
 *
 * Compares fastest vs cheapest Zone 1-avoiding routes using public/js/pathfinder.js,
 * shared March 2026 TfL Zones 1-6 tariffs from data.js, and plain-English transfer copy.
 * Zero external dependencies, native browser ESM, strict CSP-compliant.
 */
import {
  DEFAULT_MAX_WALK_MIN,
  FARE_PROVENANCE,
  RAILCARDS,
  STATION_BY_NAME,
  WALK_TIME_PRESETS,
  clampWalkMinutes,
} from './data.js';
import { findCrossLondonRoutes } from './pathfinder.js';
import { emptyStateHtml, escapeHtml, initScrollFades, initSegmentedKeyboard } from './ui-utils.js';
import { lineClasses, lineDotHtml, routeStripHtml } from './line-colours.js';
import { LONDON_NODES } from './london-graph.js';
import { OSI_RULES, OSI_META, expandOsiRule } from './osi-data.js';
import { enhanceStationSelect } from './station-picker.js';

const MAX_WALK_STORAGE_KEY = 'ticket-tapper-max-walk-min';
const RECENT_STORAGE_KEY = 'ticket-tapper-pathfinder-recent:v1';
const SAVED_ROUTES_KEY = 'ticket-tapper-saved-routes:v1';
const MAX_QUICK_PICKS = 4;
const MAX_RECENT_STORE = 12;
const MAX_NODE_ID_LEN = 10;
const CTRL_RE = /[\u0000-\u001f\u007f]/;
const NODE_ID_RE = /^[A-Z0-9]{2,10}$/;

const TICKET_MEDIA_OPTIONS = Object.freeze([
  { id: 'contactless', label: 'Contactless' },
  { id: 'oyster', label: 'Oyster' },
  { id: 'paper', label: 'Paper' },
]);
const ALLOWED_MEDIA = new Set(TICKET_MEDIA_OPTIONS.map((m) => m.id));

const MODE_LABELS = Object.freeze({
  NR: 'National Rail',
  LU: 'Tube',
  LO: 'Overground',
  EL: 'Elizabeth line',
  DLR: 'DLR',
  TRAM: 'Tram',
  WALK: 'Walk',
});

const MODE_BADGES = Object.freeze({
  NR: { label: 'National Rail', cls: 'mode-nr' },
  LU: { label: 'Tube', cls: 'mode-lu' },
  LO: { label: 'Overground', cls: 'mode-lo' },
  EL: { label: 'Elizabeth line', cls: 'mode-el' },
  DLR: { label: 'DLR', cls: 'mode-lu' },
  TRAM: { label: 'Tram', cls: 'mode-lo' },
  WALK: { label: 'Walk', cls: 'mode-walk' },
});

const POPULAR_HUB_IDS = Object.freeze(['PUT', 'EUS', 'RMD', 'SRA', 'PAD', 'LST', 'CLJ', 'CNW']);

const crossState = {
  initialized: false,
  from: 'PUT',
  to: 'EUS',
  window: 'offpeak', // 'offpeak' | 'peak'
  railcard: 'None',
  ticketMedia: 'contactless', // 'contactless' | 'oyster' | 'paper'
  maxWalkMin: DEFAULT_MAX_WALK_MIN,
};

const byId = (id) => document.getElementById(id);

function getNode(id, nodes = LONDON_NODES) {
  if (typeof id !== 'string' || !nodes || typeof nodes !== 'object') return null;
  return Object.hasOwn(nodes, id) ? nodes[id] : null;
}

function safeStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readWalkPref(storage = safeStorage()) {
  try {
    const raw = storage?.getItem?.(MAX_WALK_STORAGE_KEY);
    if (raw === null || raw === undefined || raw === '') return DEFAULT_MAX_WALK_MIN;
    return clampWalkMinutes(raw, DEFAULT_MAX_WALK_MIN);
  } catch {
    return DEFAULT_MAX_WALK_MIN;
  }
}

export function writeWalkPref(mins, storage = safeStorage()) {
  const clamped = clampWalkMinutes(mins, DEFAULT_MAX_WALK_MIN);
  try {
    storage?.setItem?.(MAX_WALK_STORAGE_KEY, String(clamped));
  } catch {
    /* storage unavailable */
  }
  return clamped;
}

export function formatCrossFare(val, provenance) {
  if (val === null || val === undefined || typeof val === 'boolean' || val === '') {
    return 'Check contactless';
  }
  const num = Number(val);
  if (!Number.isFinite(num)) return 'Check contactless';
  if (provenance === FARE_PROVENANCE.CHECK_CONTACTLESS && num === 0) return 'Check contactless';
  return `£${num.toFixed(2)}`;
}

export function renderProvenancePill(provenance, fareGbp) {
  const hasFare = fareGbp !== null && fareGbp !== undefined && typeof fareGbp !== 'boolean' && Number.isFinite(Number(fareGbp));
  if (!hasFare || provenance === FARE_PROVENANCE.CHECK_CONTACTLESS) {
    return '<span class="pill warn">Check contactless</span>';
  }
  if (provenance === FARE_PROVENANCE.VERIFIED) {
    return '<span class="pill pos">Verified fare</span>';
  }
  return '<span class="pill neutral">Zone estimate</span>';
}

function formatMins(val) {
  const num = Number(val);
  return Number.isFinite(num) ? `${Math.round(num)} min` : '—';
}

function normalizeRailcardParam(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.length > 40 || CTRL_RE.test(trimmed)) return null;
  const low = trimmed.toLowerCase();
  const stripped = low.replace(/\s*railcard$/i, '').trim();
  const match = RAILCARDS.find((r) => {
    const idLow = r.id.toLowerCase();
    const idShort = idLow.replace(/\s*railcard$/i, '').trim();
    const shortLow = String(r.short || '').toLowerCase();
    return idLow === low || idShort === stripped || shortLow === low || shortLow === stripped;
  });
  return match ? match.id : null;
}

function normalizeTicketMediaParam(raw) {
  const val = String(raw || '').trim().toLowerCase();
  return ALLOWED_MEDIA.has(val) ? val : null;
}

function cleanStoredNodeId(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_NODE_ID_LEN || CTRL_RE.test(raw)) return null;
  const up = raw.trim().toUpperCase();
  return NODE_ID_RE.test(up) ? up : null;
}

function readStorageArray(key, storage = safeStorage()) {
  try {
    const raw = storage?.getItem?.(key);
    if (!raw || raw.length > 20_000) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_STORE) : [];
  } catch {
    return [];
  }
}

/** Strict allowlist validation for stored cross-London recent entries. */
export function sanitizeRecentList(rawList, nodes = LONDON_NODES, max = MAX_RECENT_STORE) {
  if (!Array.isArray(rawList)) return [];
  const cap = Math.max(0, Math.min(MAX_RECENT_STORE, Number.isInteger(max) ? max : MAX_RECENT_STORE));
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    if (out.length >= cap) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const from = cleanStoredNodeId(item.from);
    const to = cleanStoredNodeId(item.to);
    if (!from || !to || from === to || !getNode(from, nodes) || !getNode(to, nodes)) continue;
    const key = `${from}|${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from, to });
  }
  return out;
}

/**
 * Quick picks come from the user's own history: recent cross-London searches
 * first, then saved calculator routes whose two ends are both on the London
 * graph. Unknown stations, same-station pairs and duplicates are dropped.
 */
export function buildQuickPicks({ recent = [], saved = [], nodes = LONDON_NODES, limit = MAX_QUICK_PICKS } = {}) {
  const cap = Math.max(0, Math.min(MAX_RECENT_STORE, Number.isInteger(limit) ? limit : MAX_QUICK_PICKS));
  const picks = [];
  const seen = new Set();
  const add = (from, to) => {
    if (picks.length >= cap) return;
    const f = cleanStoredNodeId(from);
    const t = cleanStoredNodeId(to);
    const nf = f ? getNode(f, nodes) : null;
    const nt = t ? getNode(t, nodes) : null;
    if (!nf || !nt || f === t) return;
    const key = `${f}|${t}`;
    if (seen.has(key)) return;
    seen.add(key);
    picks.push({ from: f, to: t, label: `${nf.name} \u2192 ${nt.name}` });
  };
  for (const r of Array.isArray(recent) ? recent.slice(0, MAX_RECENT_STORE) : []) {
    if (r && typeof r === 'object') add(r.from, r.to);
  }
  for (const r of Array.isArray(saved) ? saved.slice(0, MAX_RECENT_STORE) : []) {
    if (r && typeof r === 'object' && r.input && typeof r.input === 'object') add(r.input.from, r.input.to);
  }
  return picks;
}

export function pushRecentSearch(list, from, to, limit = MAX_QUICK_PICKS) {
  const f = typeof from === 'string' && !CTRL_RE.test(from) ? from.trim().toUpperCase().slice(0, MAX_NODE_ID_LEN) : '';
  const t = typeof to === 'string' && !CTRL_RE.test(to) ? to.trim().toUpperCase().slice(0, MAX_NODE_ID_LEN) : '';
  const safeList = Array.isArray(list) ? list.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) : [];
  const cap = Math.max(0, Math.min(MAX_RECENT_STORE, Number.isInteger(limit) ? limit : MAX_QUICK_PICKS));
  if (!f || !t || f === t) return safeList.slice(0, cap);
  return [{ from: f, to: t }, ...safeList.filter((r) => !(r.from === f && r.to === t))].slice(0, cap);
}

function recordRecentSearch() {
  if (crossState.from === crossState.to || !getNode(crossState.from) || !getNode(crossState.to)) return;
  try {
    const clean = sanitizeRecentList(readStorageArray(RECENT_STORAGE_KEY));
    const next = pushRecentSearch(clean, crossState.from, crossState.to, MAX_QUICK_PICKS);
    safeStorage()?.setItem(RECENT_STORAGE_KEY, JSON.stringify(sanitizeRecentList(next)));
  } catch {
    /* storage unavailable (private mode / quota): quick picks are optional */
  }
  renderQuickPicks();
}

function renderQuickPicks() {
  const el = byId('pathfinder-presets');
  if (!el) return;
  const picks = buildQuickPicks({
    recent: sanitizeRecentList(readStorageArray(RECENT_STORAGE_KEY)),
    saved: readStorageArray(SAVED_ROUTES_KEY),
  });
  el.hidden = picks.length === 0;
  el.innerHTML = picks
    .map(
      (p) =>
        `<button type="button" class="btn compact pathfinder-preset-btn" data-from="${escapeHtml(p.from)}" data-to="${escapeHtml(p.to)}" aria-pressed="${String(
          p.from === crossState.from && p.to === crossState.to,
        )}">${escapeHtml(p.label)}</button>`,
    )
    .join('');
}

function foldNodeQuery(str) {
  return String(str || '')
    .slice(0, 80)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function nodeToPickerItem(n) {
  const zLabel = n.zones.length > 1 ? n.zones.join('/') : String(n.zones[0]);
  const modeNames = n.modes.map((m) => MODE_LABELS[m] || m);
  return {
    id: n.id,
    value: n.id,
    calcStation: n.id,
    name: n.name,
    qualifier: '',
    zone: zLabel,
    crs: n.modes.includes('NR') ? n.id : '',
    lines: modeNames,
    pinkReader: Boolean(n.pinkReader),
    stepFree: typeof n.stepFree === 'string' ? n.stepFree : '',
  };
}

const ALL_PICKER_NODES = Object.values(LONDON_NODES)
  .slice()
  .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
  .map((n) => ({
    item: nodeToPickerItem(n),
    idF: foldNodeQuery(n.id),
    nameF: foldNodeQuery(n.name),
    metaF: foldNodeQuery(`${n.zones.map((z) => `zone ${z} z${z}`).join(' ')} ${n.modes.map((m) => MODE_LABELS[m] || m).join(' ')}`),
  }));

function searchLondonNodes(query, { limit = 12, offset = 0 } = {}) {
  const q = foldNodeQuery(query);
  if (!q) return Object.assign([], { total: 0, hasMore: false });
  const hits = [];
  for (const entry of ALL_PICKER_NODES) {
    let score = -1;
    if (entry.idF === q || entry.nameF === q) score = 0;
    else if (entry.nameF.startsWith(q) || entry.idF.startsWith(q)) score = 1;
    else if (` ${entry.nameF}`.includes(` ${q}`)) score = 2;
    else if (entry.nameF.includes(q) || entry.metaF.includes(q)) score = 3;
    if (score >= 0) hits.push({ item: entry.item, score });
  }
  hits.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name, 'en-GB'));
  const total = hits.length;
  const off = Number.isFinite(offset) && offset >= 0 ? Math.trunc(offset) : 0;
  const lim = Number.isFinite(limit) && limit > 0 ? Math.min(100, Math.trunc(limit)) : 12;
  const sliced = hits.slice(off, off + lim).map((h) => h.item);
  return Object.defineProperties(sliced, {
    results: { value: sliced },
    total: { value: total },
    offset: { value: off },
    limit: { value: lim },
    hasMore: { value: off + sliced.length < total },
  });
}

function getPopularLondonNodes(limit = 4) {
  const out = [];
  for (const id of POPULAR_HUB_IDS) {
    if (out.length >= limit) break;
    const n = getNode(id);
    if (n) out.push(nodeToPickerItem(n));
  }
  return out;
}

function upgradeCrossSelect(select, label) {
  if (!select || select.dataset.crossPickerReady === '1') return;
  select.dataset.crossPickerReady = '1';
  const oldWrap = select.closest('.station-picker');
  if (oldWrap) {
    oldWrap.before(select);
    oldWrap.remove();
  }
  delete select.dataset.pickerReady;
  enhanceStationSelect(select, {
    unified: true,
    placeholder: `Search ${label} (${ALL_PICKER_NODES.length} London hubs)…`,
    search: searchLondonNodes,
    getPopular: getPopularLondonNodes,
    isLoaded: () => true,
    lineDotHtml,
  });
}

function ensureExtraControls() {
  const panel = byId('planner-cross-london-panel');
  if (!panel || byId('pathfinder-extra-controls')) return;
  const controls = panel.querySelector('.pathfinder-controls');
  if (!controls) return;

  const wrap = document.createElement('div');
  wrap.id = 'pathfinder-extra-controls';
  wrap.className = 'pathfinder-extra';
  const walkBtns = WALK_TIME_PRESETS.map(
    (m) => `<button type="button" data-max-walk="${m}" aria-pressed="${String(m === crossState.maxWalkMin)}">${m === 0 ? 'None' : `${m} min`}</button>`,
  ).join('');
  const mediaBtns = TICKET_MEDIA_OPTIONS.map(
    (m) => `<button type="button" data-ticket-media="${escapeHtml(m.id)}" aria-pressed="${String(m.id === crossState.ticketMedia)}">${escapeHtml(m.label)}</button>`,
  ).join('');

  wrap.innerHTML = `
    <div class="field">
      <label id="pathfinder-walk-label">Max walk time</label>
      <div class="segmented" id="pathfinder-walk-presets" role="group" aria-labelledby="pathfinder-walk-label">${walkBtns}</div>
    </div>
    <div class="field">
      <label id="pathfinder-media-label">Ticket type</label>
      <div class="segmented" id="pathfinder-media-toggle" role="group" aria-labelledby="pathfinder-media-label">${mediaBtns}</div>
    </div>
  `;
  controls.after(wrap);

  const walkEl = byId('pathfinder-walk-presets');
  const mediaEl = byId('pathfinder-media-toggle');
  if (walkEl) initSegmentedKeyboard(walkEl);
  if (mediaEl) initSegmentedKeyboard(mediaEl);
  initScrollFades(wrap);
}

function populateCrossSelects() {
  const nodeOptions = ALL_PICKER_NODES.map(({ item: n }) => `<option value="${escapeHtml(n.id)}">${escapeHtml(n.name)} (Z${escapeHtml(n.zone)})</option>`).join('');

  const fromEl = byId('pathfinder-from');
  if (fromEl && fromEl.options.length === 0) {
    fromEl.innerHTML = nodeOptions;
    fromEl.value = crossState.from;
  }
  const toEl = byId('pathfinder-to');
  if (toEl && toEl.options.length === 0) {
    toEl.innerHTML = nodeOptions;
    toEl.value = crossState.to;
  }

  const rcEl = byId('pathfinder-railcard');
  if (rcEl && rcEl.options.length === 0) {
    rcEl.innerHTML = RAILCARDS
      .map((rc) => `<option value="${escapeHtml(rc.id)}">${escapeHtml(rc.label)}</option>`)
      .join('');
    rcEl.value = crossState.railcard;
  }

  const winEl = byId('pathfinder-window');
  if (winEl) winEl.value = crossState.window;

  ensureExtraControls();
  upgradeCrossSelect(fromEl, 'origin');
  upgradeCrossSelect(toEl, 'destination');
}

function syncCrossControls() {
  const fromEl = byId('pathfinder-from');
  const toEl = byId('pathfinder-to');
  const winEl = byId('pathfinder-window');
  const rcEl = byId('pathfinder-railcard');
  if (fromEl) fromEl.value = crossState.from;
  if (toEl) toEl.value = crossState.to;
  if (winEl) winEl.value = crossState.window;
  if (rcEl) rcEl.value = crossState.railcard;

  const walkEl = byId('pathfinder-walk-presets');
  if (walkEl) {
    walkEl.querySelectorAll('button[data-max-walk]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.maxWalk) === crossState.maxWalkMin));
    });
  }
  const mediaEl = byId('pathfinder-media-toggle');
  if (mediaEl) {
    mediaEl.querySelectorAll('button[data-ticket-media]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.ticketMedia === crossState.ticketMedia));
    });
  }
  const presetsEl = byId('pathfinder-presets');
  if (presetsEl) {
    presetsEl.querySelectorAll('button[data-from][data-to]').forEach((btn) => {
      const match = btn.dataset.from === crossState.from && btn.dataset.to === crossState.to;
      btn.setAttribute('aria-pressed', String(match));
    });
  }
}

function plainOsiValidity(osi) {
  if (osi?.paperAllowed) return 'Paper, Oyster and contactless';
  if (osi?.contactlessOnly) return 'Contactless only';
  return 'Oyster and contactless only';
}

function legTransferNote(leg) {
  if (leg?.mode !== 'WALK') return '';
  if (leg.transferType === 'free-out-of-station') return ' · Free transfer outside barriers';
  if (leg.transferType === 'same-station') return ' · Inside the station';
  return ' · Walk between stations';
}

export function renderRouteCardHtml(title, badgeCls, route) {
  if (!route) {
    return emptyStateHtml('No route found between these stations.');
  }
  const hasFreeTransfer = Array.isArray(route.osiInterchanges) && route.osiInterchanges.length > 0;
  const hasWalkTransfer = route.transferType === 'walk-transfer';
  const z1Badge = route.avoidsZone1
    ? '<span class="pill pos">Avoids Zone 1</span>'
    : '<span class="pill neutral">Via Zone 1</span>';
  const provBadge = renderProvenancePill(route.provenance, route.fareGbp);
  const transferBadge = hasFreeTransfer
    ? '<span class="pill osi">Free transfer</span>'
    : hasWalkTransfer
      ? '<span class="pill neutral">Walk between stations</span>'
      : '';

  const transferCalloutsHtml = (route.osiInterchanges || [])
    .map((tx) => {
      const isSame = tx.transferType === 'same-station' || tx.kind === 'station-osi';
      const maxMins = Number.isFinite(Number(tx.maxMins)) ? Math.round(Number(tx.maxMins)) : null;
      const where = isSame ? tx.fromName || tx.ruleNameA : `${tx.fromName || tx.ruleNameA} to ${tx.toName || tx.ruleNameB}`;
      const heading = isSame
        ? `Free transfer inside ${where}${maxMins ? ` — tap in within ${maxMins} min` : ''}`
        : `Free transfer outside barriers — tap in within ${maxMins ?? '?'} min`;
      const savingText = Number.isFinite(Number(tx.savedVsSplitGbp)) && Number(tx.savedVsSplitGbp) > 0
        ? `Charged as 1 journey instead of 2 (saves £${Number(tx.savedVsSplitGbp).toFixed(2)})`
        : isSame
          ? 'Single through-journey across ticket barriers'
          : `${where} · charged as 1 journey`;
      return `
        <div class="osi-callout" role="note">
          <strong>${escapeHtml(heading)}</strong>
          <span>${escapeHtml(savingText)} · ${escapeHtml(plainOsiValidity(tx))}</span>
        </div>
      `;
    })
    .join('');

  const pinkHtml = route.pinkCardReaderStations && route.pinkCardReaderStations.length > 0
    ? `
      <div class="pink-reader-callout" role="note">
        <strong>Tap a pink reader</strong>
        <span>Touch a pink card reader at ${escapeHtml(route.pinkCardReaderStations.join(', '))} to prove you avoided Zone 1.</span>
      </div>
    `
    : '';

  const legsHtml = (route.legs || []).length === 0
    ? '<li class="route-leg-empty">Origin and destination are the same station.</li>'
    : route.legs
        .map((leg) => {
          const mb = Object.hasOwn(MODE_BADGES, leg.mode) ? MODE_BADGES[leg.mode] : { label: String(leg.mode || 'Rail'), cls: 'mode-nr' };
          const stops = Number(leg.stops);
          const stopsText = leg.mode !== 'WALK' && Number.isFinite(stops) && stops > 1 ? ` · ${Math.round(stops)} stops` : '';
          const dot = lineDotHtml(leg.line, leg.mode, { label: leg.line, escapeHtml });
          return `
            <li class="route-leg-item ${lineClasses(leg)}">
              <div class="route-leg-top">
                <span class="route-leg-stations">${escapeHtml(leg.fromName)} → ${escapeHtml(leg.toName)}</span>
                <span class="route-leg-mins num">${escapeHtml(formatMins(leg.mins))}</span>
              </div>
              <div class="route-leg-meta">
                <span class="mode-badge ${mb.cls}">${escapeHtml(mb.label)}</span>
                ${dot}
                <span class="route-leg-line">${escapeHtml(leg.line)}${escapeHtml(stopsText)}${escapeHtml(legTransferNote(leg))}</span>
              </div>
            </li>
          `;
        })
        .join('');

  const fareLabel = formatCrossFare(route.fareGbp, route.provenance);
  const priceCls = fareLabel === 'Check contactless' ? '' : badgeCls;

  return `
    <div class="pathfinder-card-head">
      <h3>${escapeHtml(title)}</h3>
      <div class="pathfinder-card-badges">
        ${provBadge}
        ${z1Badge}
        ${transferBadge}
      </div>
    </div>
    <div class="pathfinder-metrics">
      <div class="pathfinder-metric">
        <span class="pathfinder-metric-label">Total time</span>
        <strong class="pathfinder-metric-val num">${escapeHtml(formatMins(route.totalMins))}</strong>
      </div>
      <div class="pathfinder-metric">
        <span class="pathfinder-metric-label">Estimated fare</span>
        <strong class="pathfinder-metric-val num ${priceCls}">${escapeHtml(fareLabel)}</strong>
      </div>
    </div>
    ${routeStripHtml(route.legs || [], { escapeHtml })}
    ${transferCalloutsHtml}
    ${pinkHtml}
    <ol class="route-legs">${legsHtml}</ol>
  `;
}

function routeSignature(route) {
  if (!route) return '';
  if (typeof route.signature === 'string' && route.signature) return route.signature;
  return (route.legs || []).map((l) => `${l.fromName}|${l.toName}|${l.mode}|${l.line}`).join('>') + `#${route.totalMins}#${route.fareGbp ?? 'null'}`;
}

function renderCrossRoutes() {
  const tradeoffEl = byId('pathfinder-tradeoff');
  const fastestEl = byId('pathfinder-card-fastest');
  const cheapestEl = byId('pathfinder-card-cheapest');
  if (!tradeoffEl || !fastestEl || !cheapestEl) return;

  if (crossState.from === crossState.to) {
    tradeoffEl.hidden = false;
    cheapestEl.hidden = false;
    byId('pathfinder-cards-grid')?.classList.remove('is-single');
    fastestEl.classList.remove('is-both');
    tradeoffEl.className = 'notice-banner info pathfinder-tradeoff';
    tradeoffEl.innerHTML = '<strong>Same station selected</strong><p>Pick two different London stations to compare fastest and cheapest routes.</p>';
    fastestEl.innerHTML = emptyStateHtml('Pick a different destination.');
    cheapestEl.innerHTML = emptyStateHtml('Pick a different destination.');
    return;
  }

  const maxWalkMin = clampWalkMinutes(crossState.maxWalkMin, DEFAULT_MAX_WALK_MIN);
  const res = findCrossLondonRoutes(crossState.from, crossState.to, {
    window: crossState.window,
    railcard: crossState.railcard,
    ticketMedia: crossState.ticketMedia,
    maxWalkMin,
  });

  if (!res.ok) {
    tradeoffEl.hidden = false;
    tradeoffEl.className = 'notice-banner pathfinder-tradeoff';
    tradeoffEl.innerHTML = `<strong>Route unavailable</strong><p>${escapeHtml(res.error || 'Could not compute route.')}</p>`;
    fastestEl.innerHTML = '';
    cheapestEl.innerHTML = '';
    cheapestEl.hidden = true;
    byId('pathfinder-cards-grid')?.classList.add('is-single');
    return;
  }

  const { fastest, cheapest, tradeoff } = res;
  const gridEl = byId('pathfinder-cards-grid');
  const sameRoute = Boolean(res.sameRoute) || routeSignature(fastest) === routeSignature(cheapest);
  if (gridEl) gridEl.classList.toggle('is-single', sameRoute);
  cheapestEl.hidden = sameRoute;
  fastestEl.classList.toggle('is-both', sameRoute);

  if (sameRoute) {
    tradeoffEl.hidden = true;
    tradeoffEl.innerHTML = '';
    fastestEl.innerHTML = renderRouteCardHtml('Fastest and cheapest', 'is-positive-price', fastest);
    cheapestEl.innerHTML = '';
    return;
  }

  const saving = Number(tradeoff?.costSavingGbp);
  const extraMins = Number(tradeoff?.timeDiffMins);
  const vph = Number(tradeoff?.valuePerHourGbp);
  const comparable = fastest.fareGbp != null && cheapest.fareGbp != null
    && Number.isFinite(Number(fastest.fareGbp)) && Number.isFinite(Number(cheapest.fareGbp));

  tradeoffEl.hidden = false;
  if (!comparable) {
    tradeoffEl.className = 'notice-banner info pathfinder-tradeoff';
    tradeoffEl.innerHTML = `<strong>Check contactless fare</strong><p>${escapeHtml(tradeoff?.summary || 'Check contactless before travelling for the exact fare on this route.')}</p>`;
  } else if (Number.isFinite(saving) && saving > 0) {
    tradeoffEl.className = 'notice-banner positive pathfinder-tradeoff';
    const minsText = Number.isFinite(extraMins) ? `+${Math.round(extraMins)} min` : 'extra time';
    const rateNote = Number.isFinite(vph) && vph > 0 ? ` (£${vph.toFixed(2)}/hr Convenience Cost)` : '';
    tradeoffEl.innerHTML = `
      <strong>Save £${escapeHtml(saving.toFixed(2))} for ${escapeHtml(minsText)}</strong>
      <p>${escapeHtml(tradeoff?.summary || '')}${escapeHtml(rateNote)}</p>
    `;
  } else {
    tradeoffEl.className = 'notice-banner positive pathfinder-tradeoff';
    tradeoffEl.innerHTML = `
      <strong>Fastest is also cheapest (${escapeHtml(formatCrossFare(fastest.fareGbp, fastest.provenance))}, ${escapeHtml(formatMins(fastest.totalMins))})</strong>
      <p>${escapeHtml(tradeoff?.summary || '')}</p>
    `;
  }

  fastestEl.innerHTML = renderRouteCardHtml('Fastest route', 'is-accent-price', fastest);
  cheapestEl.innerHTML = renderRouteCardHtml('Cheapest route', 'is-positive-price', cheapest);
}

function renderOsiDirectory() {
  const detailsEl = byId('osi-directory-details');
  const tbody = byId('osi-directory-tbody');
  const countEl = byId('osi-count');
  if (!tbody || (detailsEl && !detailsEl.open && tbody.childElementCount === 0)) return;

  const q = String(byId('osi-search')?.value || '').trim().toLowerCase();
  const typeFilter = byId('osi-type-filter')?.value || 'ALL';

  const rows = OSI_RULES.map(expandOsiRule).filter((r) => {
    if (typeFilter === 'Same NLC' && !r.isSameNlc) return false;
    if (typeFilter !== 'ALL' && typeFilter !== 'Same NLC' && r.type !== typeFilter) return false;
    if (!q) return true;
    const hay = `${r.nameA} ${r.nameB} ${r.notes} ${r.nlcA} ${r.nlcB}`.toLowerCase();
    return hay.includes(q);
  });

  if (countEl) {
    countEl.textContent = `${rows.length} of ${OSI_META.count} rules`;
  }

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4">${emptyStateHtml('No free transfer rules match this search.')}</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((r) => {
      const targetCell = r.isSameNlc
        ? `<strong>Same-station transfer</strong>${r.notes ? `<div class="planner-sub-cell">${escapeHtml(r.notes)}</div>` : ''}`
        : escapeHtml(r.nameB);
      const timeCell = r.minsAB === r.minsBA ? `${r.minsAB} min` : `${r.minsAB} / ${r.minsBA} min`;
      const magNote = r.magMins > 0 ? ` (${r.magMins} min paper)` : '';
      const pillCls = r.paperAllowed ? 'pos' : r.contactlessOnly ? 'warn' : 'neutral';
      const validityLabel = plainOsiValidity(r);
      return `
        <tr>
          <td><strong>${escapeHtml(r.nameA)}</strong> <span class="meta num">(Ref ${escapeHtml(String(r.nlcA))})</span></td>
          <td>${targetCell}</td>
          <td class="n num">${escapeHtml(timeCell + magNote)}</td>
          <td><span class="pill ${pillCls}">${escapeHtml(validityLabel)}</span></td>
        </tr>
      `;
    })
    .join('');
}

function bindCrossEvents() {
  const detailsEl = byId('osi-directory-details');
  if (detailsEl) {
    detailsEl.addEventListener('toggle', () => {
      if (detailsEl.open) renderOsiDirectory();
    });
  }
  byId('osi-search')?.addEventListener('input', () => renderOsiDirectory());
  byId('osi-type-filter')?.addEventListener('change', () => renderOsiDirectory());

  byId('pathfinder-presets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-from][data-to]');
    if (!btn) return;
    const { from, to } = btn.dataset;
    if (!getNode(from) || !getNode(to)) return;
    crossState.from = from;
    crossState.to = to;
    syncCrossControls();
    renderCrossRoutes();
    recordRecentSearch();
  });

  byId('pathfinder-from')?.addEventListener('change', (e) => {
    const next = String(e.target.value || '').toUpperCase();
    if (!getNode(next)) return;
    crossState.from = next;
    syncCrossControls();
    renderCrossRoutes();
    recordRecentSearch();
  });

  byId('pathfinder-to')?.addEventListener('change', (e) => {
    const next = String(e.target.value || '').toUpperCase();
    if (!getNode(next)) return;
    crossState.to = next;
    syncCrossControls();
    renderCrossRoutes();
    recordRecentSearch();
  });

  byId('pathfinder-swap')?.addEventListener('click', () => {
    [crossState.from, crossState.to] = [crossState.to, crossState.from];
    syncCrossControls();
    renderCrossRoutes();
    recordRecentSearch();
  });

  byId('pathfinder-window')?.addEventListener('change', (e) => {
    const win = String(e.target.value || '').toLowerCase();
    if (win === 'peak' || win === 'offpeak') crossState.window = win;
    renderCrossRoutes();
  });

  byId('pathfinder-railcard')?.addEventListener('change', (e) => {
    const rc = normalizeRailcardParam(e.target.value);
    crossState.railcard = rc || 'None';
    renderCrossRoutes();
  });

  byId('pathfinder-walk-presets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-max-walk]');
    if (!btn) return;
    const clamped = writeWalkPref(btn.dataset.maxWalk);
    crossState.maxWalkMin = clamped;
    syncCrossControls();
    renderCrossRoutes();
  });

  byId('pathfinder-media-toggle')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-ticket-media]');
    if (!btn) return;
    const media = normalizeTicketMediaParam(btn.dataset.ticketMedia);
    if (!media) return;
    crossState.ticketMedia = media;
    syncCrossControls();
    renderCrossRoutes();
  });
}

export function applyCrossLondonParams(rawParams) {
  if (!rawParams) return;
  const get = (k) => (typeof rawParams.get === 'function' ? rawParams.get(k) : rawParams[k]);
  const from = cleanStoredNodeId(get('from'));
  const to = cleanStoredNodeId(get('to'));
  const win = String(get('window') || get('win') || '').trim().toLowerCase();
  const rc = normalizeRailcardParam(get('rc'));
  const media = normalizeTicketMediaParam(get('media'));
  const rawWalk = get('w');

  if (from && getNode(from)) crossState.from = from;
  if (to && getNode(to)) crossState.to = to;
  if (win === 'peak' || win === 'offpeak') crossState.window = win;
  if (rc) crossState.railcard = rc;
  if (media) crossState.ticketMedia = media;
  if (rawWalk !== undefined && rawWalk !== null && rawWalk !== '') {
    crossState.maxWalkMin = clampWalkMinutes(rawWalk, DEFAULT_MAX_WALK_MIN);
  }

  if (crossState.initialized) {
    syncCrossControls();
    renderCrossRoutes();
  }
}

export function initCrossLondonView() {
  if (crossState.initialized) return;
  const root = byId('calc-cross-london-tools') || byId('planner-cross-london-panel');
  if (!root) return;
  crossState.maxWalkMin = readWalkPref();
  populateCrossSelects();
  renderQuickPicks();
  syncCrossControls();
  bindCrossEvents();
  crossState.initialized = true;
  renderCrossRoutes();
}

function resolveLondonNodeId(stationRef, tflName = null) {
  const candidates = [];
  if (tflName) candidates.push(String(tflName));
  if (stationRef) {
    const stn = STATION_BY_NAME.get(stationRef);
    if (stn?.crs) candidates.push(stn.crs);
    candidates.push(String(stationRef).replace(/^NR:/i, ''));
  }
  for (const raw of candidates) {
    const upper = raw.trim().toUpperCase();
    if (NODE_ID_RE.test(upper) && getNode(upper)) return upper;
    const folded = foldNodeQuery(raw);
    if (!folded) continue;
    const exact = ALL_PICKER_NODES.find((entry) => entry.nameF === folded);
    if (exact) return exact.item.id;
    const stripped = folded.replace(/^london\s+/, '');
    if (stripped && stripped !== folded) {
      const noLondon = ALL_PICKER_NODES.find((entry) => entry.nameF === stripped);
      if (noLondon) return noLondon.item.id;
    }
  }
  return null;
}

export function syncCrossLondonFromCalculator({
  from,
  to,
  fromTflName = null,
  toTflName = null,
  travelWindow = 'Weekday Off-Peak',
  railcard = 'None',
  maxWalkMin = DEFAULT_MAX_WALK_MIN,
  ticketFormat = 'all',
} = {}) {
  const fromId = resolveLondonNodeId(from, fromTflName);
  const toId = resolveLondonNodeId(to, toTflName);
  const winStr = String(travelWindow || '');
  crossState.window = /peak/i.test(winStr) && !/off-?peak/i.test(winStr) ? 'peak' : 'offpeak';
  const rc = normalizeRailcardParam(railcard);
  if (rc) crossState.railcard = rc;
  crossState.maxWalkMin = writeWalkPref(maxWalkMin);
  crossState.ticketMedia = ticketFormat === 'paper' ? 'paper' : 'contactless';

  const matchedBoth = Boolean(fromId && toId && fromId !== toId);
  if (matchedBoth) {
    crossState.from = fromId;
    crossState.to = toId;
    recordRecentSearch();
  }
  initCrossLondonView();
  syncCrossControls();
  renderCrossRoutes();
  return { matchedBoth, fromId, toId };
}

export function renderCrossLondonView() {
  initCrossLondonView();
  if (crossState.initialized) crossState.maxWalkMin = readWalkPref();
  syncCrossControls();
  renderCrossRoutes();
}
