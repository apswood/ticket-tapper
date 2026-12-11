import {
  FARES_META,
  RAILCARDS,
  TRAVEL_WINDOWS,
  LONDON_ZONES_OPTIONS,
  DAYS_OPTIONS,
  JOURNEY_TYPES,
  STATIONS,
  STATION_BY_NAME,
  JOURNEY_PRESETS,
} from './data.js';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  resolveStation,
  normalizeStationId,
} from './tfl-lookup.js';
import { initStationPickers } from './station-picker.js';
import { $, escapeHtml, announceStatus, syncSegmentedThumb, initDraggableSegmented, initScrollFades, initResponsiveTables, errorStateHtml } from './ui-utils.js';
import {
  cleanTflName,
  populateCalculatorControls,
  setCalculatorSearched,
  setStationSearchMode,
  refreshCorridorAndCharts,
  renderCalculatorChartOnly,
  renderCalculator,
  bindCalculatorInteractions,
} from './view-calculator.js';
import {
  populateSecondaryControls,
  renderBenchmark,
  renderFaresDb,
  renderStations,
  renderZonesLookup,
  loadAndRenderZonesView,
  renderAnomalies,
  bindSecondaryEvents,
} from './view-secondary.js';
// Next train (planner + departure board) and Cross-London load the first time they are opened,
// and are fetched in the background once the page is idle (TICK-P11-02).
const LAZY_VIEWS = {
  planner: () => import('./view-planner.js'),
  'cross-london': () => import('./view-cross-london.js'),
};
const lazyViewModules = new Map();
const lazyViewsReady = new Set();
function loadLazyView(name) {
  if (!lazyViewModules.has(name)) {
    const p = LAZY_VIEWS[name]().catch((err) => {
      lazyViewModules.delete(name);
      throw err;
    });
    lazyViewModules.set(name, p);
  }
  return lazyViewModules.get(name);
}
import { registerServiceWorker } from './sw-register.js';
import { addRecent, loadRecent, saveRecent, renderRecentChips } from './recent-searches.js';
import { parseInputValue } from './travel-date.js';

// ---------- Application State ----------
const DEFAULT_INPUT = {
  ...JOURNEY_PRESETS[0].input,
  fromTflName: null,
  toTflName: null,
  ticketFormat: 'all',
  avoidShortStart: false,
  stepFree: false,
  travelDate: null,
};
const SAVED_ROUTES_STORAGE_KEY = 'ticket-tapper-saved-routes:v1';
const LEGACY_SAVED_ROUTES_KEY = 'br-ticket-saved-routes:v1';
const THEME_STORAGE_KEY = 'ticket-tapper-theme';

function routeKey(input) {
  const base = [
    input.from, input.to, input.railcard, input.travelWindow, input.londonZones,
    input.daysLabel, input.journeyType, input.ticketFormat || 'all',
    input.avoidShortStart ? 'noss' : '', input.stepFree ? 'sf' : '', input.travelDate || '',
  ].join('|');
  const fn = cleanTflName(input.from, input.fromTflName);
  const tn = cleanTflName(input.to, input.toTflName);
  return fn || tn ? `${base}|${fn || ''}|${tn || ''}` : base;
}

function loadSavedRoutes() {
  try {
    const raw =
      window.localStorage.getItem(SAVED_ROUTES_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_SAVED_ROUTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.label === 'string' &&
          item.input &&
          typeof item.input.from === 'string' &&
          typeof item.input.to === 'string'
      )
      .map((item) => {
        const from = normalizeStationId(item.input.from);
        const to = normalizeStationId(item.input.to);
        if (from === item.input.from && to === item.input.to) return item;
        const input = { ...item.input, from, to };
        return {
          ...item,
          id: routeKey(input),
          label: item.label.replace(item.input.from, from).replace(item.input.to, to),
          input,
        };
      });
  } catch {
    return [];
  }
}

function persistSavedRoutes() {
  try {
    window.localStorage.setItem(SAVED_ROUTES_STORAGE_KEY, JSON.stringify(state.savedRoutes));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const state = {
  view: 'calculator',
  hasSearched: false,
  input: { ...DEFAULT_INPUT },
  savedRoutes: loadSavedRoutes(),
  chartMode: 'strategies',
  mkcBojFilter: 'all',
  faresFilter: {
    search: '',
    route: 'ALL',
    window: 'ALL',
    format: 'ALL',
    sortKey: 'effective',
    sortDir: 'asc',
  },
  stationsRoute: 'WCML',
  anomaliesCorridor: 'ALL',
  zonesLookup: {
    query: '',
    zoneGroup: 'ALL',
    line: 'ALL',
    limit: 50,
  },
};

// ---------- URL Hash / Query Serialization ----------
let lastHandledHash = window.location.hash;

async function readUrlState() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) {
    state.view = 'calculator';
    setCalculatorSearched(state, false);
    return;
  }
  const [viewPart, queryPart] = raw.split('?');
  if (Object.hasOwn(VIEW_TITLES, viewPart)) {
    state.view = viewPart;
  }
  if (!queryPart) {
    if (viewPart === 'calculator') setCalculatorSearched(state, false);
    return;
  }
  const params = new URLSearchParams(queryPart);
  if (viewPart === 'planner') {
    (await loadLazyView('planner')).applyPlannerParams(params);
    return;
  }
  if (viewPart === 'cross-london') {
    (await loadLazyView('cross-london')).applyCrossLondonParams(params);
    return;
  }
  const byCrs = (code) => STATIONS.find((s) => s.crs.toUpperCase() === String(code).toUpperCase())?.name;

  const from = params.get('from');
  const to = params.get('to');
  // TfL station names (fn/tn) need the zone feed too: boundary stations are priced on their real zones
  const needsTflZones =
    (typeof from === 'string' && from.startsWith('NR:')) ||
    (typeof to === 'string' && to.startsWith('NR:')) ||
    Boolean(params.get('fn') || params.get('tn'));
  if (needsTflZones && !isTflZonesLoaded()) {
    try {
      await ensureTflZonesLoaded();
    } catch {
      // Fall back to core stations if TfL dataset cannot be loaded
    }
  }

  const resolveParam = (val) => {
    if (!val) return null;
    const direct = resolveStation(val);
    if (direct) return direct.id || direct.name;
    return byCrs(val);
  };
  if (from) state.input.from = resolveParam(from) || state.input.from;
  if (to) state.input.to = resolveParam(to) || state.input.to;
  state.input.fromTflName = cleanTflName(state.input.from, params.get('fn'));
  state.input.toTflName = cleanTflName(state.input.to, params.get('tn'));
  if (params.get('rc') && RAILCARDS.some((r) => r.id === params.get('rc'))) state.input.railcard = params.get('rc');
  if (params.get('win') && TRAVEL_WINDOWS.some((w) => w.id === params.get('win'))) state.input.travelWindow = params.get('win');
  if (params.get('z') && LONDON_ZONES_OPTIONS.some((z) => z.id === params.get('z'))) state.input.londonZones = params.get('z');
  if (params.get('d') && DAYS_OPTIONS.some((d) => d.id === params.get('d'))) state.input.daysLabel = params.get('d');
  if (params.get('t') && JOURNEY_TYPES.some((t) => t.id === params.get('t'))) state.input.journeyType = params.get('t');
  const fmt = params.get('fmt');
  state.input.ticketFormat = ['all', 'digital', 'eticket', 'paper'].includes(fmt) ? fmt : params.get('dig') === '1' ? 'digital' : 'all';
  state.input.avoidShortStart = params.get('noss') === '1';
  state.input.stepFree = params.get('sf') === '1';
  state.input.travelDate = parseInputValue(params.get('dt')) ? params.get('dt') : null;
  setCalculatorSearched(state, true);
}

function buildCalculatorParams() {
  const encodeParam = (val) => {
    if (typeof val === 'string' && val.startsWith('NR:')) return val;
    return STATION_BY_NAME.get(val)?.crs || val;
  };
  const fromCrs = encodeParam(state.input.from);
  const toCrs = encodeParam(state.input.to);
  const fn = cleanTflName(state.input.from, state.input.fromTflName);
  const tn = cleanTflName(state.input.to, state.input.toTflName);
  return new URLSearchParams({
    from: fromCrs,
    to: toCrs,
    ...(fn ? { fn } : {}),
    ...(tn ? { tn } : {}),
    rc: state.input.railcard,
    win: state.input.travelWindow,
    z: state.input.londonZones,
    d: state.input.daysLabel,
    t: state.input.journeyType,
    ...(state.input.ticketFormat && state.input.ticketFormat !== 'all' ? { fmt: state.input.ticketFormat } : {}),
    ...(state.input.avoidShortStart ? { noss: '1' } : {}),
    ...(state.input.stepFree ? { sf: '1' } : {}),
    ...(state.input.travelDate ? { dt: state.input.travelDate } : {}),
  });
}

function buildCalculatorHash() {
  if (!state.hasSearched) return '#calculator';
  return `#calculator?${buildCalculatorParams().toString()}`;
}

function buildShareUrl() {
  const base = window.location.href.split('#')[0];
  return `${base}#calculator?${buildCalculatorParams().toString()}`;
}

function updateHash({ preserveQuery = false, push = false } = {}) {
  const target = state.view === 'calculator' ? buildCalculatorHash() : `#${state.view}`;
  const current = window.location.hash;
  if (preserveQuery && current.startsWith(`#${state.view}?`)) {
    lastHandledHash = current;
    return;
  }
  if (current !== target) {
    if (push) history.pushState(null, '', target);
    else history.replaceState(null, '', target);
    lastHandledHash = window.location.hash;
  }
}

// ---------- Saved Routes & Chrome ----------
function formatSavedRouteMeta(input) {
  const fromName = cleanTflName(input.from, input.fromTflName) || resolveStation(input.from)?.name || input.from;
  const toName = cleanTflName(input.to, input.toTflName) || resolveStation(input.to)?.name || input.to;
  const shortWindow = String(input.travelWindow || '').replace(/^Weekday\s+/, '');
  const shortRailcard = input.railcard === 'None' ? 'Adult' : String(input.railcard || '').replace('Railcard', 'RC');
  return { label: `${fromName} → ${toName}`, sub: `${input.daysLabel} · ${shortWindow} · ${shortRailcard}` };
}

function isCurrentRouteSaved() {
  const key = routeKey(state.input);
  return state.savedRoutes.some((r) => r.id === key);
}

function syncFavouriteButton() {
  const btn = $('btn-favourite');
  if (!btn) return;
  const saved = isCurrentRouteSaved();
  btn.setAttribute('aria-pressed', String(saved));
  const label = saved ? 'Remove from saved routes' : 'Save route to favourites';
  btn.setAttribute('aria-label', label);
  btn.setAttribute('title', label);
}

function syncSavedRouteUi() {
  const activeKey = routeKey(state.input);
  const list = $('preset-list');
  if (list) {
    list
      .querySelectorAll('button[data-saved-route]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.savedRoute === activeKey)));
    list
      .querySelectorAll('button[data-starter-preset]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.routeKey === activeKey)));
  }
  syncFavouriteButton();
}

function renderSavedRoutes() {
  const list = $('preset-list');
  if (!list) return;
  const activeKey = routeKey(state.input);
  if (state.savedRoutes.length === 0) {
    const starters = JOURNEY_PRESETS.slice(0, 3);
    list.innerHTML =
      `<p class="saved-routes-hint">Starter examples. Star any journey to save your own.</p>` +
      starters
        .map((p) => {
          const key = routeKey(p.input);
          return `
            <button type="button" class="preset-btn is-starter" data-starter-preset="${escapeHtml(p.id)}" data-route-key="${escapeHtml(
              key
            )}" aria-pressed="${String(key === activeKey)}">
              <span class="preset-title">${escapeHtml(p.label)}<span class="preset-badge">Example</span></span>
              <span class="preset-sub">${escapeHtml(p.sub)}</span>
            </button>
          `;
        })
        .join('');
    return;
  }
  list.innerHTML = state.savedRoutes
    .map(
      (r) => `
        <div class="saved-route-row">
          <button type="button" class="preset-btn" data-saved-route="${escapeHtml(r.id)}" aria-pressed="${String(
            r.id === activeKey
          )}">
            <span class="preset-title">${escapeHtml(r.label)}</span>
            <span class="preset-sub">${escapeHtml(r.sub)}</span>
          </button>
          <button type="button" class="saved-route-remove" data-remove-route="${escapeHtml(r.id)}" aria-label="Remove ${escapeHtml(
            r.label
          )}" title="Remove saved route">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/>
            </svg>
          </button>
        </div>
      `
    )
    .join('');
}

function populateChrome() {
  populateCalculatorControls();
  populateSecondaryControls();

  const mobileStamp = $('mobile-stamp');
  if (mobileStamp) mobileStamp.textContent = FARES_META.lastVerified;
  const sidebarStamp = $('sidebar-stamp');
  if (sidebarStamp) sidebarStamp.textContent = `BRFares & TfL ${FARES_META.tariffPeriod} · 659 stations`;

  renderSavedRoutes();
}

// ---------- View Switching ----------
const VIEW_TITLES = {
  calculator: 'Fare calculator',
  planner: 'Next train & termini',
  'cross-london': 'Cross-London routes',
  benchmark: 'MKC–EUS benchmark',
  fares: 'Fares database',
  stations: 'Stations and caps',
  anomalies: 'Fare anomalies',
  zones: 'TfL zone lookup',
  disclaimer: 'Disclaimer & licences',
};

const viewHandlers = new Map();

export function registerViewHandler(viewName, handler) {
  viewHandlers.set(viewName, handler);
}

// A lazy view's panel stays hidden until its module has loaded and bound its controls.
function lazyViewHandler(name, render) {
  return async () => {
    let mod;
    try {
      mod = await loadLazyView(name);
    } catch (err) {
      console.error(`Could not load the ${name} view`, err);
      const panel = document.querySelector(`[data-view-panel="${name}"]`);
      if (panel && state.view === name) {
        // D6: say so, with a Retry, rather than leave a page of controls that do nothing
        if (!panel.querySelector(':scope > .view-load-error')) {
          const box = document.createElement('div');
          box.className = 'view-load-error';
          box.innerHTML = errorStateHtml('Couldn’t load this page. Check your connection, then retry.');
          panel.prepend(box);
        }
        panel.hidden = false;
      }
      return undefined;
    }
    if (state.view !== name) return undefined;
    const result = render(mod);
    lazyViewsReady.add(name);
    const panel = document.querySelector(`[data-view-panel="${name}"]`);
    if (panel) panel.hidden = false;
    return result;
  };
}
registerViewHandler('planner', lazyViewHandler('planner', (m) => m.renderPlannerView()));
registerViewHandler('cross-london', lazyViewHandler('cross-london', (m) => m.renderCrossLondonView()));

// D6: every Retry button reloads the app, which also picks up a newer deploy
document.addEventListener('click', (e) => {
  if (e.target.closest?.('button[data-reload-app]')) window.location.reload();
});

function toggleMobileNav(open) {
  const sb = $('app-sidebar');
  const bd = $('sidebar-backdrop');
  const btn = $('menu-open');
  const canvas = document.querySelector('.canvas');
  const mobileBar = document.querySelector('header.mobile-bar');
  const wasOpen = sb ? sb.classList.contains('open') : false;
  if (sb) sb.classList.toggle('open', open);
  if (bd) bd.classList.toggle('open', open);
  if (btn) btn.setAttribute('aria-expanded', String(open));
  if (canvas) canvas.inert = Boolean(open);
  if (mobileBar) mobileBar.inert = Boolean(open);
  if (open && !wasOpen) {
    const target = $('menu-close') || sb?.querySelector('.nav-item');
    if (target && typeof target.focus === 'function') target.focus();
  } else if (!open && wasOpen) {
    if (btn && typeof btn.focus === 'function') btn.focus();
  }
}

// TICK-P11-06 (D3): a short cross-fade between pages where the browser supports View Transitions.
// Instant with reduced motion, in older browsers, or when the tab is hidden.
function withViewTransition(update) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (typeof document.startViewTransition !== 'function' || reduce || document.hidden) return update();
  let result;
  const vt = document.startViewTransition(() => {
    result = update();
    return Promise.resolve(result).catch(() => {});
  });
  // A newer transition skips this one; ready and finished then reject, which is expected
  vt.ready?.catch(() => {});
  vt.finished?.catch(() => {});
  return vt.updateCallbackDone.then(() => result, () => result);
}

export function switchView(viewName, closeDrawer = true, { preserveQuery = false, push = false } = {}) {
  state.view = viewName;
  updateHash({ preserveQuery, push });

  document.querySelectorAll('[data-view-panel]').forEach((panel) => {
    const name = panel.dataset.viewPanel;
    panel.hidden = name !== viewName || (Object.hasOwn(LAZY_VIEWS, name) && !lazyViewsReady.has(name));
  });

  document.querySelectorAll('.nav-item[data-view]').forEach((link) => {
    if (link.dataset.view === viewName) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  $('mobile-view-title').textContent = VIEW_TITLES[viewName] || 'Ticket Tapper Fares';

  if (closeDrawer) toggleMobileNav(false);

  const customHandler = viewHandlers.get(viewName);
  if (customHandler) return customHandler(state);
  if (viewName === 'calculator') renderCalculator(state, { onSyncSidebar: syncSavedRouteUi });
  else if (viewName === 'benchmark') renderBenchmark(state);
  else if (viewName === 'fares') renderFaresDb(state);
  else if (viewName === 'stations') renderStations(state);
  else if (viewName === 'anomalies') return renderAnomalies(state);
  else if (viewName === 'zones') return loadAndRenderZonesView(state);
  if (viewName === 'disclaimer') window.scrollTo(0, 0);
  // Hook point for additional views (e.g. 'planner' via registerViewHandler('planner', renderPlannerView))
}

function openCalculatorWithSearch(nextInput = null) {
  const crossView = state.view !== 'calculator';
  if (nextInput) state.input = nextInput;
  setCalculatorSearched(state, true);
  return switchView('calculator', true, { push: crossView });
}

function onCalculatorInputChange() {
  updateHash();
  renderCalculator(state, { onSyncSidebar: syncSavedRouteUi });
  rememberSearch();
}

// ---------- Recent searches (TICK-P11-05 U2) ----------
const storageOrNull = () => { try { return window.localStorage; } catch { return null; } };
let recentSearches = loadRecent(storageOrNull());

function selectedLabel(id) {
  const sel = $(id);
  return sel?.selectedOptions?.[0]?.textContent?.trim() || '';
}

function rememberSearch() {
  if (!state.hasSearched) return;
  const { from, to, travelWindow, railcard, fromTflName, toTflName } = state.input;
  const next = addRecent(recentSearches, {
    from,
    to,
    win: travelWindow,
    rc: railcard,
    fromLabel: fromTflName || selectedLabel('in-from') || from,
    toLabel: toTflName || selectedLabel('in-to') || to,
  });
  if (JSON.stringify(next) === JSON.stringify(recentSearches)) return;
  recentSearches = next;
  saveRecent(storageOrNull(), recentSearches);
  renderRecentChips($('calc-recent'), recentSearches);
}

// ---------- Results jump links (TICK-P11-05 U1) ----------
function syncJumpLinks() {
  const nav = $('calc-jump');
  if (!nav) return;
  nav.querySelectorAll('a[data-jump]').forEach((a) => {
    const target = $(a.dataset.jump);
    a.hidden = !target || target.hidden;
  });
}

function initJumpLinks() {
  const nav = $('calc-jump');
  if (!nav) return;
  nav.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-jump]');
    if (!a) return;
    e.preventDefault(); // the URL hash is the router's, not a page anchor
    const target = $(a.dataset.jump);
    if (!target) return;
    if (target.tagName === 'DETAILS') target.open = true;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    const focusEl = target.tagName === 'DETAILS' ? target.querySelector('summary') : target;
    if (focusEl && !focusEl.hasAttribute('tabindex') && focusEl.tagName !== 'SUMMARY') focusEl.setAttribute('tabindex', '-1');
    focusEl?.focus({ preventScroll: true });
  });
  if (typeof MutationObserver === 'function') {
    const mo = new MutationObserver(syncJumpLinks);
    for (const id of ['season-callout', 'rail-split', 'calc-kpis']) {
      const el = $(id);
      if (el) mo.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    }
  }
  syncJumpLinks();
}

// ---------- Event Listeners ----------
function bindEvents() {
  // Primary nav and any view-switching links (e.g. sidebar disclaimer, back-to-calculator)
  document.querySelectorAll('a[data-view], .nav-item[data-view]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      if (el.dataset.view === state.view) return switchView(el.dataset.view, true, { push: false });
      return withViewTransition(() => switchView(el.dataset.view, true, { push: true }));
    });
  });

  // Mobile nav drawer
  $('menu-open').addEventListener('click', () => {
    const isOpen = $('app-sidebar').classList.contains('open');
    toggleMobileNav(!isOpen);
  });
  $('menu-close').addEventListener('click', () => toggleMobileNav(false));
  const backdrop = $('sidebar-backdrop');
  if (backdrop) backdrop.addEventListener('click', () => toggleMobileNav(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('app-sidebar').classList.contains('open')) {
      toggleMobileNav(false);
    }
  });

  // Saved routes (localStorage-backed) & starter presets
  $('preset-list').addEventListener('click', async (e) => {
    const removeBtn = e.target.closest('button[data-remove-route]');
    if (removeBtn) {
      const id = removeBtn.dataset.removeRoute;
      const removed = state.savedRoutes.find((r) => r.id === id);
      state.savedRoutes = state.savedRoutes.filter((r) => r.id !== id);
      persistSavedRoutes();
      renderSavedRoutes();
      syncFavouriteButton();
      announceStatus(`Removed ${removed ? removed.label : 'route'} from saved routes.`);
      return;
    }
    const starterBtn = e.target.closest('button[data-starter-preset]');
    if (starterBtn) {
      const preset = JOURNEY_PRESETS.find((p) => p.id === starterBtn.dataset.starterPreset);
      if (!preset) return;
      openCalculatorWithSearch({ ...preset.input, fromTflName: null, toTflName: null });
      return;
    }
    const btn = e.target.closest('button[data-saved-route]');
    if (!btn) return;
    const saved = state.savedRoutes.find((r) => r.id === btn.dataset.savedRoute);
    if (!saved) return;
    const usesNr =
      (typeof saved.input.from === 'string' && saved.input.from.startsWith('NR:')) ||
      (typeof saved.input.to === 'string' && saved.input.to.startsWith('NR:')) ||
      Boolean(saved.input.fromTflName || saved.input.toTflName);
    if (usesNr && !isTflZonesLoaded()) {
      try {
        await ensureTflZonesLoaded();
      } catch {
        // Continue with available station data
      }
    }
    openCalculatorWithSearch({
      ...saved.input,
      fromTflName: cleanTflName(saved.input.from, saved.input.fromTflName),
      toTflName: cleanTflName(saved.input.to, saved.input.toTflName),
    });
  });

  // Calculator form inputs & actions
  for (const which of ['from', 'to']) {
    $(`in-${which}`).addEventListener('change', (e) => {
      state.input[which] = e.target.value;
      if (!e.target.selectedOptions?.[0]?.dataset?.dynamicTfl) {
        state.input[which === 'from' ? 'fromTflName' : 'toTflName'] = null;
      }
      onCalculatorInputChange();
    });
  }
  $('in-railcard').addEventListener('change', (e) => {
    state.input.railcard = e.target.value;
    onCalculatorInputChange();
  });
  $('in-window').addEventListener('change', (e) => {
    state.input.travelWindow = e.target.value;
    onCalculatorInputChange();
  });
  $('in-zones').addEventListener('change', (e) => {
    state.input.londonZones = e.target.value;
    onCalculatorInputChange();
  });
  const bindAdv = (id, fn) => {
    const el = $(id);
    if (el) {
      el.addEventListener('change', (e) => {
        fn(e.target.value);
        onCalculatorInputChange();
      });
    }
  };
  bindAdv('in-format', (v) => { state.input.ticketFormat = v; });
  bindAdv('in-short-start', (v) => { state.input.avoidShortStart = v === 'avoid'; });
  bindAdv('in-travel-date', (v) => { state.input.travelDate = parseInputValue(v) ? v : null; });
  bindAdv('in-step-free', (v) => { state.input.stepFree = v === 'step-free'; });

  const selectDaysBtn = (btn) => {
    if (state.input.daysLabel === btn.dataset.days) return;
    state.input.daysLabel = btn.dataset.days;
    onCalculatorInputChange();
  };
  $('in-days').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-days]');
    if (!btn) return;
    selectDaysBtn(btn);
  });
  initDraggableSegmented($('in-days'), selectDaysBtn);

  const selectTypeBtn = (btn) => {
    if (state.input.journeyType === btn.dataset.type) return;
    state.input.journeyType = btn.dataset.type;
    onCalculatorInputChange();
  };
  $('in-type').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-type]');
    if (!btn) return;
    selectTypeBtn(btn);
  });
  initDraggableSegmented($('in-type'), selectTypeBtn);

  $('btn-swap').addEventListener('click', () => {
    setStationSearchMode('from', false);
    setStationSearchMode('to', false);
    [state.input.from, state.input.to] = [state.input.to, state.input.from];
    const [fn, tn] = [state.input.toTflName, state.input.fromTflName];
    state.input.fromTflName = cleanTflName(state.input.from, fn);
    state.input.toTflName = cleanTflName(state.input.to, tn);
    onCalculatorInputChange();
  });

  $('btn-reset-inputs').addEventListener('click', () => {
    setStationSearchMode('from', false);
    setStationSearchMode('to', false);
    for (const id of ['strategies-panel', 'details-corridor-charts', 'details-rules-notes']) {
      const el = $(id);
      if (el) el.open = false;
    }
    state.input = { ...DEFAULT_INPUT };
    setCalculatorSearched(state, false);
    updateHash();
    renderCalculator(state, { onSyncSidebar: syncSavedRouteUi });
  });

  const submitCalculatorSearch = () => {
    setCalculatorSearched(state, true);
    updateHash();
    renderCalculator(state, { onSyncSidebar: syncSavedRouteUi });
    rememberSearch();
    announceStatus('Fare comparison updated.');
  };
  const calcSearchForm = $('calc-search-form');
  if (calcSearchForm) {
    calcSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitCalculatorSearch();
    });
  } else {
    const btnSearchFares = $('btn-search-fares');
    if (btnSearchFares) btnSearchFares.addEventListener('click', submitCalculatorSearch);
  }

  initJumpLinks();
  renderRecentChips($('calc-recent'), recentSearches);
  for (const calcQuickPicks of [$('calc-quick-picks'), $('calc-recent')].filter(Boolean)) {
    calcQuickPicks.addEventListener('click', (e) => {
      const chip = e.target.closest('button[data-quick-from]');
      if (!chip) return;
      const from = chip.dataset.quickFrom;
      const to = chip.dataset.quickTo;
      if (!from || !to) return;
      const opened = openCalculatorWithSearch({
        ...DEFAULT_INPUT,
        from,
        to,
        travelWindow: chip.dataset.quickWin || DEFAULT_INPUT.travelWindow,
        railcard: chip.dataset.quickRc || DEFAULT_INPUT.railcard,
        fromTflName: null,
        toTflName: null,
      });
      Promise.resolve(opened).then(rememberSearch, () => {});
      announceStatus(`Loaded ${from} to ${to}.`);
    });
  }

  const mvJump = document.querySelector('.mv-jump');
  if (mvJump) {
    mvJump.addEventListener('click', () => {
      const panel = $('strategies-panel');
      if (panel) panel.open = true;
    });
  }

  $('calc-special-banner').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-switch-tube]');
    if (!btn) return;
    const { switchWhich: which, switchTube: calcZone, switchTubeName: tubeName } = btn.dataset;
    if (which === 'from' || which === 'to') {
      state.input[which] = calcZone;
      state.input[which === 'from' ? 'fromTflName' : 'toTflName'] = cleanTflName(calcZone, tubeName);
      setStationSearchMode(which, false);
      onCalculatorInputChange();
    }
  });

  const selectChartModeBtn = (btn) => {
    if (state.chartMode === btn.dataset.chartMode) return;
    state.chartMode = btn.dataset.chartMode;
    $('chart-mode-toggle')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.chartMode === state.chartMode)));
    syncSegmentedThumb($('chart-mode-toggle'));
    renderCalculatorChartOnly(state);
  };
  $('chart-mode-toggle').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-chart-mode]');
    if (!btn) return;
    selectChartModeBtn(btn);
  });
  initDraggableSegmented($('chart-mode-toggle'), selectChartModeBtn);

  window.addEventListener('resize', () => {
    syncSegmentedThumb($('in-days'));
    syncSegmentedThumb($('in-type'));
    syncSegmentedThumb($('chart-mode-toggle'));
  });

  const detailsCorridorCharts = $('details-corridor-charts');
  if (detailsCorridorCharts) {
    detailsCorridorCharts.addEventListener('toggle', () => {
      if (!detailsCorridorCharts.open) return;
      requestAnimationFrame(() => {
        refreshCorridorAndCharts(state);
        syncSegmentedThumb($('chart-mode-toggle'));
      });
    });
  }

  const calcOptionsDisclosure = $('calc-options-disclosure');
  if (calcOptionsDisclosure) {
    calcOptionsDisclosure.addEventListener('toggle', () => {
      if (!calcOptionsDisclosure.open) return;
      requestAnimationFrame(() => {
        syncSegmentedThumb($('in-days'));
        syncSegmentedThumb($('in-type'));
      });
    });

    const narrowMq = window.matchMedia ? window.matchMedia('(max-width: 960px)') : null;
    if (narrowMq) {
      if (narrowMq.matches) calcOptionsDisclosure.open = false;
      const onViewportChange = (e) => {
        if (!e.matches) {
          calcOptionsDisclosure.open = true;
          requestAnimationFrame(() => {
            syncSegmentedThumb($('in-days'));
            syncSegmentedThumb($('in-type'));
          });
        }
      };
      if (narrowMq.addEventListener) narrowMq.addEventListener('change', onViewportChange);
      else if (narrowMq.addListener) narrowMq.addListener(onViewportChange);
    }
  }

  let copyFeedbackTimer = null;
  $('btn-copy-link').addEventListener('click', async () => {
    const url = buildShareUrl();
    const btn = $('btn-copy-link');
    const icoCopy = btn.querySelector('.ico-copy');
    const icoCheck = btn.querySelector('.ico-check');
    let feedbackLabel = 'Link copied';
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.location.hash = url.split('#')[1];
      feedbackLabel = 'URL updated';
    }
    if (icoCopy) icoCopy.hidden = true;
    if (icoCheck) icoCheck.hidden = false;
    btn.dataset.copied = 'true';
    btn.setAttribute('title', feedbackLabel);
    btn.setAttribute('aria-label', feedbackLabel);
    announceStatus(
      feedbackLabel === 'Link copied'
        ? 'Journey link copied to clipboard.'
        : 'Journey link updated in address bar.'
    );
    if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = setTimeout(() => {
      if (icoCopy) icoCopy.hidden = false;
      if (icoCheck) icoCheck.hidden = true;
      delete btn.dataset.copied;
      btn.setAttribute('title', 'Copy journey link');
      btn.setAttribute('aria-label', 'Copy journey link');
    }, 1800);
  });

  $('btn-favourite').addEventListener('click', () => {
    const id = routeKey(state.input);
    const existingIdx = state.savedRoutes.findIndex((r) => r.id === id);
    if (existingIdx >= 0) {
      const removed = state.savedRoutes[existingIdx];
      state.savedRoutes.splice(existingIdx, 1);
      announceStatus(`Removed ${removed.label} from saved routes.`);
    } else {
      const { label, sub } = formatSavedRouteMeta(state.input);
      state.savedRoutes.unshift({
        id,
        label,
        sub,
        input: { ...state.input },
      });
      announceStatus(`Saved ${label} to saved routes.`);
    }
    persistSavedRoutes();
    renderSavedRoutes();
    syncFavouriteButton();
  });

  bindCalculatorInteractions({
    state,
    onInputChange: onCalculatorInputChange,
    onOpenBenchmark: () => switchView('benchmark', true, { push: true }),
  });

  bindSecondaryEvents({
    state,
    onOpenInCalculator: (nextInput) => openCalculatorWithSearch(nextInput),
  });

  // Browser history & hash navigation
  const syncFromUrl = async () => {
    const current = window.location.hash;
    if (current === lastHandledHash) return;
    lastHandledHash = current;
    await readUrlState();
    switchView(state.view, true, { preserveQuery: true, push: false });
  };
  window.addEventListener('popstate', syncFromUrl);
  window.addEventListener('hashchange', syncFromUrl);
}

// ---------- Colour Mode Toggle (Midsummer / Night Service) ----------
function initThemeToggle() {
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const effectiveTheme = () => {
    const t = document.documentElement.dataset.theme;
    if (t === 'light' || t === 'dark') return t;
    return mq && mq.matches ? 'dark' : 'light';
  };

  const syncThemeButtons = () => {
    const isDark = effectiveTheme() === 'dark';
    const nextAction = isDark ? 'Switch to Day service (light mode)' : 'Switch to Night service (dark mode)';
    const labelText = isDark ? 'Day service' : 'Night service';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', nextAction);
      btn.setAttribute('title', nextAction);
      const sun = btn.querySelector('.ico-sun');
      const moon = btn.querySelector('.ico-moon');
      if (sun) sun.hidden = !isDark;
      if (moon) moon.hidden = isDark;
      const lbl = btn.querySelector('.theme-toggle-label');
      if (lbl) lbl.textContent = labelText;
    });
  };

  const refreshActiveCharts = () => {
    if (state.view === 'calculator') renderCalculator(state, { onSyncSidebar: syncSavedRouteUi });
    else if (state.view === 'stations') renderStations(state);
    else if (state.view === 'zones') renderZonesLookup(state);
  };

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      syncThemeButtons();
      refreshActiveCharts();
    });
  });

  if (mq && mq.addEventListener) {
    mq.addEventListener('change', () => {
      if (!document.documentElement.dataset.theme) {
        syncThemeButtons();
        refreshActiveCharts();
      }
    });
  }

  syncThemeButtons();
}

// ---------- Boot ----------
registerServiceWorker();
populateChrome();
initThemeToggle();
initScrollFades();
initResponsiveTables(document, '.anomalies-table, .card-table');
initStationPickers(document);
bindEvents();
(async () => {
  await readUrlState();
  switchView(state.view, false, { preserveQuery: true });
  // Warm the on-demand views once the first page has loaded, so opening them later is instant
  const warm = () => Object.keys(LAZY_VIEWS).forEach((name) => loadLazyView(name).catch(() => {}));
  const idle = () => (window.requestIdleCallback ? window.requestIdleCallback(warm, { timeout: 4000 }) : setTimeout(warm, 1500));
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
})();
