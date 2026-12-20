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
  DEFAULT_MAX_WALK_MIN,
  clampWalkMinutes,
} from './data.js';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  validateTflName,
  getTflStations,
  resolveStation,
  normalizeStationId,
} from './tfl-lookup.js';
import { initStationPickers } from './station-picker.js';
import { $, escapeHtml, announceStatus, syncSegmentedThumb, initDraggableSegmented, initScrollFades, initResponsiveTables, errorStateHtml, toggleMobileNav, bindMobileNav } from './ui-utils.js';
import {
  cleanTflName,
  resolveEffectiveWindow,
  populateCalculatorControls,
  setCalculatorSearched,
  refreshCorridorAndCharts,
  renderCalculatorChartOnly,
  renderCalculator,
  syncCalculatorInputs,
  syncJourneyHead,
  bindCalculatorInteractions,
} from './view-calculator.js';
// Next train (planner + departure board), Cross-London, and secondary views load on demand
// and are fetched in the background once the page is idle (TICK-P11-02 / TICK-P13-12).
const LAZY_VIEWS = {
  planner: () => import('./view-planner.js'),
  'cross-london': () => import('./view-cross-london.js'),
  benchmark: () => loadSecondaryModule(),
  fares: () => loadSecondaryModule(),
  stations: () => loadSecondaryModule(),
  anomalies: () => loadSecondaryModule(),
  zones: () => loadSecondaryModule(),
};
let secondaryModulePromise = null;
let secondaryModule = null;
let secondaryInitialized = false;
function loadSecondaryModule() {
  if (!secondaryModulePromise) {
    secondaryModulePromise = import('./view-secondary.js')
      .then((mod) => {
        secondaryModule = mod;
        return mod;
      })
      .catch((err) => {
        secondaryModulePromise = null;
        throw err;
      });
  }
  return secondaryModulePromise;
}
function ensureSecondaryInitialized(mod) {
  if (secondaryInitialized) return;
  secondaryInitialized = true;
  mod.populateSecondaryControls();
  mod.bindSecondaryEvents({
    state,
    onOpenInCalculator: (nextInput) => openCalculatorWithSearch(nextInput),
  });
}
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
import {
  activeOptions,
  createJourney,
  fromUrl as journeyFromUrl,
  toUrl as journeyToUrl,
  fromCalculatorInput,
  toCalculatorInput,
  resetOptions,
  loadOptions,
  saveOptions,
  ownedKeys as journeyOwnedKeys,
} from './journey-state.js';
import { addRecent, loadRecent, saveRecent, renderRecentChips } from './recent-searches.js';
import { parseInputValue, toInputValue } from './travel-date.js';

// ---------- Application State ----------
const DEFAULT_INPUT = {
  from: '',
  to: '',
  railcard: 'None',
  travelWindow: 'Now',
  londonZones: 'None (Terminus only)',
  daysLabel: '1 day',
  journeyType: 'Return (Same Day)',
  fromTflName: null,
  toTflName: null,
  ticketFormat: 'all',
  avoidShortStart: false,
  stepFree: false,
  travelMode: 'p2p',
  travelDate: null,
  maxWalkMin: DEFAULT_MAX_WALK_MIN,
  optimise: 'cheapest',
  splitsAllow: true,
  maxTickets: 3,
  buses: false,
  valueOfTimePerHour: 0,
  maxChanges: null,
};
const SAVED_ROUTES_STORAGE_KEY = 'ticket-tapper-saved-routes:v1';
const LEGACY_SAVED_ROUTES_KEY = 'br-ticket-saved-routes:v1';
const MAX_WALK_STORAGE_KEY = 'ticket-tapper-max-walk-min';
const THEME_STORAGE_KEY = 'ticket-tapper-theme';
const MAX_SAVED_ROUTES = 20;
const MAX_FIELD_LEN = 80;
const CTRL_RE = /[\u0000-\u001f\u007f]/;
const ALLOWED_RC = new Set(RAILCARDS.map((r) => r.id));
const ALLOWED_WIN = new Set(['Now', ...TRAVEL_WINDOWS.map((w) => w.id)]);
const ALLOWED_ZONES = new Set(LONDON_ZONES_OPTIONS.map((z) => z.id));
const ALLOWED_DAYS = new Set(DAYS_OPTIONS.map((d) => d.id));
const ALLOWED_TYPES = new Set(JOURNEY_TYPES.map((t) => t.id));
const ALLOWED_FMT = new Set(['all', 'digital', 'eticket', 'paper']);

const cleanStr = (v, max = MAX_FIELD_LEN) => {
  if (typeof v !== 'string' || !v.length || v.length > max || CTRL_RE.test(v)) return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
};

function loadMaxWalkMin() {
  try {
    return clampWalkMinutes(window.localStorage.getItem(MAX_WALK_STORAGE_KEY), DEFAULT_MAX_WALK_MIN);
  } catch {
    return DEFAULT_MAX_WALK_MIN;
  }
}

function persistMaxWalkMin(val) {
  try {
    window.localStorage.setItem(MAX_WALK_STORAGE_KEY, String(clampWalkMinutes(val, DEFAULT_MAX_WALK_MIN)));
  } catch {
    // Ignore storage errors
  }
}

function routeKey(input) {
  const w = clampWalkMinutes(input.maxWalkMin, DEFAULT_MAX_WALK_MIN);
  const base = [
    input.from, input.to, input.railcard, input.travelWindow, input.londonZones,
    input.daysLabel, input.journeyType, input.ticketFormat || 'all',
    input.avoidShortStart ? 'noss' : '', input.stepFree ? 'sf' : '', input.travelDate || '',
    ...(w !== DEFAULT_MAX_WALK_MIN ? [`w=${w}`] : []),
  ].join('|');
  const fn = cleanTflName(input.from, input.fromTflName);
  const tn = cleanTflName(input.to, input.toTflName);
  return fn || tn ? `${base}|${fn || ''}|${tn || ''}` : base;
}

function sanitizeSavedInput(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fromRaw = cleanStr(raw.from);
  const toRaw = cleanStr(raw.to);
  if (!fromRaw || !toRaw) return null;
  const from = normalizeStationId(fromRaw);
  const to = normalizeStationId(toRaw);
  const isValidStationRef = (s) => STATION_BY_NAME.has(s) || (s.startsWith('NR:') && s.length > 3 && s.length <= MAX_FIELD_LEN);
  if (!isValidStationRef(from) || !isValidStationRef(to)) return null;
  return {
    from,
    to,
    fromTflName: cleanTflName(from, cleanStr(raw.fromTflName)),
    toTflName: cleanTflName(to, cleanStr(raw.toTflName)),
    railcard: ALLOWED_RC.has(raw.railcard) ? raw.railcard : DEFAULT_INPUT.railcard,
    travelWindow: ALLOWED_WIN.has(raw.travelWindow) ? raw.travelWindow : DEFAULT_INPUT.travelWindow,
    londonZones: ALLOWED_ZONES.has(raw.londonZones) ? raw.londonZones : DEFAULT_INPUT.londonZones,
    daysLabel: ALLOWED_DAYS.has(raw.daysLabel) ? raw.daysLabel : DEFAULT_INPUT.daysLabel,
    journeyType: ALLOWED_TYPES.has(raw.journeyType) ? raw.journeyType : DEFAULT_INPUT.journeyType,
    ticketFormat: ALLOWED_FMT.has(raw.ticketFormat) ? raw.ticketFormat : 'all',
    avoidShortStart: raw.avoidShortStart === true,
    stepFree: raw.stepFree === true,
    travelDate: typeof raw.travelDate === 'string' && parseInputValue(raw.travelDate) ? raw.travelDate : null,
    maxWalkMin: clampWalkMinutes(raw.maxWalkMin, DEFAULT_MAX_WALK_MIN),
  };
}

function loadSavedRoutes() {
  try {
    const raw =
      window.localStorage.getItem(SAVED_ROUTES_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_SAVED_ROUTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out = [];
    const seen = new Set();
    for (const item of parsed) {
      if (out.length >= MAX_SAVED_ROUTES) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const input = sanitizeSavedInput(item.input);
      if (!input) continue;
      const id = routeKey(input);
      if (seen.has(id)) continue;
      seen.add(id);
      const { label, sub } = formatSavedRouteMeta(input);
      out.push({ id, label, sub, input });
    }
    return out;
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

// "More options" settings are remembered between visits (not the route or time).
const safeStorage = () => { try { return window.localStorage; } catch { return null; } };
const rememberedOptions = loadOptions(safeStorage());
function withRememberedOptions(input) {
  const o = rememberedOptions;
  if (!o) return input;
  return {
    ...input,
    railcard: ALLOWED_RC.has(o.railcard) ? o.railcard : input.railcard,
    optimise: o.optimise,
    splitsAllow: o.splits.allow,
    maxTickets: o.splits.maxTickets,
    buses: o.buses,
    valueOfTimePerHour: o.valueOfTimePerHour,
    travelMode: o.travelMode,
    stepFree: o.travelMode === 'stepfree',
    maxWalkMin: o.maxWalkMin,
    maxChanges: o.maxChanges,
    avoidShortStart: o.avoidShortStart,
  };
}

const state = {
  view: 'calculator',
  editingJourney: false, // the form is open again after a search
  hasSearched: false,
  input: withRememberedOptions({ ...DEFAULT_INPUT, maxWalkMin: loadMaxWalkMin() }),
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
    limit: 50,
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

// ---------- URL Path / Query Serialization (with legacy #hash support) ----------
const getUrlKey = () => `${window.location.pathname}${window.location.search}${window.location.hash}`;
let lastHandledUrl = getUrlKey();
let crossLondonUrlActive = false;
let pendingCrossLondonOpen = false;
let pendingCrossLondonParams = null;

function parseRouteLocation() {
  const hash = window.location.hash;
  if (hash && hash !== '#') {
    const raw = hash.replace(/^#/, '');
    const qIdx = raw.indexOf('?');
    return {
      viewPart: (qIdx >= 0 ? raw.slice(0, qIdx) : raw).replace(/^\/+|\/+$/g, '') || 'calculator',
      queryPart: qIdx >= 0 ? raw.slice(qIdx + 1) : '',
      fromHash: true,
    };
  }
  const pathPart = window.location.pathname.replace(/^\/+|\/+$/g, '');
  return {
    viewPart: pathPart || 'calculator',
    queryPart: window.location.search.replace(/^\?/, ''),
    fromHash: false,
  };
}

async function openCrossLondonTools(params = null, { scroll = false } = {}) {
  const details = $('calc-cross-london-tools');
  if (details) details.open = true;
  try {
    const mod = await loadLazyView('cross-london');
    if (params && params.toString()) mod.applyCrossLondonParams(params);
    mod.renderCrossLondonView();
    if (scroll && details) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      details.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  } catch (err) {
    console.error('Could not load cross-London tools', err);
  }
}

/** The shared journey for the planner, plus whether the calculator is set to a return. */
function plannerJourney() {
  return { ...fromCalculatorInput(state.input), isReturn: /return/i.test(String(state.input.journeyType || '')) };
}

async function readUrlState() {
  const { viewPart, queryPart } = parseRouteLocation();
  crossLondonUrlActive = false;
  pendingCrossLondonOpen = false;
  pendingCrossLondonParams = null;

  if (viewPart === 'cross-london') {
    state.view = 'calculator';
    crossLondonUrlActive = true;
    pendingCrossLondonOpen = true;
    pendingCrossLondonParams = queryPart ? new URLSearchParams(queryPart) : null;
    if (!state.input.from || !state.input.to) setCalculatorSearched(state, false);
    return;
  }

  if (Object.hasOwn(VIEW_TITLES, viewPart)) {
    state.view = viewPart;
  } else if (!queryPart) {
    state.view = 'calculator';
    setCalculatorSearched(state, false);
    return;
  }
  if (!queryPart) {
    if (viewPart === 'calculator') setCalculatorSearched(state, false);
    return;
  }
  if (viewPart !== 'calculator' && viewPart !== 'planner') return;
  const params = new URLSearchParams(queryPart);
  await applySharedParams(params);
  if (viewPart === 'planner') {
    const mod = await loadLazyView('planner');
    mod.applyJourney(plannerJourney(), { rerender: false });
    mod.applyPlannerParams(params);
  }
}

// One URL carries the whole journey for both views: From, To, When, Railcard and every option.
// A link with a query is the full state, so values it leaves out are the defaults.
async function applySharedParams(params) {
  const byCrs = (code) => STATIONS.find((s) => s.crs.toUpperCase() === String(code).toUpperCase())?.name;
  const from = cleanStr(params.get('from'));
  const to = cleanStr(params.get('to'));
  const rawFn = cleanStr(params.get('fn'));
  const rawTn = cleanStr(params.get('tn'));
  const needsTflZones =
    (Boolean(from) && from.startsWith('NR:')) ||
    (Boolean(to) && to.startsWith('NR:')) ||
    Boolean(rawFn || rawTn);
  if (needsTflZones && !isTflZonesLoaded()) {
    try {
      await ensureTflZonesLoaded();
      updateSidebarStamp();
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
  // Older planner links carry a time as mode=scheduled&time=HH:MM[&date=YYYY-MM-DD]
  const legacyTime = params.get('mode') === 'scheduled' && /^([01]\d|2[0-3]):[0-5]\d$/.test(params.get('time') || '') ? params.get('time') : null;
  const legacyDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : null;
  const shared = new URLSearchParams(params);
  if (legacyTime && !shared.has('dt')) {
    const d = legacyDate || toInputValue(new Date()).slice(0, 10);
    shared.set('dt', `${d}T${legacyTime}`);
  }
  const j = journeyFromUrl(shared);
  const next = toCalculatorInput(
    {
      ...j,
      from: resolveParam(from) || '',
      to: resolveParam(to) || '',
      railcard: ALLOWED_RC.has(j.railcard) ? j.railcard : DEFAULT_INPUT.railcard,
      travelPattern: ALLOWED_DAYS.has(j.travelPattern) ? j.travelPattern : DEFAULT_INPUT.daysLabel,
    },
    { ...DEFAULT_INPUT },
  );
  next.fromTflName = rawFn && isTflZonesLoaded() ? cleanTflName(next.from, validateTflName(rawFn)) : null;
  next.toTflName = rawTn && isTflZonesLoaded() ? cleanTflName(next.to, validateTflName(rawTn)) : null;
  if (ALLOWED_WIN.has(params.get('win'))) next.travelWindow = params.get('win');
  if (ALLOWED_ZONES.has(params.get('z'))) next.londonZones = params.get('z');
  if (ALLOWED_TYPES.has(params.get('t'))) next.journeyType = params.get('t');
  const fmt = params.get('fmt');
  next.ticketFormat = ALLOWED_FMT.has(fmt) ? fmt : params.get('dig') === '1' ? 'digital' : 'all';
  state.input = next;
  setCalculatorSearched(state, Boolean(next.from && next.to));
}

function buildCalculatorParams() {
  const encodeParam = (val) => {
    if (typeof val === 'string' && val.startsWith('NR:')) return val;
    return STATION_BY_NAME.get(val)?.crs || val;
  };
  // The journey half is shared with the Trains view and writes only non-default values.
  const params = journeyToUrl(fromCalculatorInput(state.input), { stationEncoder: encodeParam });
  const fn = cleanTflName(state.input.from, state.input.fromTflName);
  const tn = cleanTflName(state.input.to, state.input.toTflName);
  if (fn) params.set('fn', fn);
  if (tn) params.set('tn', tn);
  if (state.input.travelWindow && state.input.travelWindow !== DEFAULT_INPUT.travelWindow) params.set('win', state.input.travelWindow);
  if (state.input.londonZones !== DEFAULT_INPUT.londonZones) params.set('z', state.input.londonZones);
  if (state.input.journeyType !== DEFAULT_INPUT.journeyType) params.set('t', state.input.journeyType);
  if (state.input.ticketFormat && state.input.ticketFormat !== 'all') params.set('fmt', state.input.ticketFormat);
  return params;
}

function buildCalculatorPath() {
  if (!state.hasSearched) return '/';
  return `/calculator?${buildCalculatorParams().toString()}`;
}

// The Trains view's address carries the same journey, so switching tabs and sharing keep it.
function buildPlannerPath() {
  if (!state.input.from || !state.input.to) return '/planner';
  return `/planner?${buildCalculatorParams().toString()}`;
}

function buildShareUrl() {
  const view = state.view === 'planner' ? 'planner' : 'calculator';
  return `${window.location.origin}/${view}?${buildCalculatorParams().toString()}`;
}

function updateUrl({ preserveQuery = false, push = false } = {}) {
  const currentKey = getUrlKey();
  const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
  if (preserveQuery) {
    const matchesCurrent =
      (state.view === 'calculator' && (currentPath === '/' || currentPath === '/calculator' || currentPath === '/cross-london')) ||
      currentPath === `/${state.view}` ||
      (window.location.hash && window.location.hash.startsWith(`#${state.view}?`));
    if (matchesCurrent && (window.location.search || window.location.hash.includes('?'))) {
      lastHandledUrl = currentKey;
      return;
    }
    if (crossLondonUrlActive && state.view === 'calculator' && currentPath === '/cross-london') {
      lastHandledUrl = currentKey;
      return;
    }
  }
  const target = state.view === 'calculator'
    ? (crossLondonUrlActive && preserveQuery ? `${currentPath}${window.location.search}` : buildCalculatorPath())
    : state.view === 'planner'
      ? buildPlannerPath()
      : `/${state.view}`;
  if (currentKey !== target) {
    if (push) history.pushState(null, '', target);
    else history.replaceState(null, '', target);
    lastHandledUrl = getUrlKey();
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
    const starters = JOURNEY_PRESETS.filter(
      (p) => !(p.input?.from === 'TfL Zone 2/3' && p.input?.to === 'Hemel Hempstead') && !(p.input?.from === 'Hemel Hempstead' && p.input?.to === 'TfL Zone 2/3')
    ).slice(0, 3);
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

function updateSidebarStamp() {
  const sidebarStamp = $('sidebar-stamp');
  if (!sidebarStamp) return;
  const loaded = isTflZonesLoaded() ? getTflStations().length : 0;
  sidebarStamp.textContent = loaded > 0
    ? `BRFares & TfL ${FARES_META.tariffPeriod} · ${loaded} stations`
    : `BRFares & TfL ${FARES_META.tariffPeriod} · ${STATIONS.length} core stations`;
}

function populateChrome() {
  populateCalculatorControls();
  if (secondaryModule) ensureSecondaryInitialized(secondaryModule);

  const mobileStamp = $('mobile-stamp');
  if (mobileStamp) mobileStamp.textContent = FARES_META.lastVerified;
  updateSidebarStamp();

  renderSavedRoutes();
}

// ---------- View Switching ----------
const VIEW_TITLES = {
  calculator: 'Tickets',
  planner: 'Trains',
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
registerViewHandler('planner', lazyViewHandler('planner', (m) => {
  syncCalculatorInputs(state, { onSyncSidebar: syncSavedRouteUi });
  m.applyJourney(plannerJourney(), { rerender: false });
  return m.renderPlannerView();
}));
registerViewHandler('benchmark', lazyViewHandler('benchmark', (m) => { ensureSecondaryInitialized(m); return m.renderBenchmark(state); }));
registerViewHandler('fares', lazyViewHandler('fares', (m) => { ensureSecondaryInitialized(m); return m.renderFaresDb(state); }));
registerViewHandler('stations', lazyViewHandler('stations', (m) => { ensureSecondaryInitialized(m); return m.renderStations(state); }));
registerViewHandler('anomalies', lazyViewHandler('anomalies', (m) => { ensureSecondaryInitialized(m); return m.renderAnomalies(state); }));
registerViewHandler('zones', lazyViewHandler('zones', (m) => { ensureSecondaryInitialized(m); return m.loadAndRenderZonesView(state); }));

// D6: every Retry button reloads the app, which also picks up a newer deploy
document.addEventListener('click', (e) => {
  if (e.target.closest?.('button[data-reload-app]')) window.location.reload();
});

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
  if (viewName === 'cross-london') {
    viewName = 'calculator';
    crossLondonUrlActive = true;
    pendingCrossLondonOpen = true;
  }
  state.view = viewName;
  updateUrl({ preserveQuery, push });

  document.querySelectorAll('[data-view-panel], [data-view-panels]').forEach((panel) => {
    // The journey head is shared by the Tickets and Trains views, so it lists both.
    const shared = panel.dataset.viewPanels;
    if (shared) {
      panel.hidden = !shared.split(/\s+/).includes(viewName);
      return;
    }
    const name = panel.dataset.viewPanel;
    panel.hidden = name !== viewName || (Object.hasOwn(LAZY_VIEWS, name) && !lazyViewsReady.has(name));
  });
  syncJourneyHead(state);

  document.querySelectorAll('.nav-item[data-view]').forEach((link) => {
    if (link.dataset.view === viewName) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  $('mobile-view-title').textContent = VIEW_TITLES[viewName] || 'Ticket Tapper Fares';

  if (closeDrawer) toggleMobileNav(false);

  const customHandler = viewHandlers.get(viewName);
  if (customHandler) return customHandler(state);
  if (viewName === 'calculator') {
    renderCalculator(state, { onSyncSidebar: syncSavedRouteUi });
    if (pendingCrossLondonOpen) {
      const params = pendingCrossLondonParams;
      pendingCrossLondonOpen = false;
      pendingCrossLondonParams = null;
      return openCrossLondonTools(params, { scroll: true });
    }
  }
  if (viewName === 'disclaimer') window.scrollTo(0, 0);
  // Hook point for additional views (e.g. 'planner' via registerViewHandler('planner', renderPlannerView))
}

function openCalculatorWithSearch(nextInput = null) {
  const crossView = state.view !== 'calculator';
  crossLondonUrlActive = false;
  if (nextInput) state.input = { ...DEFAULT_INPUT, ...nextInput };
  setCalculatorSearched(state, true);
  return switchView('calculator', true, { push: crossView });
}

// The "More options" values of the current journey, to carry across a new search.
const OPTION_INPUT_KEYS = ['optimise', 'splitsAllow', 'maxTickets', 'buses', 'valueOfTimePerHour', 'travelMode', 'stepFree', 'maxWalkMin', 'maxChanges', 'avoidShortStart'];
function currentOptions() {
  return Object.fromEntries(OPTION_INPUT_KEYS.map((k) => [k, state.input[k]]));
}

// Re-render whichever view is showing from the shared journey.
function refreshActiveView() {
  if (state.view === 'planner') {
    syncCalculatorInputs(state, { onSyncSidebar: syncSavedRouteUi });
    return loadLazyView('planner')
      .then((m) => m.applyJourney(plannerJourney()))
      .catch((err) => console.error('Could not update the Trains view', err));
  }
  return renderCalculator(state, { onSyncSidebar: syncSavedRouteUi });
}

function onCalculatorInputChange() {
  crossLondonUrlActive = false;
  saveOptions(safeStorage(), fromCalculatorInput(state.input));
  updateUrl();
  refreshActiveView();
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
    fromTflName: cleanTflName(from, fromTflName) || undefined,
    toTflName: cleanTflName(to, toTflName) || undefined,
    win: resolveEffectiveWindow(ALLOWED_WIN.has(travelWindow) ? travelWindow : 'Now'),
    rc: ALLOWED_RC.has(railcard) ? railcard : DEFAULT_INPUT.railcard,
    fromLabel: fromTflName || selectedLabel('in-from') || from,
    toLabel: toTflName || selectedLabel('in-to') || to,
  });
  if (JSON.stringify(next) === JSON.stringify(recentSearches)) return;
  recentSearches = next;
  saveRecent(storageOrNull(), recentSearches);
  renderRecentChips($('calc-recent'), recentSearches);
  const rw = $('calc-recent-wrap');
  if (rw) rw.hidden = state.hasSearched || $('calc-recent').hidden;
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
    for (const id of ['season-callout', 'rail-split', 'calc-kpis', 'calc-route-options', 'calc-nearby-card']) {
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
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      crossLondonUrlActive = false;
      if (el.dataset.view === state.view) return switchView(el.dataset.view, true, { push: false });
      return withViewTransition(() => switchView(el.dataset.view, true, { push: true }));
    });
  });

  // Intercept same-origin contextual links (/planner?..., /cross-london?...) for instant SPA navigation
  document.addEventListener('click', async (e) => {
    const a = e.target.closest?.('a.calc-context-link');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const href = a.getAttribute('href') || '';
    if (!href.startsWith('/planner') && !href.startsWith('/cross-london') && !href.startsWith('#planner') && !href.startsWith('#cross-london')) return;
    e.preventDefault();
    const target = href.startsWith('#') ? `/${href.slice(1)}` : href;
    if (getUrlKey() !== target) {
      history.pushState(null, '', target);
      lastHandledUrl = getUrlKey();
    }
    await readUrlState();
    return withViewTransition(() => switchView(state.view, true, { preserveQuery: true, push: false }));
  });

  // Lazy-load the merged Cross-London route checker when expanded inside the calculator
  const crossTools = $('calc-cross-london-tools');
  if (crossTools) {
    crossTools.addEventListener('toggle', () => {
      if (!crossTools.open) return;
      loadLazyView('cross-london').then((mod) => mod.renderCrossLondonView()).catch((err) => {
        console.error('Could not load cross-London tools', err);
      });
    });
  }

  // Mobile nav drawer
  bindMobileNav();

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
        updateSidebarStamp();
      } catch {
        // Continue with available station data
      }
    }
    openCalculatorWithSearch({
      ...saved.input,
      fromTflName: isTflZonesLoaded() ? cleanTflName(saved.input.from, validateTflName(saved.input.fromTflName)) : null,
      toTflName: isTflZonesLoaded() ? cleanTflName(saved.input.to, validateTflName(saved.input.toTflName)) : null,
      maxWalkMin: clampWalkMinutes(saved.input.maxWalkMin, loadMaxWalkMin()),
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

  // ----- Journey: When, optimise, splits, buses, time value, changes -----
  const nextHalfHour = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
    return toInputValue(d);
  };
  $('in-when-mode')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-when]');
    if (!btn) return;
    if (btn.dataset.when === 'now') state.input.travelDate = null;
    else if (!state.input.travelDate) state.input.travelDate = nextHalfHour();
    onCalculatorInputChange();
    if (btn.dataset.when === 'depart') $('in-travel-date')?.focus();
  });
  // One tap changes the travel mode. Step-free follows it; My commute lists the saved routes.
  $('in-travel-mode')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn || state.input.travelMode === btn.dataset.mode) return;
    state.input.travelMode = btn.dataset.mode;
    state.input.stepFree = btn.dataset.mode === 'stepfree';
    onCalculatorInputChange();
    announceStatus(`Travel mode: ${btn.getAttribute('aria-label')}.`);
  });
  $('commute-routes')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-commute-route]');
    const saved = btn && state.savedRoutes.find((r) => r.id === btn.dataset.commuteRoute);
    if (!saved) return;
    openCalculatorWithSearch({ ...saved.input, ...currentOptions(), maxWalkMin: saved.input.maxWalkMin ?? state.input.maxWalkMin, travelMode: 'commute', stepFree: false });
  });
  $('btn-edit-journey')?.addEventListener('click', () => {
    state.editingJourney = true;
    syncJourneyHead(state);
    $('picker-from')?.querySelector('input')?.focus();
  });
  $('in-optimise')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-optimise]');
    if (!btn || state.input.optimise === btn.dataset.optimise) return;
    state.input.optimise = btn.dataset.optimise;
    onCalculatorInputChange();
  });
  $('in-splits-allow')?.addEventListener('change', (e) => {
    state.input.splitsAllow = e.target.checked;
    onCalculatorInputChange();
  });
  $('in-max-tickets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tickets]');
    if (!btn || !state.input.splitsAllow) return;
    state.input.maxTickets = Number(btn.dataset.tickets);
    onCalculatorInputChange();
  });
  $('in-buses')?.addEventListener('change', (e) => {
    state.input.buses = e.target.checked;
    onCalculatorInputChange();
  });
  $('in-vot')?.addEventListener('change', (e) => {
    state.input.valueOfTimePerHour = Number(e.target.value) || 0;
    onCalculatorInputChange();
  });
  $('in-max-changes')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-changes]');
    if (!btn) return;
    state.input.maxChanges = btn.dataset.changes === 'any' ? null : Number(btn.dataset.changes);
    onCalculatorInputChange();
  });
  // Reset to defaults: every option and ticket detail, keeping From, To and When.
  $('btn-reset-options')?.addEventListener('click', () => {
    const { from, to, fromTflName, toTflName, travelDate, travelMode, stepFree } = state.input;
    state.input = { ...DEFAULT_INPUT, from, to, fromTflName, toTflName, travelDate, travelMode, stepFree };
    persistMaxWalkMin(DEFAULT_MAX_WALK_MIN);
    onCalculatorInputChange();
    announceStatus('Options reset to defaults.');
  });
  // Removable chips for each active non-default option
  $('journey-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-clear-option]');
    if (!btn) return;
    const j = fromCalculatorInput(state.input);
    const hit = activeOptions(j).find((a) => a.id === btn.dataset.clearOption);
    if (!hit) return;
    state.input = toCalculatorInput(hit.clear(j), state.input);
    if (hit.id === 'walk') persistMaxWalkMin(DEFAULT_MAX_WALK_MIN);
    onCalculatorInputChange();
    announceStatus(`Removed ${hit.label}.`);
  });
  // Tickets | Trains: two views of the same journey
  const journeyTabs = document.querySelector('.journey-tabs-list');
  const goToJourneyView = (view) => {
    if (view === state.view) return;
    crossLondonUrlActive = false;
    state.editingJourney = false;
    if (state.input.from && state.input.to) setCalculatorSearched(state, true);
    return withViewTransition(() => switchView(view, true, { push: true }));
  };
  journeyTabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-journey-view]');
    if (btn) goToJourneyView(btn.dataset.journeyView);
  });
  journeyTabs?.addEventListener('keydown', (e) => {
    const order = ['calculator', 'planner'];
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') next = order[(order.indexOf(state.view) + 1) % 2];
    else if (e.key === 'Home') next = order[0];
    else if (e.key === 'End') next = order[1];
    if (!next) return;
    e.preventDefault();
    goToJourneyView(next);
    document.getElementById(next === 'planner' ? 'journey-tab-trains' : 'journey-tab-tickets')?.focus();
  });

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

  const selectWalkBtn = (btn) => {
    const next = clampWalkMinutes(btn.dataset.walk, DEFAULT_MAX_WALK_MIN);
    if (state.input.maxWalkMin === next) return;
    state.input.maxWalkMin = next;
    persistMaxWalkMin(next);
    onCalculatorInputChange();
    announceStatus(next === 0 ? 'Walking suggestions hidden.' : `Max walk time set to ${next} minutes.`);
  };
  const walkSeg = $('in-walk');
  if (walkSeg) {
    walkSeg.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-walk]');
      if (!btn) return;
      selectWalkBtn(btn);
    });
    initDraggableSegmented(walkSeg, selectWalkBtn);
  }

  let swapTimer = null;
  $('btn-swap').addEventListener('click', () => {
    const btn = $('btn-swap');
    btn.classList.toggle('swap-rotate');
    if (swapTimer) clearTimeout(swapTimer);
    swapTimer = setTimeout(() => btn.classList.remove('swap-rotate'), 180);
    [state.input.from, state.input.to] = [state.input.to, state.input.from];
    const [fn, tn] = [state.input.toTflName, state.input.fromTflName];
    state.input.fromTflName = cleanTflName(state.input.from, fn);
    state.input.toTflName = cleanTflName(state.input.to, tn);
    onCalculatorInputChange();
    announceStatus('Swapped From and To stations.');
  });

  $('btn-reset-inputs')?.addEventListener('click', () => {
    for (const id of ['strategies-panel', 'details-corridor-charts', 'details-rules-notes', 'calc-nearby-checked']) {
      const el = $(id);
      if (el) el.open = false;
    }
    state.input = { ...DEFAULT_INPUT };
    persistMaxWalkMin(DEFAULT_MAX_WALK_MIN);
    saveOptions(safeStorage(), fromCalculatorInput(state.input));
    crossLondonUrlActive = false;
    setCalculatorSearched(state, false);
    updateUrl();
    refreshActiveView();
  });

  const submitCalculatorSearch = () => {
    if (!state.input.from || !state.input.to) return;
    crossLondonUrlActive = false;
    state.editingJourney = false;
    setCalculatorSearched(state, true);
    updateUrl();
    refreshActiveView();
    rememberSearch();
    announceStatus(state.view === 'planner' ? 'Train times updated.' : 'Fare comparison updated.');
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
  const btnCompareJourney = $('btn-compare-journey');
  if (btnCompareJourney) {
    btnCompareJourney.addEventListener('click', async () => {
      if (!state.input.from || !state.input.to) return;
      submitCalculatorSearch();
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const scrollBehavior = reduce ? 'auto' : 'smooth';
      let matchedBoth = false;
      try {
        const mod = await loadLazyView('cross-london');
        const sync = mod.syncCrossLondonFromCalculator({
          ...state.input,
          travelWindow: resolveEffectiveWindow(state.input.travelWindow),
        });
        matchedBoth = Boolean(sync?.matchedBoth);
      } catch (err) {
        console.error('Could not load cross-London journey check', err);
      }
      if (matchedBoth) {
        const details = $('calc-cross-london-tools');
        if (details) {
          details.open = true;
          details.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
        }
        announceStatus('Comparing journey time and cost.');
      } else {
        const routeBox = $('calc-route-options');
        const target = routeBox && !routeBox.hidden ? routeBox : $('calc-kpis');
        target?.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
        announceStatus('Comparing journey time and cost.');
      }
    });
  }

  initJumpLinks();
  renderRecentChips($('calc-recent'), recentSearches);
  const recentWrapEl = $('calc-recent-wrap');
  if (recentWrapEl) recentWrapEl.hidden = state.hasSearched || $('calc-recent').hidden;
  for (const calcQuickPicks of [$('calc-quick-picks'), $('calc-recent')].filter(Boolean)) {
    calcQuickPicks.addEventListener('click', async (e) => {
      const chip = e.target.closest('button[data-quick-from]');
      if (!chip) return;
      const fromRaw = cleanStr(chip.dataset.quickFrom);
      const toRaw = cleanStr(chip.dataset.quickTo);
      const fnRaw = cleanStr(chip.dataset.quickFn);
      const tnRaw = cleanStr(chip.dataset.quickTn);
      if (!fromRaw || !toRaw) return;
      const needsTfl = fromRaw.startsWith('NR:') || toRaw.startsWith('NR:') || Boolean(fnRaw || tnRaw) || !STATION_BY_NAME.has(fromRaw) || !STATION_BY_NAME.has(toRaw);
      if (needsTfl && !isTflZonesLoaded()) {
        try {
          await ensureTflZonesLoaded();
          updateSidebarStamp();
        } catch {
          // Continue with core stations
        }
      }
      const fromRes = resolveStation(fromRaw);
      const toRes = resolveStation(toRaw);
      const from = fromRes ? (fromRes.id || fromRes.name) : (fnRaw && isTflZonesLoaded() && validateTflName(fnRaw) ? 'TfL Zone 1' : fromRaw);
      const to = toRes ? (toRes.id || toRes.name) : (tnRaw && isTflZonesLoaded() && validateTflName(tnRaw) ? 'TfL Zone 1' : toRaw);
      const fromTflName = fnRaw && isTflZonesLoaded() ? cleanTflName(from, validateTflName(fnRaw)) : null;
      const toTflName = tnRaw && isTflZonesLoaded() ? cleanTflName(to, validateTflName(tnRaw)) : null;
      // Map pure TfL station chips (e.g. Stratford -> Canary Wharf) via their real TfL zone if not a core STATIONS entry
      let mappedFrom = from;
      let mappedTo = to;
      if (!STATION_BY_NAME.has(mappedFrom) && !mappedFrom.startsWith('NR:') && fromTflName) {
        const hit = getTflStations().find((s) => s.name === fromTflName);
        if (hit?.zone) mappedFrom = `TfL Zone ${/^[12]\/2$/.test(hit.zone) ? '1' : hit.zone.replace(/\/.*$/, '')}`;
      }
      if (!STATION_BY_NAME.has(mappedTo) && !mappedTo.startsWith('NR:') && toTflName) {
        const hit = getTflStations().find((s) => s.name === toTflName);
        if (hit?.zone) mappedTo = `TfL Zone ${/^[12]\/2$/.test(hit.zone) ? '1' : hit.zone.replace(/\/.*$/, '')}`;
      }
      const opened = openCalculatorWithSearch({
        ...DEFAULT_INPUT,
        ...currentOptions(),
        from: mappedFrom,
        to: mappedTo,
        travelWindow: ALLOWED_WIN.has(chip.dataset.quickWin) ? chip.dataset.quickWin : DEFAULT_INPUT.travelWindow,
        railcard: ALLOWED_RC.has(chip.dataset.quickRc) ? chip.dataset.quickRc : DEFAULT_INPUT.railcard,
        fromTflName: cleanTflName(mappedFrom, fromTflName),
        toTflName: cleanTflName(mappedTo, toTflName),
      });
      Promise.resolve(opened).then(rememberSearch, () => {});
      announceStatus(`Loaded ${fromTflName || mappedFrom} to ${toTflName || mappedTo}.`);
    });
  }

  const mvJump = document.querySelector('.mv-jump');
  if (mvJump) {
    mvJump.addEventListener('click', () => {
      const panel = $('strategies-panel');
      if (panel) panel.open = true;
    });
  }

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
    syncSegmentedThumb($('in-walk'));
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
        syncSegmentedThumb($('in-walk'));
      });
    });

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
      const targetPath = url.startsWith(window.location.origin) ? url.slice(window.location.origin.length) : url;
      history.replaceState(null, '', targetPath);
      lastHandledUrl = getUrlKey();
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
    syncCalculatorInputs(state, { onSyncSidebar: syncSavedRouteUi });
  });

  bindCalculatorInteractions({
    state,
    onInputChange: onCalculatorInputChange,
    onOpenBenchmark: () => switchView('benchmark', true, { push: true }),
  });

  // Browser history & legacy hash navigation
  const syncFromUrl = async () => {
    const current = getUrlKey();
    if (current === lastHandledUrl) return;
    lastHandledUrl = current;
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
    else if (state.view === 'stations' && secondaryModule) secondaryModule.renderStations(state);
    else if (state.view === 'zones' && secondaryModule) secondaryModule.renderZonesLookup(state);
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
  // Warm lazy views and refresh the live TfL station count once idle
  const warm = () => {
    ensureTflZonesLoaded().then(updateSidebarStamp).catch(() => {});
    loadLazyView('planner').catch(() => {});
    loadLazyView('cross-london').catch(() => {});
    loadSecondaryModule().catch(() => {});
  };
  const idle = () => (window.requestIdleCallback ? window.requestIdleCallback(warm, { timeout: 4000 }) : setTimeout(warm, 1500));
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
})();
