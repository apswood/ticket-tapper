/**
 * Dedicated Multi-Terminus "Next Valid Train" Planner UI (#planner).
 *
 * Uses a "Going to -> Travel from (multi-select origin chips)" workflow covering
 * ECML/Great Northern, Elizabeth line/GWML/GEML, Brighton/Thameslink, WCML/SWR,
 * and all 50 RDM stations. Zero dependencies, native browser ESM, strict CSP,
 * and RDM Open Licence compliant (strips & escapes Darwin nrccMessages HTML).
 */
import {
  MULTI_TERMINUS_GROUPS,
  groupSameTrain,
  buildScheduledStationBoards,
  buildNextFastestBoard,
  fetchLiveStationBoards,
  PLANNER_LICENCE,
  buildScheduledBoards,
  rankMultiTerminusDepartures,
  fetchLiveMultiTerminus,
} from './journey-planner.js';
import { RDM_STATIONS, getRdmStationInfo, RDM_STATIONS_META } from './rdm-stations.js';
import { STATIONS } from './data.js';
import { stationNameFor, allPatternStations } from './line-patterns.js';
import { routeDiagram, renderRouteRow } from './planner-route.js';
import { createNfDashboard, filterRows } from './nf-dashboard.js';
import { skeletonHtml, emptyStateHtml, escapeHtml } from './ui-utils.js';
import { priceTrains } from './journey-solver.js';
import { stationCrs } from './calc-context-links.js';

const MAX_ORIGINS = 6;
const FALLBACK_ORIGINS = ['PAD', 'EAL', 'KGX', 'STP', 'VIC', 'WAT', 'LST', 'EUS'];

const plannerState = {
  initialized: false,
  destination: 'WGC',
  selectedOrigins: [...(MULTI_TERMINUS_GROUPS.WGC.defaultOrigins || MULTI_TERMINUS_GROUPS.WGC.origins)],
  customOrigins: [],
  mode: 'live', // 'live' | 'scheduled'
  departTime: '09:00',
  dayType: 'weekday', // 'weekday' | 'weekend'
  fetchSeq: 0,
  expandedRoutes: new Set(), // serviceIds whose calling-point diagram is open
  tab: readStoredTab(), // 'going' | 'nf': which board is showing
  stale: false, // a render was skipped while the "Going to" tab was hidden
  journey: null, // the shared journey (From, To, When and options) set by the journey head
  fromCrs: null, // the journey's From, as a station code, when it has one
  unavailable: '', // station name the planner has no train times for
  priceSeq: 0, // guards against late solver answers
};

// ==================== Tabs: "Going to" | "Next fastest from" ====================
const PLANNER_TABS = ['going', 'nf'];
const TAB_STORAGE_KEY = 'tt-planner-tab';

function readStoredTab() {
  try {
    const t = globalThis.localStorage?.getItem(TAB_STORAGE_KEY);
    return t === 'nf' ? 'nf' : 'going';
  } catch {
    return 'going';
  }
}

function normaliseTab(raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (t === 'nf' || t === 'next-fastest' || t === 'fastest') return 'nf';
  if (t === 'going' || t === 'going-to' || t === 'termini') return 'going';
  return '';
}

function applyTabUi() {
  for (const btn of document.querySelectorAll('[data-planner-tab]')) {
    const on = btn.dataset.plannerTab === plannerState.tab;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;
    const panel = byId(btn.getAttribute('aria-controls'));
    if (panel) panel.hidden = !on;
  }
}

function setPlannerTab(tab, { focus = false } = {}) {
  const next = normaliseTab(tab);
  if (!next) return;
  const changed = next !== plannerState.tab;
  plannerState.tab = next;
  try {
    globalThis.localStorage?.setItem(TAB_STORAGE_KEY, next);
  } catch {
    /* storage blocked: tab choice just won't persist */
  }
  applyTabUi();
  if (next !== 'nf') leaveNextFastestModes();
  if (focus) byId(next === 'nf' ? 'planner-tab-nf' : 'planner-tab-going')?.focus();
  if (!changed || !plannerState.initialized) return;
  // Only the visible board fetches; catch up the one that was skipped while hidden.
  if (next === 'going' && plannerState.stale) renderMultiTerminusPanel();
  if (next === 'nf' && nfState.stale) renderNextFastestPanel();
}

function bindTabEvents() {
  const list = document.querySelector('.planner-tabs[role="tablist"]');
  if (!list) return;
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-planner-tab]');
    if (btn) setPlannerTab(btn.dataset.plannerTab);
  });
  list.addEventListener('keydown', (e) => {
    const i = PLANNER_TABS.indexOf(plannerState.tab);
    let j = -1;
    if (e.key === 'ArrowRight') j = (i + 1) % PLANNER_TABS.length;
    else if (e.key === 'ArrowLeft') j = (i - 1 + PLANNER_TABS.length) % PLANNER_TABS.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = PLANNER_TABS.length - 1;
    if (j < 0) return;
    e.preventDefault();
    setPlannerTab(PLANNER_TABS[j], { focus: true });
  });
}

// "Next fastest to" board (station-style: every destination, the train that gets there first)
const NF_MAX_ORIGINS = 6;
const NF_PRESETS = [
  { label: "King's Cross + St Pancras + Moorgate", origins: ['KGX', 'STP', 'MOG'] },
  { label: 'Euston', origins: ['EUS'] },
  { label: 'Thameslink core', origins: ['STP', 'ZFD', 'CTK', 'BFR', 'LBG'] },
  { label: 'Victoria + London Bridge', origins: ['VIC', 'LBG'] },
  { label: 'Waterloo + Vauxhall + Clapham Jn', origins: ['WAT', 'VXH', 'CLJ'] },
  { label: 'Paddington + Liverpool St', origins: ['PAD', 'LST'] },
  { label: 'Watford Junction (both ways)', origins: ['WFJ'] },
  { label: 'Clapham Junction (all lines)', origins: ['CLJ'] },
];
const nfState = {
  origins: ['KGX', 'STP', 'MOG'],
  filter: '',
  expanded: new Set(),
  fetchSeq: 0,
  lastResult: null,
  stale: true, // nothing rendered yet
  lastOkMs: 0, // last successful live fetch (drives the dashboard's freshness light)
  dashboard: null, // lazily created full-screen board controller
  pendingBoard: false, // ?board=1 deep link waiting for the first render
};

// ==================== Expanded view & full-screen dashboard (TICK-P08-01) ====================
function dashboardState() {
  const last = nfState.lastResult;
  return {
    // Follows the main page: its origins, Live now / Choose time + time, and the destination filter.
    rows: filterRows(last?.result?.rows || [], nfState.filter),
    filter: nfState.filter.trim(),
    origins: nfState.origins.map((c) => nfStationName(c)),
    mode: plannerState.mode,
    departTime: plannerState.departTime,
    isLive: Boolean(last?.isLive),
    lastOkMs: nfState.lastOkMs,
  };
}

function ensureDashboard() {
  if (nfState.dashboard) return nfState.dashboard;
  const root = byId('nf-dashboard');
  if (!root) return null;
  nfState.dashboard = createNfDashboard({ root, getState: dashboardState });
  return nfState.dashboard;
}

function refreshDashboard() {
  if (nfState.dashboard?.isOpen()) nfState.dashboard.update();
}

function openDashboard(opts) {
  if (plannerState.tab !== 'nf') setPlannerTab('nf');
  ensureDashboard()?.open(opts);
}

function openPendingBoard() {
  if (!nfState.pendingBoard) return;
  nfState.pendingBoard = false;
  openDashboard({ fullscreen: false });
}

function setExpanded(on) {
  const next = Boolean(on);
  document.body.classList.toggle('nf-expanded', next);
  const btn = byId('nf-expand-btn');
  if (btn) btn.setAttribute('aria-pressed', String(next));
  const label = byId('nf-expand-label');
  if (label) label.textContent = next ? 'Restore' : 'Expand';
}

function leaveNextFastestModes() {
  setExpanded(false);
  nfState.dashboard?.close();
}

function bindDashboardEvents() {
  byId('nf-expand-btn')?.addEventListener('click', () => setExpanded(!document.body.classList.contains('nf-expanded')));
  byId('nf-dashboard-btn')?.addEventListener('click', () => openDashboard({ fullscreen: true }));
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const view = byId('view-planner');
    if (!view || view.hidden) return;
    if (e.key === 'Escape' && !nfState.dashboard?.isOpen() && document.body.classList.contains('nf-expanded')) {
      setExpanded(false);
      return;
    }
    const tag = String(e.target?.tagName || '').toLowerCase();
    if ((e.key === 'f' || e.key === 'F') && plannerState.tab === 'nf' && !nfState.dashboard?.isOpen()
      && !['input', 'select', 'textarea'].includes(tag) && !e.target?.isContentEditable) {
      e.preventDefault();
      openDashboard({ fullscreen: true });
    }
  });
  window.addEventListener('hashchange', () => {
    if (!/^#planner/.test(window.location.hash)) leaveNextFastestModes();
  });
}

const byId = (id) => document.getElementById(id);

/** Finite number rendered as text, else the fallback (never NaN / undefined in markup). */
function num(val, fallback = '-') {
  const n = Number(val);
  return val !== null && val !== '' && typeof val !== 'boolean' && Number.isFinite(n) ? escapeHtml(String(Math.round(n))) : fallback;
}

/** Strict 24-hour HH:MM (00-23 : 00-59) or null. */
export function validHHMM(raw) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(raw ?? '').trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

/** Real calendar date YYYY-MM-DD or null. */
export function validIsoDate(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function getOwn(obj, key) {
  return obj && typeof obj === 'object' && typeof key === 'string' && Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function formatGbp(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '-';
  return `£${num.toFixed(2)}`;
}

function currentLocalHHMM() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

// ==================== Live freshness ====================
// Darwin drops a train from a board once it departs, but a board we fetched a few
// minutes ago still has it. Drop anything already gone by the clock, and refetch
// the visible live board every minute so the list and train positions stay current.
const LIVE_REFRESH_MS = 60_000;
let liveRefreshTimer = null;

function hhmmToMinutes(hhmm) {
  const valid = validHHMM(hhmm);
  if (!valid) return null;
  return Number(valid.slice(0, 2)) * 60 + Number(valid.slice(3, 5));
}

/** True once a live service has left its origin (actual departure, "Departed", or expected time passed). */
export function hasDeparted(svc, nowHHMM) {
  if (!svc) return false;
  if (svc.atd || /^departed$/i.test(String(svc.etd || ''))) return true;
  const now = hhmmToMinutes(nowHHMM);
  const etd = String(svc.etd || 'On time');
  // "Delayed" with no estimate: still waiting at the platform, keep it.
  if (!/^\d{2}:\d{2}$/.test(etd) && !/^on time$/i.test(etd)) return false;
  const dep = hhmmToMinutes(/^\d{2}:\d{2}$/.test(etd) ? etd : svc.std);
  if (now === null || dep === null) return false;
  // Minutes from departure to now, wrapped to 0..1439: under 12 hours means it is in the past.
  const since = (now - dep + 1440) % 1440;
  return since > 0 && since < 720;
}

/** Copy of live boards without trains that have already left. */
export function dropDeparted(boards, nowHHMM) {
  return (boards || []).map((b) => ({ ...b, services: (b.services || []).filter((svc) => !hasDeparted(svc, nowHHMM)) }));
}

function plannerViewVisible() {
  const view = byId('view-planner');
  return Boolean(view && !view.hidden && !(typeof document !== 'undefined' && document.hidden));
}

function startLiveRefresh() {
  if (liveRefreshTimer || typeof setInterval !== 'function') return;
  liveRefreshTimer = setInterval(() => {
    if (plannerState.mode !== 'live' || !plannerViewVisible()) return;
    if (plannerState.tab === 'nf') renderNextFastestPanel({ quiet: true });
    else renderMultiTerminusPanel({ quiet: true });
  }, LIVE_REFRESH_MS);
}

function buildLiveNextFastest(boards) {
  const now = currentLocalHHMM();
  return buildNextFastestBoard({ boards: dropDeparted(boards, now), referenceTime: now });
}

function sanitizeNoticeText(raw) {
  const rawStr = typeof raw === 'string' ? raw : raw?.Value || raw?.value || '';
  return String(rawStr)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTimestamp(iso) {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function suggestedOriginsFor(destCrs) {
  const dest = String(destCrs || '').toUpperCase();
  const preset = getOwn(MULTI_TERMINUS_GROUPS, dest);
  if (preset) return preset.origins;
  if (['SLO', 'MAI', 'HAY'].includes(dest)) {
    return ['PAD', 'EAL', 'ZFD', 'LST'].filter((c) => c !== dest);
  }
  const route = STATIONS.find((s) => s.crs === dest)?.route;
  const byRoute = {
    WCML: ['EUS', 'WFJ', 'CLJ'],
    ECML: ['KGX', 'STP', 'MOG', 'FPK'],
    MML: ['STP', 'ZFD', 'BFR', 'LBG'],
    BML: ['VIC', 'LBG', 'BFR', 'CLJ'],
    SWML: ['WAT', 'VXH', 'CLJ'],
    PDL: ['WAT', 'VXH', 'CLJ'],
    WRL: ['WAT', 'VXH', 'CLJ'],
  };
  if (route && Object.hasOwn(byRoute, route)) return byRoute[route].filter((c) => c !== dest);
  return ['KGX', 'STP', 'PAD', 'VIC', 'WAT', 'LST'].filter((c) => c !== dest).slice(0, 4);
}

function defaultSelectedOriginsFor(destCrs) {
  const dest = String(destCrs || '').toUpperCase();
  const preset = getOwn(MULTI_TERMINUS_GROUPS, dest);
  if (preset) return [...(preset.defaultOrigins || preset.origins)];
  return suggestedOriginsFor(dest).slice(0, 3);
}

function resetOriginsForDestination(destCrs) {
  plannerState.selectedOrigins = defaultSelectedOriginsFor(destCrs);
  plannerState.customOrigins = [];
}

function allChipCrsForDestination(destCrs) {
  const list = [...suggestedOriginsFor(destCrs)];
  for (const c of plannerState.customOrigins) {
    if (!list.includes(c) && c !== destCrs) list.push(c);
  }
  return list;
}

function renderOriginSelector() {
  const chipsEl = byId('planner-origin-chips');
  const addEl = byId('planner-add-origin');
  const metaEl = byId('planner-origins-meta');

  const dest = plannerState.destination;
  const chipList = allChipCrsForDestination(dest);

  if (chipsEl) {
    chipsEl.innerHTML = chipList
      .map((crs) => {
        const active = plannerState.selectedOrigins.includes(crs);
        const info = getRdmStationInfo(crs);
        const shortName = (info ? info.name : stationNameFor(crs)).replace(/^London\s+/i, '');
        return `
          <button type="button" class="origin-chip" data-origin-chip="${escapeHtml(crs)}" aria-pressed="${String(active)}">
            <span class="origin-chip-crs">${escapeHtml(crs)}</span>
            <span class="origin-chip-name">${escapeHtml(shortName)}</span>
          </button>
        `;
      })
      .join('');
  }

  if (addEl) {
    const chipSet = new Set(chipList);
    const available = Object.values(RDM_STATIONS)
      .filter((s) => s.crs !== dest && !chipSet.has(s.crs))
      .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

    addEl.innerHTML = [
      '<option value="">+ Add origin...</option>',
      ...available.map(
        (s) => `<option value="${escapeHtml(s.crs)}">${escapeHtml(s.name)} (${escapeHtml(s.crs)})</option>`
      ),
    ].join('');
    addEl.disabled = available.length === 0 || plannerState.selectedOrigins.length >= MAX_ORIGINS;
  }

  if (metaEl) {
    metaEl.textContent = `${plannerState.selectedOrigins.length} of ${MAX_ORIGINS} starting stations chosen`;
  }
}

function syncControlsFromState() {
  renderOriginSelector();
  const title = byId('planner-panel-title');
  if (title) title.textContent = `Trains to ${destLabelFor(plannerState.destination)}`;
  const meta = byId('planner-panel-meta');
  if (meta) {
    const w = plannerState.mode === 'scheduled' ? `Timetable for ${plannerState.departTime}` : 'Checking live departures';
    meta.textContent = `${w}. Tap a train to see its calling points.`;
  }
  const grid = byId('planner-summary-cards');
  if (grid) grid.dataset.optimise = plannerState.journey?.optimise || 'cheapest';
}

function destLabelFor(crs) {
  const c = String(crs || '').trim().toUpperCase();
  const sName = stationNameFor(c);
  return (
    getOwn(MULTI_TERMINUS_GROUPS, c)?.label ||
    getRdmStationInfo(c)?.name ||
    STATIONS.find((s) => s.crs === c)?.name ||
    (sName !== c ? sName : c)
  );
}

// ---------- Per-train prices (from the ticket solver) ----------
const CONFIDENCE_LABEL = { exact: 'Exact price', estimate: 'Estimate', check: 'Check on the day' };

function priceLabel(pence) {
  const pounds = pence / 100;
  return `£${Number.isInteger(pounds) ? pounds : pounds.toFixed(2)}`;
}

function whyPriceHref(svc, price) {
  const j = plannerState.journey;
  const p = new URLSearchParams({ from: svc.originCrs, to: plannerState.destination });
  p.set('date', j?.when?.iso ? j.when.iso.slice(0, 10) : localIsoDate());
  if (svc.std) p.set('time', svc.std);
  if (price.tickets.length === 1) p.set('price', (price.totalPence / 100).toFixed(2));
  if (j?.railcard && j.railcard !== 'None') p.set('rc', j.railcard);
  return `/why-this-price?${p.toString()}`;
}

function localIsoDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function trainPriceHtml(svc, price) {
  const names = price.splitAt.map((crs) => stationNameFor(crs));
  const saves = price.savingPence > 0 ? `<span class="pill pos">Saves ${escapeHtml(priceLabel(price.savingPence))} on the through ticket</span>` : '';
  const detail = names.length
    ? `Tickets change at ${names.map(escapeHtml).join(', ')}`
    : price.tickets.length > 1
      ? `${price.tickets.length} tickets`
      : 'One ticket';
  const instead =
    price.tickets.length > 1 && price.throughPence != null
      ? `<div class="planner-sub-cell">One through ticket: ${escapeHtml(priceLabel(price.throughPence))} one way</div>`
      : '';
  const effort = !price.effortKnown
    ? '<div class="planner-sub-cell">Walking or waiting time not known</div>'
    : price.effortMinutes > 0
      ? `<div class="planner-sub-cell">Includes ${escapeHtml(String(Math.round(price.effortMinutes)))} min walking or waiting</div>`
      : '';
  const notes = plannerState.journey?.stepFree
    ? [...new Set(price.tickets.flatMap((t) => t.stepFreeNotes || []))]
    : [];
  const access = notes.length
    ? `<details class="train-price-access"><summary>Step-free access</summary><ul>${notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul></details>`
    : '';
  return `
    <div class="train-price">
      <div><strong class="num train-price-total">${escapeHtml(priceLabel(price.totalPence))}</strong> <span class="train-price-way">one way</span></div>
      ${saves}
      <div class="planner-sub-cell">${detail}</div>
      ${instead}
      ${effort}
      ${access}
      <div class="planner-sub-cell train-price-meta">
        <span class="train-price-conf is-${escapeHtml(price.confidence)}">${escapeHtml(CONFIDENCE_LABEL[price.confidence] || CONFIDENCE_LABEL.check)}</span>
        · <a href="${escapeHtml(whyPriceHref(svc, price))}">Why this price?</a>
      </div>
    </div>`;
}

/** After pricing, the two top cards quote the solver's one-way price, so they agree with the rows below. */
function renderSolverCards(trains, prices, ranked) {
  const priced = trains.filter((t) => prices[t.serviceId]);
  if (!priced.length) return;
  const cheapest = priced.reduce((a, b) => (prices[b.serviceId].totalPence < prices[a.serviceId].totalPence ? b : a));
  const cheapEl = byId('planner-card-cheapest');
  if (cheapEl) {
    const p = prices[cheapest.serviceId];
    const svc = cheapest.svc;
    const names = p.splitAt.map((crs) => stationNameFor(crs));
    const how = names.length ? `Tickets change at ${names.map(escapeHtml).join(', ')}` : p.tickets.length > 1 ? `${p.tickets.length} tickets` : 'One ticket';
    const retTier = ranked?.cheapestValid?.cheapestValidTier;
    const returnNote =
      plannerState.journey?.isReturn
        ? `<div class="planner-sub-cell">Return: buy each way separately${retTier && /return/i.test(retTier.label || '') ? `, or a return at ${escapeHtml(formatGbp(retTier.price))} if cheaper` : ''}.</div>`
        : '';
    const quickestSame = ranked?.quickest && ranked.quickest.serviceId === cheapest.serviceId;
    cheapEl.innerHTML = `
      <div class="planner-card-head"><span class="pill pos">Cheapest Valid Ticket</span></div>
      <div class="planner-card-main num">${escapeHtml(priceLabel(p.totalPence))} <small>one way</small></div>
      <div class="planner-card-sub">
        <strong>${escapeHtml(svc.std)}</strong> from <span class="crs-tag">${escapeHtml(svc.originCrs)}</span> ${escapeHtml(svc.originName)} (arr ${escapeHtml(svc.estimatedArrival)}) · ${how}
      </div>
      <div class="planner-card-fare">
        ${p.savingPence > 0 ? `<span class="pos">Saves ${escapeHtml(priceLabel(p.savingPence))} on the through ticket</span>` : `<span class="pos">${quickestSame ? 'Also the quickest train' : 'The through ticket is cheapest'}</span>`}
      </div>
      ${returnNote}`;
  }
  const q = ranked?.quickest && trains.find((t) => t.serviceId === ranked.quickest.serviceId);
  const qEl = byId('planner-card-quickest')?.querySelector('.planner-card-fare');
  if (q && qEl && prices[q.serviceId]) {
    const p = prices[q.serviceId];
    qEl.innerHTML = `<strong class="num">${escapeHtml(priceLabel(p.totalPence))}</strong> · one way${p.tickets.length > 1 ? `, ${p.tickets.length} tickets` : ''}`;
  }
}

function clearTrainPrices() {
  plannerState.priceSeq += 1;
}

/** Ask the solver to price each train row, then fill the price slots. Rows stay as they are when it has nothing. */
async function fillTrainPrices(groups, ranked) {
  const journey = plannerState.journey;
  const table = byId('planner-departures-tbody')?.closest('table');
  if (!journey || !table) return;
  const seq = ++plannerState.priceSeq;
  const dest = plannerState.destination;
  const trains = groups
    .map((g) => g.primary)
    .filter((svc) => svc && !svc.isCancelled)
    .map((svc) => {
      const stops = [];
      for (const cp of svc.callingPoints || []) {
        stops.push({ crs: cp.crs, arr: cp.st || null, dep: cp.st || null });
        if (String(cp.crs).toUpperCase() === dest) break;
      }
      return { serviceId: svc.serviceId, std: svc.std, operatorCode: svc.operatorCode || null, svc, callingPoints: [{ crs: svc.originCrs, arr: null, dep: svc.std }, ...stops] };
    });
  let result;
  try {
    result = await priceTrains(journey, trains.map(({ svc, ...t }) => t));
  } catch {
    return;
  }
  if (seq !== plannerState.priceSeq) return;
  const ids = Object.keys(result.prices);
  for (const t of trains) {
    const price = result.prices[t.serviceId];
    if (!price) continue;
    const cell = table.querySelector(`td[data-price-for="${CSS.escape(t.serviceId)}"]`);
    if (cell) cell.innerHTML = trainPriceHtml(t.svc, price);
  }
  renderSolverCards(trains, result.prices, ranked);
}

function renderStatusBadge(kind, text) {
  const el = byId('planner-status-badge');
  if (!el) return;
  el.className = `pill ${kind}`;
  el.textContent = text;
}

function renderMultiTerminusLoading() {
  renderStatusBadge('neutral', 'Checking live boards...');
  const tbody = byId('planner-departures-tbody');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="6">${skeletonHtml(5, 'Fetching departures')}</td></tr>`;
  }
}

function renderMultiTerminusResults(ranked, { isLive, fallbackReason, boards, generatedAt, licence }) {
  const quickestEl = byId('planner-card-quickest');
  const cheapestEl = byId('planner-card-cheapest');
  const tradeoffEl = byId('planner-tradeoff-banner');
  const tbody = byId('planner-departures-tbody');
  const noticesEl = byId('planner-notices');
  const footerEl = byId('planner-meta-footer');

  const metaEl = byId('planner-panel-meta');
  if (metaEl) {
    const lead = isLive ? 'Live departures' : plannerState.mode === 'scheduled' ? `Timetable for ${plannerState.departTime}` : 'Timetable, no live data';
    metaEl.textContent = `${lead}. Tap a train to see its calling points.`;
  }
  if (isLive) {
    renderStatusBadge('pos', 'Live departures');
  } else if (fallbackReason) {
    renderStatusBadge('warn', 'Timetable (no live data)');
  } else {
    renderStatusBadge('neutral', 'Scheduled timetable');
  }

  if (tradeoffEl) {
    if (ranked.tradeoff && ranked.tradeoff.saveGbp > 0) {
      tradeoffEl.hidden = false;
      tradeoffEl.innerHTML = `<strong>Cheapest crossover available:</strong> <p>${escapeHtml(ranked.tradeoff.summary)}</p>`;
    } else {
      tradeoffEl.hidden = true;
      tradeoffEl.innerHTML = '';
    }
  }

  if (quickestEl) {
    const q = ranked.quickest;
    if (q) {
      const tier = q.cheapestValidTier;
      const walkNote = Number.isFinite(Number(q.walkMinutes)) && Number(q.walkMinutes) > 0 ? ` (+${num(q.walkMinutes)} min walk)` : '';
      const etdNote = q.etd && !/^on time$/i.test(q.etd) ? ` · Exp ${q.etd}` : '';
      quickestEl.innerHTML = `
        <div class="planner-card-head">
          <span class="pill accent">Quickest Arrival</span>
          <span class="crs-tag">${escapeHtml(q.originCrs)}</span>
        </div>
        <div class="planner-card-main num">Arr ${escapeHtml(q.estimatedArrival)} <small>(${num(q.totalDoorToDoorMins)} min door-to-door)</small></div>
        <div class="planner-card-sub">
          Dep <strong>${escapeHtml(q.std)}</strong>${escapeHtml(etdNote)} from ${escapeHtml(q.originName)}${escapeHtml(walkNote)}
        </div>
        <div class="planner-card-fare">
          ${tier
            ? `<strong class="num">${escapeHtml(formatGbp(tier.price))}</strong> · ${escapeHtml(tier.label)}`
            : '<span class="pill neg">No valid walk-up tier</span>'}
        </div>
      `;
    } else {
      quickestEl.innerHTML = `
        <div class="planner-card-head"><span class="pill accent">Quickest Arrival</span></div>
        <div class="planner-card-main">-</div>
        <div class="planner-card-sub">No matching departures found for the selected origins.</div>
      `;
    }
  }

  if (cheapestEl) {
    const c = ranked.cheapestValid;
    if (c && c.cheapestValidTier) {
      const tier = c.cheapestValidTier;
      const isSameAsQuickest = ranked.quickest && ranked.quickest.serviceId === c.serviceId;
      const savingText = ranked.tradeoff && ranked.tradeoff.saveGbp > 0
        ? `Save ${formatGbp(ranked.tradeoff.saveGbp)} vs quickest (+${ranked.tradeoff.extraMins} min later)`
        : isSameAsQuickest
          ? 'Also the quickest train'
          : 'Matches quickest fare';
      cheapestEl.innerHTML = `
        <div class="planner-card-head">
          <span class="pill pos">Cheapest Valid Ticket</span>
        </div>
        <div class="planner-card-main num">${escapeHtml(formatGbp(tier.price))} <small>${escapeHtml(tier.label)}</small></div>
        <div class="planner-card-sub">
          Next valid: <strong>${escapeHtml(c.std)}</strong> from <span class="crs-tag">${escapeHtml(c.originCrs)}</span> ${escapeHtml(c.originName)} (arr ${escapeHtml(c.estimatedArrival)})
        </div>
        <div class="planner-card-fare">
          <span class="pos">${escapeHtml(savingText)}</span>
        </div>
      `;
    } else {
      cheapestEl.innerHTML = `
        <div class="planner-card-head"><span class="pill pos">Cheapest Valid Ticket</span></div>
        <div class="planner-card-main">-</div>
        <div class="planner-card-sub">No valid ticket tiers available on listed services.</div>
      `;
    }
  }

  if (tbody) {
    if (!ranked.candidates || ranked.candidates.length === 0) {
      const note = 'No departures match this journey. Try another station or a different time.';
      tbody.innerHTML = `<tr><td colspan="6">${emptyStateHtml(note)}</td></tr>`;
      clearTrainPrices();
    } else {
      const groups = groupSameTrain(ranked.candidates);
      tbody.innerHTML = groups
        .map((group) => {
          // One row per physical train; other stations you could board it at are listed in the row.
          const svc = group.primary;
          const others = group.boardings.filter((b) => b !== svc);
          const isQuickest = Boolean(ranked.quickest) && group.boardings.some((b) => b.serviceId === ranked.quickest.serviceId);
          const isCheapest = Boolean(ranked.cheapestValid) && group.boardings.some((b) => b.serviceId === ranked.cheapestValid.serviceId);
          const alsoHtml = others.length
            ? `<ul class="planner-also-from" aria-label="Other stations this train calls at">
                ${others
                  .map((o) => {
                    const fare = o.cheapestValidTier ? ` · ${escapeHtml(formatGbp(o.cheapestValidTier.price))}` : '';
                    return `<li><span class="planner-also-label">also from</span> <span class="crs-tag">${escapeHtml(o.originCrs)}</span> <strong class="num">${escapeHtml(o.std)}</strong> <span class="planner-also-meta num">${num(o.journeyMinutes)} min${fare}</span></li>`;
                  })
                  .join('')}
              </ul>`
            : '';
          const rowClasses = [
            svc.isCancelled ? 'is-cancelled' : '',
            others.length ? 'has-same-train' : '',
            isQuickest ? 'is-quickest-row' : '',
            isCheapest ? 'is-cheapest-row' : '',
          ].filter(Boolean).join(' ');

          const badges = [
            isQuickest ? '<span class="pill accent">Quickest</span>' : '',
            isCheapest ? '<span class="pill pos">Cheapest</span>' : '',
          ].filter(Boolean).join(' ');

          let depStatusBadge = '<span class="pill pos">On time</span>';
          if (svc.isCancelled) {
            depStatusBadge = '<span class="pill neg">Cancelled</span>';
          } else if (svc.etd && !/^on time$/i.test(svc.etd)) {
            depStatusBadge = `<span class="pill warn">Exp ${escapeHtml(svc.etd)}</span>`;
          }

          const platText = svc.platform ? `Plat ${escapeHtml(svc.platform)}` : 'Plat TBC';
          const walkHtml = Number.isFinite(Number(svc.walkMinutes)) && Number(svc.walkMinutes) > 0
            ? `<div class="planner-sub-cell">+${num(svc.walkMinutes)} min walk</div>`
            : '';

          let fareCellHtml = '<span class="pill neg">No valid tier</span>';
          if (svc.isCancelled) {
            fareCellHtml = `<span class="pill neg">Service cancelled</span>${svc.cancelReason ? `<div class="planner-sub-cell">${escapeHtml(svc.cancelReason)}</div>` : ''}`;
          } else if (svc.cheapestValidTier) {
            const t = svc.cheapestValidTier;
            const restrictedPreview = (svc.tierEvaluations || []).find((ev) => !ev.valid && ev.price < t.price);
            const barNote = restrictedPreview
              ? `<div class="planner-sub-cell">${escapeHtml(restrictedPreview.restrictionCode)} barred (${escapeHtml(restrictedPreview.nextValidTime ? `from ${restrictedPreview.nextValidTime}` : 'peak')})</div>`
              : '';
            fareCellHtml = `
              <div class="planner-fare-line">
                <strong class="num">${escapeHtml(formatGbp(t.price))}</strong>
              </div>
              <div class="planner-sub-cell">${escapeHtml(t.label)}</div>
              ${barNote}
            `;
          }

          const d2dText = Number.isFinite(Number(svc.totalDoorToDoorMins)) && svc.totalDoorToDoorMins !== svc.journeyMinutes
            ? `<div class="planner-sub-cell num">${num(svc.totalDoorToDoorMins)} min total</div>`
            : '';

          return `
            <tr class="${rowClasses}">
              <td>
                <div class="planner-origin-cell">
                  <span class="crs-tag">${escapeHtml(svc.originCrs)}</span>
                  <span>${escapeHtml(svc.originName)}</span>
                </div>
                ${walkHtml}
                ${alsoHtml}
                ${badges ? `<div class="planner-row-badges">${badges}</div>` : ''}
              </td>
              <td data-label="Departs">
                <strong class="num">${escapeHtml(svc.std)}</strong>
                <div>${depStatusBadge}</div>
              </td>
              <td class="num" data-label="Arrives"><strong>${svc.isCancelled ? '-' : escapeHtml(svc.estimatedArrival)}</strong></td>
              <td class="n num" data-label="Journey">
                <strong>${svc.isCancelled || !Number.isFinite(Number(svc.journeyMinutes)) ? '-' : `${num(svc.journeyMinutes)} min`}</strong>
                ${d2dText}
              </td>
              <td data-label="Operator">
                <div>${escapeHtml(svc.operator)}</div>
                <div class="planner-sub-cell">${platText}</div>
              </td>
              <td class="planner-price-cell" data-label="Price" data-price-for="${escapeHtml(svc.serviceId)}">${fareCellHtml}</td>
            </tr>
            ${renderRouteRow(svc, { isLive, alsoBoard: others.map((o) => o.originCrs), expanded: plannerState.expandedRoutes.has(svc.serviceId) })}
          `;
        })
        .join('');
      fillTrainPrices(groups, ranked);
    }
  }

  if (noticesEl) {
    const rawNotices = [];
    for (const b of boards || []) {
      for (const msg of b.nrccMessages || []) {
        const clean = sanitizeNoticeText(msg);
        if (clean && !rawNotices.includes(clean)) rawNotices.push(clean);
      }
    }
    if (rawNotices.length > 0) {
      noticesEl.hidden = false;
      noticesEl.innerHTML = `
        <h3>National Rail service notices</h3>
        <ul class="planner-notice-list">
          ${rawNotices.map((txt) => `<li class="planner-notice-item">${escapeHtml(txt)}</li>`).join('')}
        </ul>
      `;
    } else {
      noticesEl.hidden = true;
      noticesEl.innerHTML = '';
    }
  }

  if (footerEl) {
    const lic = licence || PLANNER_LICENCE;
    const publisher = lic.publisher || RDM_STATIONS_META.publisher;
    const attribution = lic.attribution || 'Powered by National Rail via Rail Data Marketplace';
    const nonEndorsement = lic.nonEndorsement || RDM_STATIONS_META.nonEndorsement;
    const disclaimer = lic.disclaimer || RDM_STATIONS_META.disclaimer;
    const destInfo = getRdmStationInfo(ranked.destination);
    const destNote = destInfo ? `Destination info (${destInfo.crs}): ${destInfo.notes}` : '';

    footerEl.innerHTML = `
      <div class="planner-footer-stamp">
        <span>Updated <strong class="num">${escapeHtml(formatTimestamp(generatedAt || ranked.generatedAt))}</strong></span>
        ${destNote ? `<span>${escapeHtml(destNote)}</span>` : ''}
      </div>
      <p class="planner-licence-note">
        ${escapeHtml(attribution)} (Publisher: <strong>${escapeHtml(publisher)}</strong>).
        ${escapeHtml(nonEndorsement)} ${escapeHtml(disclaimer)}
      </p>
    `;
  }
}

async function renderMultiTerminusPanel({ quiet = false } = {}) {
  if (plannerState.tab !== 'going') {
    plannerState.stale = true;
    return;
  }
  plannerState.stale = false;
  if (plannerState.unavailable) {
    const which = plannerState.unavailable === 'to' ? plannerState.journey?.to : plannerState.journey?.from;
    clearTrainPrices();
    renderStatusBadge('neutral', 'No train times');
    const tbody = byId('planner-departures-tbody');
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="6">${emptyStateHtml(`We have no train times for ${String(which || 'that station').replace(/^NR:/, '')}. Try a nearby station.`)}</td></tr>`;
    }
    for (const id of ['planner-card-quickest', 'planner-card-cheapest', 'planner-tradeoff-banner']) {
      const el = byId(id);
      if (el) { el.innerHTML = ''; if (id === 'planner-tradeoff-banner') el.hidden = true; }
    }
    return;
  }
  const dest = plannerState.destination;
  const origins = plannerState.selectedOrigins.length
    ? plannerState.selectedOrigins
    : defaultSelectedOriginsFor(dest);
  const seq = ++plannerState.fetchSeq;

  if (plannerState.mode === 'live') {
    if (!quiet) renderMultiTerminusLoading();
    const liveRes = await fetchLiveMultiTerminus({ origins, destination: dest, rows: 8 });
    if (seq !== plannerState.fetchSeq) return;

    if (liveRes.ok && Array.isArray(liveRes.boards) && liveRes.boards.length > 0) {
      const ranked = rankMultiTerminusDepartures({
        origins,
        destination: dest,
        boards: dropDeparted(liveRes.boards, currentLocalHHMM()),
        departTime: null,
        dayType: plannerState.dayType,
        requiredSplitCrs: null,
      });
      renderMultiTerminusResults(ranked, {
        isLive: true,
        fallbackReason: null,
        boards: liveRes.boards,
        generatedAt: liveRes.generatedAt,
        licence: liveRes.licence,
      });
      return;
    }

    const fallbackTime = currentLocalHHMM();
    const schedBoards = buildScheduledBoards(dest, { origins, departTime: fallbackTime, horizonMinutes: 120 });
    let ranked = rankMultiTerminusDepartures({
      origins,
      destination: dest,
      boards: schedBoards,
      departTime: fallbackTime,
      dayType: plannerState.dayType,
      requiredSplitCrs: null,
    });
    if (!ranked.quickest) {
      ranked = rankMultiTerminusDepartures({
        origins,
        destination: dest,
        boards: schedBoards,
        departTime: null,
        dayType: plannerState.dayType,
        requiredSplitCrs: null,
      });
    }
    const reason = liveRes.mode === 'unconfigured'
      ? 'live feed unconfigured'
      : liveRes.mode === 'offline'
        ? 'offline'
        : 'live feed unavailable';
    renderMultiTerminusResults(ranked, {
      isLive: false,
      fallbackReason: reason,
      boards: schedBoards,
      generatedAt: ranked.generatedAt,
      licence: liveRes.licence || PLANNER_LICENCE,
    });
    return;
  }

  const departTime = plannerState.departTime || '09:00';
  const schedBoards = buildScheduledBoards(dest, { origins, departTime, horizonMinutes: 120 });
  const ranked = rankMultiTerminusDepartures({
    origins,
    destination: dest,
    boards: schedBoards,
    departTime,
    dayType: plannerState.dayType,
    requiredSplitCrs: null,
  });
  renderMultiTerminusResults(ranked, {
    isLive: false,
    fallbackReason: null,
    boards: schedBoards,
    generatedAt: ranked.generatedAt,
    licence: PLANNER_LICENCE,
  });
}

function bindEvents() {
  const chipsEl = byId('planner-origin-chips');
  if (chipsEl) {
    chipsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-origin-chip]');
      if (!btn) return;
      const crs = btn.dataset.originChip;
      const idx = plannerState.selectedOrigins.indexOf(crs);
      if (idx >= 0) {
        if (plannerState.selectedOrigins.length <= 1) return; // keep at least 1 active origin
        plannerState.selectedOrigins.splice(idx, 1);
      } else {
        if (plannerState.selectedOrigins.length >= MAX_ORIGINS) return;
        plannerState.selectedOrigins.push(crs);
      }
      renderOriginSelector();
      renderMultiTerminusPanel();
    });
  }

  const addEl = byId('planner-add-origin');
  if (addEl) {
    addEl.addEventListener('change', (e) => {
      const crs = String(e.target.value || '').trim().toUpperCase();
      e.target.value = '';
      if (!crs || crs === plannerState.destination) return;
      if (!plannerState.customOrigins.includes(crs) && !suggestedOriginsFor(plannerState.destination).includes(crs)) {
        plannerState.customOrigins.push(crs);
      }
      if (!plannerState.selectedOrigins.includes(crs) && plannerState.selectedOrigins.length < MAX_ORIGINS) {
        plannerState.selectedOrigins.push(crs);
      }
      renderOriginSelector();
      renderMultiTerminusPanel();
    });
  }

  const tbodyEl = byId('planner-departures-tbody');
  if (tbodyEl) {
    // 'toggle' does not bubble, so listen in the capture phase.
    tbodyEl.addEventListener(
      'toggle',
      (e) => {
        const el = e.target;
        if (!(el instanceof HTMLElement) || !el.matches('details[data-route-service]')) return;
        const id = el.dataset.routeService;
        if (el.open) plannerState.expandedRoutes.add(id);
        else plannerState.expandedRoutes.delete(id);
      },
      true
    );
  }

  const refreshBtn = byId('planner-refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      renderMultiTerminusPanel();
      renderNextFastestPanel();
    });
  }

  bindNextFastestEvents();
  bindTabEvents();
  startLiveRefresh();
}

/**
 * Apply the shared journey (From, To, When, options) to this view.
 * `journey.from` and `journey.to` are calculator station ids; they are mapped to station codes here.
 * The planner's own "Leave from" chips then add extra stations on top of From.
 */
export function applyJourney(journey, { rerender = true } = {}) {
  if (!journey) return;
  plannerState.journey = journey;
  const w = journey.when || { mode: 'now', iso: null };
  if (w.mode === 'depart' && w.iso) {
    plannerState.mode = 'scheduled';
    plannerState.departTime = w.iso.slice(11, 16);
    plannerState.travelDate = w.iso.slice(0, 10);
    const [y, mo, d] = w.iso.slice(0, 10).split('-').map(Number);
    const dow = new Date(y, mo - 1, d).getDay();
    plannerState.dayType = dow === 0 || dow === 6 ? 'weekend' : 'weekday';
  } else {
    plannerState.mode = 'live';
    plannerState.travelDate = undefined;
  }

  const toCrs = journey.to ? stationCrs(journey.to) : null;
  const fromCrs = journey.from ? stationCrs(journey.from) : null;
  plannerState.unavailable = '';
  if (journey.to && !toCrs) plannerState.unavailable = 'to';
  else if (journey.from && !fromCrs) plannerState.unavailable = 'from';

  const prevFrom = plannerState.fromCrs;
  let destChanged = false;
  if (toCrs && toCrs !== plannerState.destination) {
    plannerState.destination = toCrs;
    plannerState.expandedRoutes.clear();
    resetOriginsForDestination(toCrs);
    destChanged = true;
  }
  const dest = plannerState.destination;
  if (fromCrs && fromCrs !== dest) {
    if (fromCrs !== prevFrom || destChanged) {
      plannerState.selectedOrigins = [fromCrs];
      plannerState.customOrigins = [fromCrs];
    } else if (!plannerState.selectedOrigins.includes(fromCrs)) {
      plannerState.selectedOrigins = [fromCrs, ...plannerState.selectedOrigins].slice(0, MAX_ORIGINS);
    }
    plannerState.fromCrs = fromCrs;
  } else {
    if (prevFrom && !fromCrs) resetOriginsForDestination(dest);
    plannerState.fromCrs = null;
  }

  if (rerender && plannerState.initialized) {
    syncControlsFromState();
    renderMultiTerminusPanel();
    renderNextFastestPanel();
  }
}

export function applyPlannerParams(rawParams) {
  if (!rawParams) return;
  const get = (k) => (typeof rawParams.get === 'function' ? rawParams.get(k) : rawParams[k]);
  const toCrs = String(get('to') || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(toCrs)) {
    if (toCrs !== plannerState.destination) {
      plannerState.destination = toCrs;
      resetOriginsForDestination(toCrs);
    }
  }
  const boardParam = String(get('board') || '').trim().toLowerCase();
  const wantsBoard = boardParam === '1' || boardParam === 'true';
  const wantsNf = wantsBoard || normaliseTab(get('tab')) === 'nf';
  const originsRaw = String(get('origins') || '').trim();
  if (originsRaw && wantsNf) {
    // The Next fastest board takes its own boarding stations (up to NF_MAX_ORIGINS).
    const parsedNf = originsRaw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((c) => /^[A-Z]{3}$/.test(c))
      .slice(0, NF_MAX_ORIGINS);
    if (parsedNf.length > 0) {
      nfState.origins = [...new Set(parsedNf)];
      nfState.expanded.clear();
    }
  } else if (originsRaw) {
    const parsed = originsRaw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((c) => /^[A-Z]{3}$/.test(c) && c !== plannerState.destination)
      .slice(0, MAX_ORIGINS);
    if (parsed.length > 0) {
      plannerState.selectedOrigins = [...new Set(parsed)];
      const suggested = suggestedOriginsFor(plannerState.destination);
      plannerState.customOrigins = plannerState.selectedOrigins.filter((c) => !suggested.includes(c));
    }
  }
  const mode = String(get('mode') || '').trim().toLowerCase();
  if (mode === 'live' || mode === 'scheduled') plannerState.mode = mode;
  const time = String(get('time') || '').trim();
  const okTime = validHHMM(time);
  if (okTime) plannerState.departTime = okTime;
  const rawDate = get('date');
  if (rawDate !== undefined && rawDate !== null && rawDate !== '') {
    const okDate = validIsoDate(rawDate);
    if (okDate) plannerState.travelDate = okDate;
  }
  const day = String(get('dayType') || get('day') || '').trim().toLowerCase();
  if (day === 'weekday' || day === 'weekend') plannerState.dayType = day;
  // A shared "Going to" link (?to=) opens that tab unless the link names one.
  const tab = wantsBoard ? 'nf' : normaliseTab(get('tab')) || (toCrs ? 'going' : '');
  if (tab) plannerState.tab = tab;
  // ?board=1 opens the live dashboard overlay (browsers need a tap before full screen).
  if (wantsBoard) nfState.pendingBoard = true;

  if (plannerState.initialized) {
    syncControlsFromState();
    applyTabUi();
    renderMultiTerminusPanel();
    renderNextFastestPanel();
    openPendingBoard();
  }
}

export function initPlannerView() {
  if (plannerState.initialized) return;
  const root = byId('view-planner');
  if (!root) return;
  syncControlsFromState();
  bindEvents();
  applyTabUi();
  plannerState.initialized = true;
}

export function renderPlannerView() {
  initPlannerView();
  syncControlsFromState();
  return Promise.all([renderMultiTerminusPanel(), renderNextFastestPanel()]).then(openPendingBoard);
}


// ==================== "Next fastest to" board ====================

function nfStationName(crs) {
  return (getRdmStationInfo(crs)?.name || stationNameFor(crs)).replace(/^London\s+/i, '');
}

function renderNextFastestControls() {
  const presetsEl = byId('nf-presets');
  if (presetsEl) {
    const key = nfState.origins.join(',');
    presetsEl.innerHTML = NF_PRESETS.map(
      (p) => `<button type="button" class="btn compact" data-nf-preset="${escapeHtml(p.origins.join(','))}" aria-pressed="${String(p.origins.join(',') === key)}">${escapeHtml(p.label)}</button>`
    ).join('');
  }
  const chipsEl = byId('nf-origin-chips');
  if (chipsEl) {
    chipsEl.innerHTML = nfState.origins
      .map(
        (crs) => `
        <button type="button" class="origin-chip" data-nf-remove="${escapeHtml(crs)}" aria-pressed="true" title="Remove ${escapeHtml(nfStationName(crs))}">
          <span class="origin-chip-crs">${escapeHtml(crs)}</span>
          <span class="origin-chip-name">${escapeHtml(nfStationName(crs))}</span>
          <span class="nf-chip-x" aria-hidden="true">×</span>
        </button>`
      )
      .join('');
  }
  const addEl = byId('nf-add-origin');
  if (addEl) {
    const chosen = new Set(nfState.origins);
    addEl.innerHTML = [
      '<option value="">+ Add a station (terminus or along the line)...</option>',
      ...allPatternStations()
        .filter((st) => !chosen.has(st.crs))
        .map((st) => `<option value="${escapeHtml(st.crs)}">${escapeHtml(st.name)} (${escapeHtml(st.crs)})</option>`),
    ].join('');
    addEl.disabled = nfState.origins.length >= NF_MAX_ORIGINS;
  }
  const filterEl = byId('nf-filter');
  if (filterEl && filterEl.value !== nfState.filter) filterEl.value = nfState.filter;
}

function renderNextFastestBoardHtml(result, { isLive }) {
  const boardEl = byId('nf-board');
  if (!boardEl) return;
  const q = nfState.filter.trim().toLowerCase();
  const rows = filterRows(result.rows, q);
  if (!rows.length) {
    boardEl.innerHTML = emptyStateHtml(result.rows.length ? 'No destinations match that search.' : 'No departures from these stations in the next two hours.');
    return;
  }
  const multi = nfState.origins.length > 1;
  const head = `
    <div class="nf-row nf-head" aria-hidden="true">
      <span>Destination</span><span>Time</span>${multi ? '<span>From</span>' : ''}<span>Plat</span><span>Operator</span><span>Arrives</span>
    </div>`;
  const body = rows
    .map((r) => {
      const svc = r.service;
      const diagram = routeDiagram(svc, { isLive });
      const open = nfState.expanded.has(r.destCrs);
      const late = r.etd && !/^on time$/i.test(r.etd) ? `<span class="nf-exp">Exp ${escapeHtml(r.etd)}</span>` : '';
      const summary = `
        <span class="nf-dest">${escapeHtml(r.destName)}</span>
        <span class="nf-time num">${escapeHtml(r.departure)}${late}</span>
        ${multi ? `<span class="nf-from"><span class="crs-tag">${escapeHtml(r.originCrs)}</span></span>` : ''}
        <span class="nf-plat num">${escapeHtml(r.platform || '-')}</span>
        <span class="nf-op">${escapeHtml(r.operator)}</span>
        <span class="nf-arr num">${escapeHtml(r.arrival)} <small>${num(r.journeyMinutes)} min</small></span>`;
      if (!diagram) return `<div class="nf-row nf-static">${summary}</div>`;
      return `
        <details class="nf-item" data-nf-dest="${escapeHtml(r.destCrs)}"${open ? ' open' : ''}>
          <summary class="nf-row">${summary}</summary>
          <div class="nf-detail">
            <div class="nf-detail-head">
              <span class="planner-route-summary">${diagram.summaryHtml}</span>
              ${diagram.posPill}
            </div>
            ${diagram.bodyHtml}
          </div>
        </details>`;
    })
    .join('');
  boardEl.innerHTML = `<div class="nf-board-inner${multi ? ' is-multi' : ''}">${head}${body}</div>`;
}

async function renderNextFastestPanel({ quiet = false } = {}) {
  if (!byId('nf-board')) return;
  if (plannerState.tab !== 'nf') {
    nfState.stale = true;
    return;
  }
  nfState.stale = false;
  renderNextFastestControls();
  const seq = ++nfState.fetchSeq;
  const badge = byId('nf-status-badge');
  const foot = byId('nf-foot');
  const origins = nfState.origins;
  if (!origins.length) {
    byId('nf-board').innerHTML = emptyStateHtml('Add at least one station to build the board.');
    return;
  }

  let result;
  let isLive = false;
  let liveBoards = null;
  let note = '';
  if (plannerState.mode === 'live') {
    if (badge && !quiet) { badge.className = 'pill neutral'; badge.textContent = 'Checking live boards...'; }
    // TICK-P11-05 (U4): shimmer rows until the first board arrives
    const boardEl = byId('nf-board');
    if (!quiet && boardEl && !boardEl.querySelector('.nf-board-inner')) boardEl.innerHTML = skeletonHtml(6, 'Loading departures');
    const live = await fetchLiveStationBoards({ origins, rows: 20 });
    if (seq !== nfState.fetchSeq) return;
    if (live.ok && live.boards?.length) {
      liveBoards = live.boards;
      nfState.lastOkMs = Date.now();
      result = buildLiveNextFastest(liveBoards);
      isLive = true;
      note = `Live Darwin departures (next 20 trains per station), updated ${currentLocalHHMM()} and refreshed every minute.`;
    } else {
      const t = currentLocalHHMM();
      result = buildNextFastestBoard({ boards: buildScheduledStationBoards(origins, { departTime: t }), departTime: t });
      note = `Live feed unavailable, so this is a timetable estimate from ${t}.`;
    }
  } else {
    const t = plannerState.departTime || '09:00';
    result = buildNextFastestBoard({ boards: buildScheduledStationBoards(origins, { departTime: t }), departTime: t });
    note = `Timetable estimate from ${t} (typical stopping patterns).`;
  }
  if (seq !== nfState.fetchSeq) return;
  nfState.lastResult = { result, isLive, liveBoards };
  if (badge) {
    badge.className = `pill ${isLive ? 'pos' : 'neutral'}`;
    badge.textContent = isLive ? 'Live departures' : 'Timetable estimate';
  }
  if (foot) {
    foot.textContent = `${note} ${result.rows.length} destinations. Earliest arrival wins; on a tie, the later departure. Tap a row for its calling points.`;
  }
  renderNextFastestBoardHtml(result, { isLive });
  refreshDashboard();
  syncNfUpdated();
}

// TICK-P11-05 (U3): "Updated 20 s ago" beside Refresh while the board is live
export function updatedAgoLabel(lastOkMs, nowMs) {
  if (!lastOkMs) return '';
  const sec = Math.max(0, Math.round((nowMs - lastOkMs) / 1000));
  if (sec < 10) return 'Updated just now';
  if (sec < 60) return `Updated ${Math.floor(sec / 5) * 5} s ago`;
  return `Updated ${Math.floor(sec / 60)} min ago`;
}

let nfUpdatedTimer = null;
function syncNfUpdated() {
  const el = byId('nf-updated');
  if (!el) return;
  const live = plannerState.mode === 'live' && nfState.lastResult?.isLive;
  el.hidden = !live;
  el.textContent = live ? updatedAgoLabel(nfState.lastOkMs, Date.now()) : '';
  if (live && !nfUpdatedTimer && typeof setInterval === 'function') {
    nfUpdatedTimer = setInterval(() => {
      if (plannerViewVisible() && plannerState.tab === 'nf') syncNfUpdated();
    }, 5000);
  }
}

function bindNextFastestEvents() {
  bindDashboardEvents();
  const refreshBtn = byId('nf-refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      refreshBtn.classList.add('is-spinning');
      try { await renderNextFastestPanel({ quiet: true }); } finally { refreshBtn.classList.remove('is-spinning'); }
    });
  }
  const presetsEl = byId('nf-presets');
  if (presetsEl) {
    presetsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-nf-preset]');
      if (!btn) return;
      nfState.origins = btn.dataset.nfPreset.split(',');
      nfState.expanded.clear();
      renderNextFastestPanel();
    });
  }
  const chipsEl = byId('nf-origin-chips');
  if (chipsEl) {
    chipsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-nf-remove]');
      if (!btn || nfState.origins.length <= 1) return;
      nfState.origins = nfState.origins.filter((c) => c !== btn.dataset.nfRemove);
      renderNextFastestPanel();
    });
  }
  const addEl = byId('nf-add-origin');
  if (addEl) {
    addEl.addEventListener('change', (e) => {
      const crs = String(e.target.value || '').toUpperCase();
      e.target.value = '';
      if (!crs || nfState.origins.includes(crs) || nfState.origins.length >= NF_MAX_ORIGINS) return;
      nfState.origins = [...nfState.origins, crs];
      renderNextFastestPanel();
    });
  }
  const filterEl = byId('nf-filter');
  if (filterEl) {
    filterEl.addEventListener('input', (e) => {
      nfState.filter = e.target.value || '';
      const last = nfState.lastResult;
      if (!last) return;
      // Live: rebuild against the clock so trains that left since the fetch drop out.
      const result = last.isLive && last.liveBoards ? buildLiveNextFastest(last.liveBoards) : last.result;
      renderNextFastestBoardHtml(result, { isLive: last.isLive });
    });
  }
  const boardEl = byId('nf-board');
  if (boardEl) {
    boardEl.addEventListener(
      'toggle',
      (e) => {
        const el = e.target;
        if (!(el instanceof HTMLElement) || !el.matches('details[data-nf-dest]')) return;
        if (el.open) nfState.expanded.add(el.dataset.nfDest);
        else nfState.expanded.delete(el.dataset.nfDest);
      },
      true
    );
  }
}
