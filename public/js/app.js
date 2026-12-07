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
  MKC_PRACTICAL_NOTES,
  buildMkcBaselines,
  buildMkcComparisons,
  ROUTE_META,
  MAIN_ROUTES,
  stationRoutes,
} from './data.js?v=6';
import { evaluateJourney, calcWeeklyCurve, calcEffectiveFare, formatGBP } from './engine.js?v=6';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  getTflStations,
  getTflFeedDate,
  searchTflStations,
  searchUnifiedStations,
  resolveStation,
  normalizeStationId,
  getAllTflLines,
  getZoneTariff,
  mapTflStationToCalculator,
  getZoneChartCounts,
  isSelectableNrStation,
} from './tfl-lookup.js?v=5';

// ---------- Application State ----------
const DEFAULT_INPUT = { ...JOURNEY_PRESETS[0].input, fromTflName: null, toTflName: null, ticketFormat: 'all', avoidShortStart: false, stepFree: false };
const SAVED_ROUTES_STORAGE_KEY = 'ticket-tapper-saved-routes:v1';
const LEGACY_SAVED_ROUTES_KEY = 'br-ticket-saved-routes:v1';
const THEME_STORAGE_KEY = 'ticket-tapper-theme';

const isTflZone = (v) => typeof v === 'string' && (v.startsWith('TfL Zone ') || STATION_BY_NAME.get(v)?.route === 'CROSS');
const cleanTflName = (v, n) => {
  const t = typeof n === 'string' ? n.trim() : '';
  return t && t !== v && isTflZone(v) ? t : null;
};

function routeKey(input) {
  const base = [
    input.from, input.to, input.railcard, input.travelWindow, input.londonZones,
    input.daysLabel, input.journeyType, input.ticketFormat || 'all',
    input.avoidShortStart ? 'noss' : '', input.stepFree ? 'sf' : '',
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
  zonesLookup: {
    query: '',
    zoneGroup: 'ALL',
    line: 'ALL',
    limit: 50,
  },
};

const $ = (id) => document.getElementById(id);

// Strategy ids (as strings) whose explanation row the user has expanded
const openStrategies = new Set();
let lastCalcResult = null;

// Colours come from the stylesheet tokens so charts and diagrams follow the design system.
const tok = (name, fallback) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

// Restart a CSS entrance animation (used when figures change after a recalculation).
function replay(el, cls = 'is-updated') {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function announceStatus(msg) {
  const el = $('sr-status');
  if (!el) return;
  el.textContent = '';
  requestAnimationFrame(() => {
    el.textContent = msg;
  });
}

// ---------- URL Hash / Query Serialization ----------
async function readUrlState() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return;
  const [viewPart, queryPart] = raw.split('?');
  if (['calculator', 'benchmark', 'fares', 'stations', 'anomalies', 'zones'].includes(viewPart)) {
    state.view = viewPart;
  }
  if (!queryPart) return;
  const params = new URLSearchParams(queryPart);
  const byCrs = (code) => STATIONS.find((s) => s.crs.toUpperCase() === String(code).toUpperCase())?.name;

  const from = params.get('from');
  const to = params.get('to');
  const needsTflZones =
    (typeof from === 'string' && from.startsWith('NR:')) ||
    (typeof to === 'string' && to.startsWith('NR:'));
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
  setSearched(true);
}

function buildShareUrl() {
  const encodeParam = (val) => {
    if (typeof val === 'string' && val.startsWith('NR:')) return val;
    return STATION_BY_NAME.get(val)?.crs || val;
  };
  const fromCrs = encodeParam(state.input.from);
  const toCrs = encodeParam(state.input.to);
  const fn = cleanTflName(state.input.from, state.input.fromTflName);
  const tn = cleanTflName(state.input.to, state.input.toTflName);
  const params = new URLSearchParams({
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
  });
  const base = window.location.href.split('#')[0];
  return `${base}#calculator?${params.toString()}`;
}

function updateHash() {
  const target = state.view === 'calculator' ? `#calculator` : `#${state.view}`;
  if (window.location.hash.split('?')[0] !== target) {
    history.replaceState(null, '', target);
  }
}

// ---------- Populate Static Controls ----------
let zonesControlsPopulated = false;

function populateZonesControlsOnce() {
  if (zonesControlsPopulated || !isTflZonesLoaded()) return;
  zonesControlsPopulated = true;
  const lineFilter = $('zones-line-filter');
  if (lineFilter) {
    const prev = lineFilter.value || 'ALL';
    lineFilter.innerHTML =
      '<option value="ALL">All lines</option>' +
      getAllTflLines()
        .map((l) => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`)
        .join('');
    lineFilter.value = prev;
  }
  const feedStamp = $('zones-feed-stamp');
  if (feedStamp) {
    const feedDate = getTflFeedDate();
    feedStamp.textContent = feedDate ? `TfL feed ${feedDate}` : 'TfL feed';
  }
}

function populateControls() {
  const groups = [
    { label: 'TfL Zones 1–6 (Tube / DLR / Overground / Elizabeth)', items: STATIONS.filter((s) => s.route === 'CROSS') },
    ...MAIN_ROUTES.map((r) => ({ label: ROUTE_META[r].long, items: STATIONS.filter((s) => s.route === r) })),
  ];

  const stationLabel = (s) => (s.route === 'CROSS' ? s.name : `${s.crs} · ${s.name}`);

  const stationOptionsHtml = groups
    .map(
      (g) =>
        `<optgroup label="${escapeHtml(g.label)}">${g.items
          .map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(stationLabel(s))}</option>`)
          .join('')}</optgroup>`
    )
    .join('');

  $('in-from').innerHTML = stationOptionsHtml;
  $('in-to').innerHTML = stationOptionsHtml;

  const rcOptions = RAILCARDS.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`).join('');
  $('in-railcard').innerHTML = rcOptions;
  $('fares-rc-sync').innerHTML = rcOptions;

  $('in-window').innerHTML = TRAVEL_WINDOWS.map(
    (w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.label)}</option>`
  ).join('');

  $('in-zones').innerHTML = LONDON_ZONES_OPTIONS.map(
    (z) => `<option value="${escapeHtml(z.id)}">${escapeHtml(z.label)}</option>`
  ).join('');

  $('in-days').innerHTML = DAYS_OPTIONS.map(
    (d) => `<button type="button" data-days="${escapeHtml(d.id)}" aria-pressed="false">${escapeHtml(d.short)}</button>`
  ).join('');

  $('in-type').innerHTML = JOURNEY_TYPES.map(
    (t) => `<button type="button" data-type="${escapeHtml(t.id)}" aria-pressed="false">${escapeHtml(t.short)}</button>`
  ).join('');

  const mobileStamp = $('mobile-stamp');
  if (mobileStamp) mobileStamp.textContent = FARES_META.lastVerified;
  const sidebarStamp = $('sidebar-stamp');
  if (sidebarStamp) sidebarStamp.textContent = `BRFares & TfL ${FARES_META.tariffPeriod} · 659 stations`;
  const faresSub = $('fares-sub');
  if (faresSub) {
    faresSub.textContent = `${FARES_META.fareCount} verified fares recalculated live for your selected railcard and travel window.`;
  }
  const faresCount = $('fares-count');
  if (faresCount) faresCount.textContent = `${FARES_META.fareCount} fares`;
  const stationsSub = $('stations-sub');
  if (stationsSub) {
    stationsSub.textContent = `${FARES_META.stationCount} stations across WCML, ECML, MML, BML, SWML, PDL, WRL and TfL Zones 1–6 with Oyster boundaries (Watford Junction, Potters Bar, Radlett, Gatwick Airport, Surbiton, Feltham) and Contactless boundaries (Bletchley, Hitchin, Harlington, Gatwick Airport, Surbiton, Virginia Water, Reading).`;
  }
  const stationsAllBtn = $('stations-all-btn');
  if (stationsAllBtn) stationsAllBtn.textContent = `All ${FARES_META.stationCount}`;

  renderSavedRoutes();
}

function syncSelectStationOption(selectEl, value, tflName = null) {
  selectEl.querySelectorAll('option[data-dynamic-nr], option[data-dynamic-tfl]').forEach((o) => o.remove());
  if (typeof value === 'string' && value.startsWith('NR:')) {
    const stn = resolveStation(value);
    if (stn) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.dataset.dynamicNr = 'true';
      opt.textContent = `${stn.crs} · ${stn.name} (NR · Z${stn.zone === '3/Trams fare zone' ? '3' : stn.zone})`;
      selectEl.prepend(opt);
    }
    return;
  }
  const tfl = cleanTflName(value, tflName);
  if (tfl) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.dataset.dynamicTfl = 'true';
    opt.textContent = `${tfl} · ${value}`;
    selectEl.prepend(opt);
  }
}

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

function syncInputsToDom() {
  syncSelectStationOption($('in-from'), state.input.from, state.input.fromTflName);
  syncSelectStationOption($('in-to'), state.input.to, state.input.toTflName);
  $('in-from').value = state.input.from;
  $('in-to').value = state.input.to;
  $('in-railcard').value = state.input.railcard;
  $('fares-rc-sync').value = state.input.railcard;
  $('in-window').value = state.input.travelWindow;
  $('in-zones').value = state.input.londonZones;
  const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
  setVal('in-format', state.input.ticketFormat || 'all');
  setVal('in-short-start', state.input.avoidShortStart ? 'avoid' : 'allow');
  setVal('in-step-free', state.input.stepFree ? 'step-free' : 'standard');
  const advPills = $('advanced-summary-pills');
  if (advPills) {
    const fm = state.input.ticketFormat || 'all';
    const tags = [
      fm !== 'all' && (fm === 'eticket' ? 'E-ticket only' : fm === 'paper' ? 'Paper only' : 'Digital / PAYG'),
      state.input.avoidShortStart && 'No short-start',
      state.input.stepFree && 'Step-free',
    ].filter(Boolean);
    advPills.innerHTML = tags.map((t) => `<span class="options-pill">${escapeHtml(t)}</span>`).join('');
  }

  $('in-days')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.days === state.input.daysLabel)));

  const daysBadge = $('days-value-badge');
  if (daysBadge) daysBadge.textContent = state.input.daysLabel;

  $('in-type')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.input.journeyType)));

  const faresTypeSync = $('fares-type-sync');
  if (faresTypeSync) {
    faresTypeSync
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.input.journeyType)));
  }

  syncSegmentedThumb($('in-days'));
  syncSegmentedThumb($('in-type'));
  syncSegmentedThumb($('chart-mode-toggle'));

  const activeKey = routeKey(state.input);
  $('preset-list')
    .querySelectorAll('button[data-saved-route]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.savedRoute === activeKey)));
  $('preset-list')
    .querySelectorAll('button[data-starter-preset]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.routeKey === activeKey)));

  syncFavouriteButton();
}

// ---------- Render Route Corridor SVG ----------
function renderCorridor(result) {
  const container = $('corridor-diagram');
  const { corridor, route, fromStn, toStn } = result;
  const stations = corridor.stations;

  const titleEl = $('corridor-title');
  const overhangLegend = $('legend-overhang');
  overhangLegend.hidden = !corridor.shortStartOverhang;

  if (route === 'MISMATCH') {
    titleEl.textContent = 'Route corridor (select stations on one line)';
    container.innerHTML = `<div class="empty-state">${escapeHtml(fromStn.crs)} and ${escapeHtml(toStn.crs)} are on different lines.</div>`;
    return;
  }

  if (route === 'CROSS') {
    titleEl.textContent =
      fromStn.isNr || toStn.isNr
        ? `London NR & TfL (${fromStn.crs} to ${toStn.crs})`
        : `TfL Zones (${fromStn.crs} to ${toStn.crs})`;
  } else {
    titleEl.textContent =
      corridor.route === 'TL'
        ? `Thameslink through route (${fromStn.crs} to ${toStn.crs})`
        : `${ROUTE_META[corridor.route]?.label || corridor.route} corridor (${fromStn.crs} to ${toStn.crs})`;
  }

  const n = stations.length;
  const w = Math.max(580, n * 58);
  const h = 78;
  const padX = 28;
  const trackY = 38;
  const xOf = (idx) => padX + (idx * (w - padX * 2)) / Math.max(1, n - 1);

  const idxOfOrder = (ord) => stations.findIndex((s) => s.order === ord);
  const stationKey = (s) => (s ? s.id || s.name : '');
  const fromKey = stationKey(fromStn);
  const toKey = stationKey(toStn);
  const idxOfStation = (stn) => {
    const key = stationKey(stn);
    const byId = stations.findIndex((s) => stationKey(s) === key);
    return byId >= 0 ? byId : idxOfOrder(stn.order);
  };
  const fromIdx = idxOfStation(fromStn);
  const toIdx = idxOfStation(toStn);
  const loIdx = fromIdx >= 0 && toIdx >= 0 ? Math.min(fromIdx, toIdx) : idxOfOrder(corridor.lowOrder);
  const hiIdx = fromIdx >= 0 && toIdx >= 0 ? Math.max(fromIdx, toIdx) : idxOfOrder(corridor.highOrder);
  const oysterIdx = corridor.oysterLastOrder == null ? -1 : idxOfOrder(corridor.oysterLastOrder);
  const contactlessIdx = corridor.contactlessLastOrder == null ? -1 : idxOfOrder(corridor.contactlessLastOrder);

  const parts = [];
  parts.push(
    `<svg class="corridor-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${escapeHtml(
      corridor.route
    )} station corridor from ${escapeHtml(stations[0].name)} to ${escapeHtml(stations[n - 1].name)}">`
  );

  // Base neutral track
  parts.push(
    `<line x1="${xOf(0)}" x2="${xOf(n - 1)}" y1="${trackY}" y2="${trackY}" class="cor-track"/>`
  );

  // Short-start overhang (dashed blue beyond user's outer stop)
  if (corridor.shortStartOverhang) {
    const ohStart = idxOfOrder(corridor.shortStartOverhang.fromOrder);
    const ohEnd = idxOfOrder(corridor.shortStartOverhang.toOrder);
    if (ohStart >= 0 && ohEnd >= 0) {
      parts.push(
        `<line x1="${xOf(ohStart)}" x2="${xOf(ohEnd)}" y1="${trackY}" y2="${trackY}" class="cor-overhang"/>`
      );
    }
  }

  // Active journey span in British Rail Blue
  if (loIdx >= 0 && hiIdx >= 0 && loIdx !== hiIdx) {
    parts.push(
      `<line class="cor-span" x1="${xOf(loIdx)}" x2="${xOf(hiIdx)}" y1="${trackY}" y2="${trackY}" style="--len:${Math.ceil(xOf(hiIdx) - xOf(loIdx))}"/>`
    );
  }

  // Oyster & Contactless boundary markers
  if (oysterIdx >= 0 && oysterIdx < n - 1) {
    const bx = (xOf(oysterIdx) + xOf(oysterIdx + 1)) / 2;
    parts.push(`<line x1="${bx}" x2="${bx}" y1="14" y2="54" class="cor-boundary"/>`);
    parts.push(
      `<text class="cor-boundary-label" x="${bx}" y="11" text-anchor="middle">${
        oysterIdx === contactlessIdx ? 'Oyster & Contactless limit' : 'Oyster limit'
      }</text>`
    );
  }
  if (contactlessIdx >= 0 && contactlessIdx < n - 1 && contactlessIdx !== oysterIdx) {
    const bx = (xOf(contactlessIdx) + xOf(contactlessIdx + 1)) / 2;
    parts.push(`<line x1="${bx}" x2="${bx}" y1="14" y2="54" class="cor-boundary"/>`);
    parts.push(
      `<text class="cor-boundary-label" x="${bx}" y="11" text-anchor="middle">Contactless limit</text>`
    );
  }

  // Station dots & CRS labels
  stations.forEach((s, i) => {
    const cx = xOf(i);
    const key = stationKey(s);
    const isEndpoint =
      (loIdx >= 0 && i === loIdx) ||
      (hiIdx >= 0 && i === hiIdx) ||
      key === fromKey ||
      key === toKey;
    const isBetween = loIdx >= 0 && hiIdx >= 0 && i > loIdx && i < hiIdx;
    const isOverhangEnd = corridor.shortStartOverhang && s.order === corridor.shortStartOverhang.toOrder;

    const r = isEndpoint ? 6 : isOverhangEnd ? 4.5 : 3.5;
    const stopClass = isEndpoint ? ' is-end' : isOverhangEnd ? ' is-overhang' : isBetween ? ' is-between' : '';
    const paygStatus = s.oysterValid
      ? 'Oyster & Contactless'
      : s.contactlessValid
        ? 'Contactless only'
        : 'Paper / e-ticket only';

    parts.push(
      `<g class="cor-stop cor-stop-btn${stopClass}" style="--i:${i}" tabindex="0" role="button" data-cor-station="${escapeHtml(
        key
      )}" aria-label="${escapeHtml(`${s.name} (${s.crs}), ${paygStatus}`)}"><title>${escapeHtml(s.name)} (${
        s.crs
      }) · ${paygStatus}</title>`
    );
    parts.push(`<circle cx="${cx}" cy="${trackY}" r="${r}"/>`);
    parts.push(
      `<text class="cor-crs" x="${cx}" y="63" text-anchor="middle">${escapeHtml(s.crs)}</text>`
    );
    parts.push(`</g>`);
  });

  parts.push('</svg>');
  container.innerHTML = parts.join('');
}

// ---------- Render Calculator Charts ----------
function renderCalcChart(result) {
  const stage = $('calc-chart-stage');
  const legendSlot = $('calc-chart-legend');
  const noteEl = $('calc-chart-note');
  const titleEl = $('chart-panel-title');

  legendSlot.innerHTML = '';

  if (result.walkingEgg || result.route === 'MISMATCH' || result.sameStation) {
    titleEl.textContent = 'Cost by strategy';
    stage.innerHTML = `<div class="empty-state">${
      result.walkingEgg
        ? 'No rail ticket required (£0.00 walking route).'
        : 'Select two different stations on the same corridor to plot strategy costs.'
    }</div>`;
    noteEl.textContent = '';
    return;
  }

  const gbpFmt = (v) => `£${Number(v).toFixed(2)}`;
  const gbpTick = (v) => (v % 1 === 0 ? `£${v}` : `£${v.toFixed(0)}`);

  if (state.chartMode === 'strategies') {
    titleEl.textContent = result.days > 1 ? `Weekly cost by strategy (${result.input.daysLabel})` : 'Daily cost by strategy';
    const valid = result.options.filter((o) => o.weekly != null);
    if (valid.length === 0) {
      stage.innerHTML = `<div class="empty-state">No fares in database for this station pair.</div>`;
      noteEl.textContent = '';
      return;
    }

    const barLabels = {
      direct: 'Direct',
      split: result.lowOrder === 0 ? 'Split' : 'Short-Start',
      travelcard: 'Travelcard',
      contactless: 'PAYG Cap',
    };
    const labels = valid.map((o) => barLabels[o.id] || o.shortLabel);
    const values = valid.map((o) => o.weekly);
    const winIdx = result.winner ? valid.findIndex((o) => o.id === result.winner.id) : 0;

    const annotations = [];
    if (winIdx >= 0) {
      annotations.push({
        at: winIdx,
        label: `Cheapest: ${gbpFmt(values[winIdx])}`,
        short: gbpFmt(values[winIdx]),
        colour: tok('--chart-1', '#1463c9'),
      });
    }

    const ref =
      result.outerStation.contactlessValid && result.days > 1 && result.outerStation.paygWeeklyCap <= Math.max(...values) * 1.25
        ? { value: result.outerStation.paygWeeklyCap, label: `Weekly cap ${gbpFmt(result.outerStation.paygWeeklyCap)}` }
        : null;

    window.Charts.bars(stage, {
      labels,
      values,
      highlight: winIdx,
      colour: tok('--chart-1', '#1463c9'),
      mutedColour: tok('--chart-muted', '#cbd5e1'),
      height: 212,
      format: gbpFmt,
      tickFormat: gbpTick,
      xAt: labels.map((_, i) => i),
      annotations,
      reference: ref,
    });

    noteEl.textContent =
      result.savingsVsDirect > 0
        ? `${result.winner.shortLabel} saves ${gbpFmt(result.savingsVsDirect)} vs Direct Rail (${result.input.daysLabel}).`
        : `${result.winner.shortLabel} is the lowest available cost for this journey.`;
  } else {
    titleEl.textContent = '1–5 days spend vs Contactless weekly cap';
    const curve = calcWeeklyCurve(result.input);
    if (curve.series.length === 0) {
      stage.innerHTML = `<div class="empty-state">Not enough pricing series to plot a 1–5 day weekly curve.</div>`;
      noteEl.textContent = '';
      return;
    }

    const ref = curve.capValue
      ? { value: curve.capValue, label: `Mon–Sun cap £${curve.capValue.toFixed(2)}` }
      : null;

    const lineSeries = curve.series.map((s, idx) => ({
      ...s,
      colour: idx === 0 ? tok('--chart-1', '#1463c9') : tok('--chart-2', '#64748b'),
    }));

    if (Array.isArray(curve.sevenDaySeries)) {
      lineSeries.push({
        name: '7-Day Season',
        values: curve.sevenDaySeries,
        colour: tok('--positive', '#137a4b'),
        dash: true,
      });
    }
    if (Array.isArray(curve.flexiWeekly)) {
      lineSeries.push({
        name: 'Flexi Season (8/28d)',
        values: curve.flexiWeekly,
        colour: tok('--chart-3', '#94a3b8'),
        dash: true,
      });
    }

    const activeX = Math.max(0, Math.min(curve.labels.length - 1, (result.days || 1) - 1));

    let crossover = null;
    if (curve.capValue != null && curve.series.length > 0) {
      const paygVals = curve.series[0].values || [];
      const capIdx = paygVals.findIndex(
        (v, i) => v != null && v >= curve.capValue - 0.005 && (i === 0 || paygVals[i - 1] < curve.capValue - 0.005)
      );
      if (capIdx >= 0) {
        crossover = {
          x: capIdx,
          y: curve.capValue,
          label: `Weekly cap hit (${curve.labels[capIdx]})`,
          short: `Cap ${curve.labels[capIdx]}`,
          colour: tok('--chart-1', '#1463c9'),
        };
      }
    }

    window.Charts.line(stage, {
      labels: curve.labels,
      series: lineSeries,
      height: 212,
      format: gbpFmt,
      tickFormat: gbpTick,
      reference: ref,
      legend: legendSlot,
      activeX,
      crossover,
    });

    noteEl.textContent = curve.capValue
      ? `Contactless caps automatically at £${curve.capValue.toFixed(2)} Mon–Sun (${result.outerStation.crs}); paper tickets scale linearly.`
      : `${result.outerStation.name} (${result.outerStation.crs}) is outside TfL Contactless; showing paper ticket scaling.`;
  }
}

// ---------- Render Calculator View ----------
function setSearched(val) {
  state.hasSearched = Boolean(val);
  const calcView = $('view-calculator');
  if (calcView) calcView.dataset.searched = String(state.hasSearched);
  const titleActions = $('calc-title-actions');
  if (titleActions) titleActions.hidden = !state.hasSearched;
  const resultsRegion = $('search-results-region');
  if (resultsRegion) resultsRegion.hidden = !state.hasSearched;
  if (state.hasSearched) {
    renderCalculator();
    requestAnimationFrame(() => {
      syncSegmentedThumb($('in-days'));
      syncSegmentedThumb($('in-type'));
    });
  }
}

function renderCalculator() {
  syncInputsToDom();
  const res = evaluateJourney(state.input);
  lastCalcResult = res;

  // Verify link
  $('btn-verify-brfares').href = res.links[0].url;

  // Mobile verdict bar
  const mvStrategy = $('mv-strategy');
  const mvCost = $('mv-cost');
  const mvSub = $('mv-sub');
  if (mvStrategy && mvCost && mvSub) {
    if (res.walkingEgg) {
      mvStrategy.textContent = 'Walk (free)';
      mvCost.textContent = '£0.00';
      mvSub.textContent = 'On foot · saves 100% vs Tube or rail';
    } else if (res.winner) {
      mvStrategy.textContent = res.winner.shortLabel;
      mvCost.textContent = formatGBP(res.winner.weekly);
      const period = res.days > 1 ? res.input.daysLabel : '1 trip';
      mvSub.textContent =
        res.savingsVsDirect > 0
          ? `${period} · Saves ${formatGBP(res.savingsVsDirect)} vs Direct`
          : `${period} · ${formatGBP(res.winner.daily)}/day`;
    } else {
      mvStrategy.textContent = 'Cheapest option';
      mvCost.textContent = '—';
      mvSub.textContent = res.route === 'MISMATCH' ? 'Stations on different lines' : 'No matching fare';
    }
  }

  // Collapsible Journey options summary pills (visible when collapsed on mobile)
  const summaryPills = $('options-summary-pills');
  if (summaryPills) {
    const shortRc =
      res.input.railcard === 'None'
        ? 'Adult'
        : String(res.input.railcard).replace(/\s+Railcard$/i, ' RC');
    const shortWin = String(res.input.travelWindow || '').replace(/^Weekday\s+/i, '');
    const zoneOpt = LONDON_ZONES_OPTIONS.find((z) => z.id === res.input.londonZones);
    const shortZones =
      res.lowOrder === 0
        ? 'Cross-London'
        : res.londonAddon > 0
          ? zoneOpt?.short || res.input.londonZones
          : 'No Zones';
    summaryPills.innerHTML = [shortRc, shortWin, shortZones]
      .filter(Boolean)
      .map((txt) => `<span class="options-pill">${escapeHtml(txt)}</span>`)
      .join('');
  }

  // Zones hint when a TfL Zone is selected
  $('zones-hint').textContent =
    res.lowOrder === 0
      ? 'TfL Zone cross-London tickets include Tube transfer; Zones 1–6 add-on is £0.00.'
      : res.input.londonZones === 'Zone 1-2 only'
        ? `Adds TfL Zone 1–2 daily cap (£${res.londonAddon.toFixed(2)}) to rail tickets; compared against Z1–6 Day Travelcard and PAYG.`
        : res.londonAddon > 0
          ? `Adds £${res.londonAddon.toFixed(2)}/day PAYG to Direct and Short-Start options.`
          : 'Terminus-to-terminus only (no Tube/Bus add-on).';

  // Special banner (walking Easter egg, route mismatch, or nearby Tube saving tip)
  const banner = $('calc-special-banner');
  if (res.walkingEgg) {
    banner.hidden = false;
    banner.className = 'notice-banner positive';
    banner.innerHTML = `<strong>${escapeHtml(res.walkingEgg.verdict)}</strong><p>${escapeHtml(res.walkingEgg.note)}</p>`;
  } else if (res.route === 'MISMATCH' || res.sameStation) {
    banner.hidden = false;
    banner.className = 'notice-banner';
    banner.innerHTML = `<strong>${escapeHtml(res.verdict)}</strong><p>${escapeHtml(res.practicalNote)}</p>`;
  } else if (res.nearbyTubeTip) {
    const tip = res.nearbyTubeTip;
    const nrName = tip.which === 'from' ? res.fromStn.name : res.toStn.name;
    const periodText = res.days > 1 ? `${escapeHtml(res.input.daysLabel)} total` : 'trip';
    banner.hidden = false;
    banner.className = 'notice-banner positive';
    banner.innerHTML = `
      <div class="notice-banner-row">
        <div class="notice-banner-copy">
          <strong>Walk to ${escapeHtml(tip.tubeName)} (${escapeHtml(tip.calcZone)}) and save <span class="num">${formatGBP(tip.saving)}</span></strong>
          <p>${escapeHtml(nrName)} is ~<span class="num">${tip.distM}</span> m (<span class="num">${tip.walkMin}</span> min walk) from ${escapeHtml(tip.tubeName)} (${escapeHtml(tip.calcZone)}). Switching lowers your ${periodText} from <span class="num">${formatGBP(tip.nrTotal)}</span> to <span class="num">${formatGBP(tip.tubeTotal)}</span>.</p>
        </div>
        <button type="button" class="btn compact notice-banner-btn" data-switch-tube="${escapeHtml(tip.calcZone)}" data-switch-tube-name="${escapeHtml(tip.tubeName)}" data-switch-which="${escapeHtml(tip.which)}">
          Switch to ${escapeHtml(tip.tubeName)} (${escapeHtml(tip.calcZone)})
        </button>
      </div>
    `;
  } else if (res.singleLegWarning && res.singleLegNote) {
    banner.hidden = false;
    banner.className = 'notice-banner';
    banner.innerHTML = `<strong>Single-leg pricing note</strong><p>${escapeHtml(res.singleLegNote)}</p>`;
  } else {
    banner.hidden = true;
    banner.innerHTML = '';
  }

  // KPI strip (3 equal cells; lead cell carries the winning money figure at 30px/700)
  if (res.walkingEgg) {
    $('kpi-win-label').textContent = 'Best option';
    $('kpi-win-val').innerHTML = `£0.00<small>on foot</small>`;
    $('kpi-win-sub').innerHTML = `<span class="pos">Saves 100% vs Tube or rail</span>`;
    $('kpi-daily-val').textContent = '£0.00';
    $('kpi-daily-sub').textContent = 'No ticket required';
    $('kpi-cap-label').textContent = 'Weekly PAYG cap';
    $('kpi-cap-val').textContent = formatGBP(res.outerStation.paygWeeklyCap);
    $('kpi-cap-sub').textContent = `${res.outerStation.crs} Zones 1–2 cap`;
  } else if (res.winner) {
    $('kpi-win-label').textContent = res.winner.shortLabel;
    $('kpi-win-val').innerHTML = `${formatGBP(res.winner.weekly)}<small>${
      res.days > 1 ? `/ ${res.input.daysLabel}` : '/ trip'
    }</small>`;
    $('kpi-win-sub').innerHTML =
      res.savingsVsDirect > 0
        ? `<span class="pos">Saves ${formatGBP(res.savingsVsDirect)} vs Direct Rail</span>`
        : `Lowest of ${res.options.filter((o) => o.weekly != null).length} available options`;

    $('kpi-daily-val').innerHTML = `${formatGBP(res.winner.daily)}<small>/ day</small>`;
    $('kpi-daily-sub').textContent =
      res.options[0].daily != null
        ? `Direct Rail: ${formatGBP(res.options[0].daily)}/d`
        : res.fromStn.isNr || res.toStn.isNr
          ? 'Check BR Fares for direct NR'
          : 'No direct fare in database';

    $('kpi-cap-label').textContent = `Weekly cap (${res.outerStation.crs})`;
    if (res.outerStation.contactlessValid) {
      $('kpi-cap-val').textContent = formatGBP(res.outerStation.paygWeeklyCap);
      $('kpi-cap-sub').innerHTML = res.options[3].hitsWeeklyCap
        ? `<span class="pos">Cap triggered on ${escapeHtml(res.input.daysLabel)}</span>`
        : `${res.outerStation.oysterValid ? 'Oyster & Contactless' : 'Contactless only'} · daily ${formatGBP(
            res.options[3].dailyCap
          )}`;
    } else {
      $('kpi-cap-val').textContent = '—';
      $('kpi-cap-sub').textContent = `Outside Contactless (${res.outerStation.name})`;
    }
  } else {
    $('kpi-win-label').textContent = 'Cheapest option';
    $('kpi-win-val').textContent = '—';
    $('kpi-win-sub').textContent = res.route === 'MISMATCH' ? 'Stations on different lines' : 'No matching fare';
    $('kpi-daily-val').textContent = '—';
    $('kpi-daily-sub').textContent = '—';
    $('kpi-cap-label').textContent = 'Weekly PAYG cap';
    $('kpi-cap-val').textContent = res.outerStation.contactlessValid ? formatGBP(res.outerStation.paygWeeklyCap) : '—';
    $('kpi-cap-sub').textContent = res.outerStation.contactlessValid ? res.outerStation.name : 'Outside Contactless';
  }

  replay($('calc-kpis'));

  // Corridor diagram
  renderCorridor(res);

  // Strategies table & mobile stacked list
  $('strategies-meta').textContent = `${res.input.railcard} · ${res.input.travelWindow} · ${res.input.journeyType}`;
  $('th-weekly').innerHTML = `Total<span class="th-sub">${escapeHtml(res.days > 1 ? res.input.daysLabel : '1 day')}</span>`;

  // Strategy label with zone groups such as "(Z1–6)" kept on one line
  const strategyLabel = (label) =>
    escapeHtml(label).replace(/\(Z[^)]*\)/g, (m) => `<span class="strategy-nowrap">${m}</span>`);

  // Whole row / card toggles that strategy's explanation; open ones stay open across recalculations
  const isOpen = (opt) => openStrategies.has(String(opt.id));
  const expandAttrs = (opt, role) =>
    opt.notes
      ? `data-strategy="${escapeHtml(opt.id)}" tabindex="0"${role ? ` role="${role}"` : ''} aria-expanded="${isOpen(opt)}" title="${isOpen(opt) ? 'Hide' : 'Show'} details"`
      : '';
  const chevron = (opt) => (opt.notes ? '<span class="strategy-chevron" aria-hidden="true"></span>' : '');
  const rowClass = (opt, isWin) =>
    [isWin ? 'is-winner' : '', opt.notes ? 'is-expandable' : '', isOpen(opt) ? 'is-open' : ''].join(' ').trim();

  const fulfilPillHtml = (opt) => {
    if (opt.formatExcluded) return `<span class="pill warn">${escapeHtml(opt.excludedLabel || 'Skipped')}</span>`;
    if (opt.luOriginBlocked) return `<span class="pill warn">${escapeHtml(opt.fulfilmentLabel)}</span>`;
    if (opt.requiresPaper) return `<span class="pill">${escapeHtml(opt.fulfilmentLabel)}</span>`;
    if ((res.startsAtLu || (res.ticketFormat && res.ticketFormat !== 'all')) && opt.fulfilmentLabel) {
      return `<span class="pill pos">${escapeHtml(opt.fulfilmentLabel)}</span>`;
    }
    return '';
  };

  $('strategies-tbody').innerHTML = res.options
    .map((opt) => {
      const isWin = res.winner && res.winner.id === opt.id;
      const available = opt.weekly != null;
      const diffVsWin = available && res.winner && !isWin ? opt.weekly - res.winner.weekly : 0;
      const pillHtml = isWin
        ? `<span class="pill pos">Cheapest</span>`
        : !available
          ? ''
          : diffVsWin > 0
            ? `<span class="strategy-route">+${formatGBP(diffVsWin)}</span>`
            : '';

      const fulfilPill = fulfilPillHtml(opt);

      return `<tr class="${rowClass(opt, isWin)}" ${expandAttrs(opt)}><td><div class="strategy-name"><span>${strategyLabel(opt.label)}</span>${chevron(opt)}</div>${isWin || fulfilPill ? `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px;">${isWin ? '<span class="pill pos">Cheapest</span>' : ''}${fulfilPill}</div>` : ''}</td><td><div class="${available ? 'strategy-ticket' : 'strategy-na'}">${escapeHtml(opt.ticket)}</div>${opt.route ? `<div class="strategy-route">${escapeHtml(opt.route)}</div>` : ''}${opt.notes ? `<div class="strategy-note">${escapeHtml(opt.notes)}</div>` : ''}</td><td class="strategy-operator">${opt.operator ? escapeHtml(opt.operator) : '—'}</td><td class="n num">${available ? formatGBP(opt.daily) : '<span class="strategy-na">—</span>'}</td><td class="n num ${available ? 'money' : 'strategy-na'}">${available ? formatGBP(opt.weekly) : '—'}${!isWin && pillHtml ? `<div>${pillHtml}</div>` : ''}</td></tr>`;
    })
    .join('');

  $('strategies-mobile').innerHTML = res.options
    .map((opt) => {
      const isWin = res.winner && res.winner.id === opt.id;
      const available = opt.weekly != null;
      const diffVsWin = available && res.winner && !isWin ? opt.weekly - res.winner.weekly : 0;
      const fulfilPill = fulfilPillHtml(opt);
      return `<div class="strategy-card ${rowClass(opt, isWin)}" ${expandAttrs(opt, 'button')}><div class="strategy-card-top"><div class="strategy-name"><span>${strategyLabel(opt.label)}</span>${chevron(opt)}${isWin ? '<span class="pill pos">Cheapest</span>' : ''}${fulfilPill}</div><div class="strategy-card-price"><span class="wk">${available ? formatGBP(opt.weekly) : '—'}</span>${available && res.days > 1 ? `<span class="day">${formatGBP(opt.daily)}/day</span>` : ''}${!isWin && diffVsWin > 0 ? `<span class="strategy-delta">+${formatGBP(diffVsWin)}</span>` : ''}</div></div><div class="${available ? 'strategy-ticket' : 'strategy-na'}" style="margin-top:4px;">${escapeHtml(opt.ticket)}</div>${opt.route ? `<div class="strategy-route">${escapeHtml(opt.route)} · ${escapeHtml(opt.operator)}</div>` : ''}${opt.notes ? `<div class="strategy-note">${escapeHtml(opt.notes)}</div>` : ''}</div>`;
    })
    .join('');

  // Season & Flexi Season callout
  const seasonEl = $('season-callout');
  if (seasonEl) {
    const sc = res.seasonComparison;
    if (sc) {
      seasonEl.hidden = false;
      const badgeHtml = sc.cheaperThanDaily
        ? `<span class="pill pos">Saves ${formatGBP(sc.savingVsCheapestDaily)} vs daily</span>`
        : `<span class="pill">Daily tickets cheaper</span>`;
      const sevenCheaper = sc.cheaperThanDaily && sc.bestSeason?.type === 'sevenDay';
      const flexiCheaper = sc.cheaperThanDaily && sc.bestSeason?.type === 'flexi';
      const zoneAddonText =
        sc.includesLondonZones && sc.londonAddonWeekly > 0
          ? ` Includes ${formatGBP(sc.londonAddonWeekly)} London Zones add-on.`
          : '';
      seasonEl.innerHTML = `
        <div class="season-callout-head">
          <div class="season-callout-title"><span class="pill accent">Season option</span> Season &amp; Flexi Season (${escapeHtml(sc.crs)} · ${escapeHtml(sc.operator)})</div>
          ${badgeHtml}
        </div>
        <div class="season-callout-grid">
          <div class="season-option${sevenCheaper ? ' is-cheaper' : ''}">
            <div class="season-option-label">${escapeHtml(sc.sevenDay.label)}</div>
            <div class="season-option-price num">${formatGBP(sc.sevenDay.weekly)} <small>/ wk</small></div>
            <div class="season-option-meta num">${formatGBP(sc.sevenDay.dailyEquiv)}/day over ${res.days}d</div>
          </div>
          <div class="season-option${flexiCheaper ? ' is-cheaper' : ''}">
            <div class="season-option-label">${escapeHtml(sc.flexi.label)}</div>
            <div class="season-option-price num">${formatGBP(sc.flexi.weeklyEquiv)} <small>/ ${res.days}d</small></div>
            <div class="season-option-meta num">${formatGBP(sc.flexi.perDay)}/day · ${formatGBP(sc.flexi.bundle8)} for 8 days</div>
          </div>
        </div>
        <p class="season-callout-note">${escapeHtml(sc.notes)}${escapeHtml(zoneAddonText)}</p>
      `;
    } else {
      seasonEl.hidden = true;
      seasonEl.innerHTML = '';
    }
  }

  // Railcard breakeven callout
  const rcBreakEl = $('railcard-breakeven');
  if (rcBreakEl) {
    const rb = res.railcardBreakeven;
    if (rb) {
      rcBreakEl.hidden = false;
      const dayUnit = rb.tripsToPayBack === 1 ? 'day' : 'days';
      rcBreakEl.innerHTML = `
        <div class="railcard-breakeven-copy">
          <div class="railcard-breakeven-title"><span class="pill pos">Railcard payback</span> ${escapeHtml(rb.railcard)} breaks even in ${rb.tripsToPayBack} ${dayUnit}</div>
          <div class="railcard-breakeven-sub">Saves <span class="num">${formatGBP(rb.savingPerDay)}</span>/day (<span class="num">${formatGBP(rb.savingPerWeek)}</span> for ${escapeHtml(res.input.daysLabel)}) vs Adult (<span class="num">${formatGBP(rb.baselineWeekly)}</span>). Annual card cost <span class="num">${formatGBP(rb.annualCost)}</span>.</div>
        </div>
        <div class="railcard-breakeven-stat num">${rb.tripsToPayBack} ${dayUnit}</div>
      `;
    } else {
      rcBreakEl.hidden = true;
      rcBreakEl.innerHTML = '';
    }
  }

  // Chart
  renderCalcChart(res);

  // Rules & Verification panels
  $('rules-route-tag').textContent = res.route === 'MISMATCH' ? 'Cross-route' : `${res.route} · ${res.fromStn.crs}–${res.toStn.crs}`;
  const showMkcBenchmarkLink =
    res.route === 'WCML' &&
    (Boolean(res.corridor?.shortStartOverhang) ||
      (res.winner?.id === 'split' && String(res.options[1]?.route || '').includes('Milton Keynes')));
  const practicalEl = $('calc-practical-note');
  const noteParts = [res.practicalNote];
  if (res.singleLegNote) noteParts.push(res.singleLegNote);
  const fullPracticalText = noteParts.filter(Boolean).join(' ');
  if (showMkcBenchmarkLink) {
    practicalEl.innerHTML = `${escapeHtml(fullPracticalText)} <a href="#benchmark" class="validity-link" data-open-benchmark>MKC–EUS benchmark</a>`;
  } else {
    practicalEl.textContent = fullPracticalText;
  }

  const displayRules = res.rules.slice();
  if (displayRules.length < 2) {
    displayRules.push({
      code: 'NRCoT 16.2',
      title: 'Break of Journey',
      body: "Starting, finishing, or breaking a journey short is permitted unless barred by the ticket's restriction code.",
    });
  }

  $('calc-rules-list').innerHTML = displayRules
    .map(
      (r) => `
        <div class="rule-item">
          <div><span class="crs-tag">${escapeHtml(r.code)}</span> <strong style="font-weight:500; color:var(--text); margin-left:4px;">${escapeHtml(r.title)}</strong></div>
          <p>${escapeHtml(r.body)}</p>
        </div>
      `
    )
    .join('');

  $('calc-verify-links').innerHTML = res.links
    .map(
      (lk) => `
        <a class="verify-link" href="${escapeHtml(lk.url)}" target="_blank" rel="noopener noreferrer">
          <div>
            <span class="verify-link-label">${escapeHtml(lk.label)}</span>
            <span class="verify-link-sub">${escapeHtml(lk.detail)}</span>
          </div>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6 3.5h6.5V10M12.5 3.5L4 12"/>
          </svg>
        </a>
      `
    )
    .join('');
}

// ---------- Render MKC-EUS Benchmark View ----------
function renderBenchmark() {
  const fmtCell = (val, note, prefix = '') => {
    if (val != null) return `<span class="num">${prefix}${formatGBP(val)}</span>`;
    return `<span class="strategy-na" title="${escapeHtml(note || '')}">—${note ? `<span class="strategy-route">${escapeHtml(note)}</span>` : ''}</span>`;
  };

  const baselines = buildMkcBaselines(calcEffectiveFare);
  const comparisons = buildMkcComparisons(calcEffectiveFare);

  $('mkc-baselines-tbody').innerHTML = baselines.map(
    (b) => `
      <tr>
        <td style="font-weight:500;">${escapeHtml(b.flow)}</td>
        <td class="n money">${fmtCell(b.adult)}</td>
        <td class="n">${fmtCell(b.networkRc, b.networkRcNote)}</td>
        <td class="n">${fmtCell(b.y1625Rc, b.y1625RcNote, b.y1625RcPrefix || '')}</td>
        <td class="n">${fmtCell(b.contactless, b.contactlessNote)}</td>
        <td class="n">${fmtCell(b.oyster, b.oysterNote)}</td>
        <td style="color:var(--muted); font-size:13px;">${escapeHtml(b.notes)}</td>
      </tr>
    `
  ).join('');

  const rows = comparisons.filter((c) => {
    if (state.mkcBojFilter === 'all') return true;
    if (state.mkcBojFilter === 'barred') return c.bojStatus === 'barred' || c.bojStatus === 'unusable';
    return c.bojStatus === state.mkcBojFilter;
  });

  const bojPill = (st) => {
    if (st === 'allowed') return '<span class="pill pos">BoJ permitted</span>';
    if (st === 'barred') return '<span class="pill neg">Outward barred</span>';
    if (st === 'unusable') return '<span class="pill warn">No Hemel stop</span>';
    return '<span class="pill">PAYG boundary</span>';
  };

  $('mkc-comparisons-tbody').innerHTML = rows
    .map(
      (c) => `
      <tr>
        <td>
          <div style="font-weight:500;">${escapeHtml(c.ticket)}</div>
          <div class="strategy-route">${escapeHtml(c.operator)} · ${escapeHtml(c.days)}</div>
        </td>
        <td style="font-size:13px;">
          <div><span style="color:var(--muted);">South:</span> ${escapeHtml(c.southbound)}</div>
          <div style="margin-top:2px;"><span style="color:var(--muted);">North:</span> ${escapeHtml(c.northbound)}</div>
        </td>
        <td style="font-size:13px;">
          <div style="margin-bottom:4px;">${bojPill(c.bojStatus)}</div>
          <div style="color:var(--muted);">${escapeHtml(c.boj)}</div>
        </td>
        <td style="font-size:13px;">
          <div style="font-weight:500; color:${
            c.sentiment === 'positive' ? 'var(--positive)' : c.sentiment === 'negative' ? 'var(--negative)' : 'var(--text)'
          };">${escapeHtml(c.maxSaving)}</div>
          <div class="strategy-route">${escapeHtml(c.savingNoRc)}</div>
        </td>
        <td style="font-size:12px; color:var(--muted);">
          <div><strong style="color:var(--text); font-weight:500;">Network:</strong> ${escapeHtml(c.savingNetwork)}</div>
          <div style="margin-top:3px;"><strong style="color:var(--text); font-weight:500;">16–25:</strong> ${escapeHtml(c.saving1625)}</div>
        </td>
      </tr>
    `
    )
    .join('');

  $('mkc-notes-grid').innerHTML = MKC_PRACTICAL_NOTES.map(
    (n) => `
      <div class="note-block">
        <h3>${escapeHtml(n.title)}</h3>
        <p>${escapeHtml(n.body)}</p>
      </div>
    `
  ).join('');
}

// ---------- Render Fares Database View ----------
function renderFaresDb() {
  const res = evaluateJourney(state.input);
  $('fares-sub').textContent = `${res.pricedFares.length} verified fares · Effective prices calculated for ${state.input.railcard}, ${state.input.travelWindow}, ${state.input.journeyType}.`;
  $('fares-rc-sync').value = state.input.railcard;
  const faresTypeSync = $('fares-type-sync');
  if (faresTypeSync) {
    faresTypeSync
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.input.journeyType)));
  }

  const q = state.faresFilter.search.trim().toLowerCase();
  let rows = res.pricedFares.filter((f) => {
    if (state.faresFilter.route !== 'ALL' && f.route !== state.faresFilter.route) return false;
    if (state.faresFilter.window !== 'ALL' && f.travelWindow !== state.faresFilter.window) return false;
    if (state.faresFilter.format !== 'ALL' && f.ticketFulfilment !== state.faresFilter.format) return false;
    if (q) {
      const hay = `${f.route} ${f.origin} ${f.destination} ${f.ticketType} ${f.operator} ${f.validityCode} ${f.ticketFulfilment} ${f.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  rows = rows.sort((a, b) => {
    const av = state.faresFilter.sortKey === 'base' ? a.baseAdultFare : a.effectivePrice;
    const bv = state.faresFilter.sortKey === 'base' ? b.baseAdultFare : b.effectivePrice;
    return state.faresFilter.sortDir === 'asc' ? av - bv : bv - av;
  });

  document.querySelectorAll('.sort-btn[data-sort]').forEach((btn) => {
    const th = btn.closest('th');
    if (!th) return;
    if (btn.dataset.sort === state.faresFilter.sortKey) {
      th.setAttribute('aria-sort', state.faresFilter.sortDir === 'asc' ? 'ascending' : 'descending');
    } else {
      th.setAttribute('aria-sort', 'none');
    }
  });

  $('fares-count').textContent = `${rows.length} of ${res.pricedFares.length} fares`;

  if (rows.length === 0) {
    $('fares-tbody').innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>No fares match your current search and filter criteria.</p><button type="button" class="btn compact" data-fares-reset style="margin-top:8px;">Reset filters</button></div></td></tr>`;
    return;
  }

  $('fares-tbody').innerHTML = rows
    .map((f) => {
      const codeHtml = f.validityCode
        ? `<a class="validity-link" href="https://www.nationalrail.co.uk/ticket-types/validity/${encodeURIComponent(
            f.validityCode
          )}/" target="_blank" rel="noopener noreferrer">${escapeHtml(f.validityCode)}</a>`
        : '<span class="strategy-na">—</span>';
      const tcBadge = f.includesTravelcard ? ' <span class="pill">Z1–6</span>' : '';
      const fmtBadge =
        f.ticketFulfilment === 'eticket'
          ? ' <span class="pill pos">E-ticket</span>'
          : f.ticketFulfilment === 'paper'
            ? ' <span class="pill warn">Paper only</span>'
            : ' <span class="pill">PAYG</span>';
      return `
        <tr>
          <td><span class="crs-tag">${escapeHtml(f.route)}</span></td>
          <td>
            <div style="font-weight:500;">${escapeHtml(f.origin)} → ${escapeHtml(f.destination)}${tcBadge}${fmtBadge}</div>
            <div class="strategy-route">${escapeHtml(f.ticketType)}</div>
          </td>
          <td style="white-space:nowrap; color:var(--muted);">${escapeHtml(f.operator)}</td>
          <td style="white-space:nowrap; font-size:13px;">${escapeHtml(f.travelWindow)}</td>
          <td>${codeHtml}</td>
          <td class="n num" style="color:var(--muted);">${formatGBP(f.baseAdultFare)}</td>
          <td class="n num money" style="color:${f.discounted ? 'var(--positive)' : 'var(--text)'};">${formatGBP(
            f.effectivePrice
          )}</td>
          <td style="font-size:12px; color:var(--muted);">
            <div style="color:${f.clamped ? 'var(--warning)' : 'var(--text)'};">${escapeHtml(f.effectiveNote)}</div>
            <div style="margin-top:2px;">${escapeHtml(f.notes)}</div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// ---------- Render Stations & Caps View ----------
function renderStations() {
  const filter = state.stationsRoute;
  const rows = STATIONS.filter((s) => (filter === 'ALL' ? true : stationRoutes(s).includes(filter)));
  $('stations-count').textContent = `${rows.length} stations`;
  $('stations-chart-title').textContent =
    filter === 'ALL'
      ? 'Mon–Sun Contactless weekly cap across WCML, ECML, MML, BML, SWML, PDL, WRL and TfL Zones 1–6'
      : filter === 'CROSS'
        ? 'Mon–Sun Contactless weekly cap for TfL Zones 1–6'
        : `Mon–Sun Contactless weekly cap along ${filter}`;

  const chartStations = rows.filter((s) => s.paygWeeklyCap != null);
  const stage = $('stations-cap-chart');
  if (chartStations.length > 0 && state.view === 'stations') {
    const labels = chartStations.map((s) => s.crs);
    const values = chartStations.map((s) => s.paygWeeklyCap);
    // Highlight the outer Contactless boundary station(s)
    const maxCap = Math.max(...values);
    const maxIdx = values.indexOf(maxCap);

    window.Charts.bars(stage, {
      labels,
      values,
      highlight: maxIdx,
      colour: tok('--chart-1', '#1463c9'),
      mutedColour: tok('--chart-muted', '#cbd5e1'),
      height: 190,
      format: (v) => `£${Number(v).toFixed(2)}`,
      tickFormat: (v) => `£${v}`,
      annotations: [
        {
          at: maxIdx,
          label: `Max cap ${chartStations[maxIdx].crs}: £${maxCap.toFixed(2)}`,
          short: `£${maxCap.toFixed(0)}`,
          colour: tok('--chart-1', '#1463c9'),
        },
      ],
    });
  }

  $('stations-tbody').innerHTML = rows
    .map(
      (s) => `
      <tr>
        <td class="n num" style="color:var(--muted);">${s.order}</td>
        <td style="font-weight:500;">${escapeHtml(s.name)}</td>
        <td><span class="crs-tag">${escapeHtml(s.crs)}</span></td>
        <td>${s.oysterValid ? '<span class="pill pos">Valid</span>' : '<span class="strategy-na">—</span>'}</td>
        <td>${s.contactlessValid ? '<span class="pill pos">Valid</span>' : '<span class="pill neg">Outside</span>'}</td>
        <td style="color:var(--muted);">${s.fastTocStops ? 'Stops' : '—'}</td>
        <td class="n num">${formatGBP(s.paygDailyPeakCap)}</td>
        <td class="n num">${formatGBP(s.paygDailyOffPeakCap)}</td>
        <td class="n num money">${formatGBP(s.paygWeeklyCap)}</td>
      </tr>
    `
    )
    .join('');
}

// ---------- Render TfL Zone Lookup View ----------
function renderZonesLookup() {
  if (!isTflZonesLoaded()) return;
  const allTflStations = getTflStations();
  const { query, zoneGroup, line, limit } = state.zonesLookup;
  const matches = searchTflStations({ query, zoneGroup, line });
  $('zones-count').textContent =
    matches.length === allTflStations.length
      ? `${allTflStations.length} stations`
      : `${matches.length} of ${allTflStations.length} stations`;

  // Distribution bar chart
  if (state.view === 'zones') {
    const buckets = getZoneChartCounts();
    const labels = buckets.map((b) => b.label);
    const values = buckets.map((b) => b.count);
    const hiIdx = { 1: 0, 2: 1, '2/3': 2, 3: 3, '4-6': [4, 5, 6], '7+': 7 }[zoneGroup] ?? [0, 1, 2, 3, 4, 5, 6];

    const bucketToGroup = ['1', '2', '2/3', '3', '4-6', '4-6', '4-6', '7+'];

    window.Charts.bars($('zones-dist-chart'), {
      labels,
      values,
      highlight: hiIdx,
      colour: tok('--chart-1', '#1463c9'),
      mutedColour: tok('--chart-muted', '#cbd5e1'),
      height: 170,
      xAt: labels.map((_, i) => i),
      format: (v) => `${v} stations`,
      tickFormat: (v) => `${v}`,
      onSelect: (_datum, idx) => {
        const targetGroup = bucketToGroup[idx] || 'ALL';
        state.zonesLookup.zoneGroup = state.zonesLookup.zoneGroup === targetGroup ? 'ALL' : targetGroup;
        state.zonesLookup.limit = 50;
        $('zones-group-filter')
          .querySelectorAll('button')
          .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zgroup === state.zonesLookup.zoneGroup)));
        renderZonesLookup();
        announceStatus(
          state.zonesLookup.zoneGroup === 'ALL'
            ? 'Showing all TfL fare zones.'
            : `Filtered TfL Zone Lookup to TfL Zone ${state.zonesLookup.zoneGroup}.`
        );
      },
    });
  }

  const shown = matches.slice(0, limit);
  const moreRow = $('zones-more-row');
  if (matches.length > limit) {
    moreRow.hidden = false;
    $('btn-zones-more').textContent = `Show more (${matches.length - limit} remaining)`;
  } else {
    moreRow.hidden = true;
  }

  if (shown.length === 0) {
    $('zones-tbody').innerHTML = `<tr><td colspan="5"><div class="empty-state">No London stations match "${escapeHtml(
      query
    )}" with your current filters.</div></td></tr>`;
    return;
  }

  $('zones-tbody').innerHTML = shown
    .map((s) => {
      const tariff = getZoneTariff(s.zone);
      const mapped = mapTflStationToCalculator(s);
      const nrSelectable = isSelectableNrStation(s);
      const calcTarget = nrSelectable ? `NR:${s.name}` : mapped ? mapped.calcStation : null;
      const zoneLabel = /tram|outside/i.test(s.zone) ? s.zone : `TfL Zone ${s.zone}`;
      const pillClass = calcTarget ? 'pill pos' : 'pill';
      const tflNameAttr = calcTarget && cleanTflName(calcTarget, s.name) ? ` data-use-name="${escapeHtml(s.name)}"` : '';
      const actionHtml = calcTarget
        ? `<div class="zone-use-group">
            <button type="button" class="btn compact" data-use-calc="${escapeHtml(calcTarget)}"${tflNameAttr} data-use-target="from" aria-label="Set ${escapeHtml(s.name)} as From station">From</button>
            <button type="button" class="btn compact" data-use-calc="${escapeHtml(calcTarget)}"${tflNameAttr} data-use-target="to" aria-label="Set ${escapeHtml(s.name)} as To station">To</button>
          </div>`
        : `<span class="strategy-na" title="Calculator covers TfL Zones 1–6, WCML, ECML, MML, BML, SWML, PDL and WRL">Zone ${escapeHtml(s.zone)}</span>`;

      return `<tr><td><div style="font-weight:500;">${escapeHtml(s.name)}</div>${s.postcode ? `<div style="margin-top:2px;"><span class="crs-tag">${escapeHtml(s.postcode)}</span></div>` : ''}</td><td><span class="${pillClass}">${escapeHtml(zoneLabel)}</span></td><td style="font-size:13px; color:var(--muted);">${s.linesText ? escapeHtml(s.linesText) : '—'}</td><td style="font-size:13px;"><div class="num">${escapeHtml(tariff.summary)}</div><div class="strategy-route num">${escapeHtml(tariff.cap)}</div></td><td class="n">${actionHtml}</td></tr>`;
    })
    .join('');
}

// ---------- Inline Station Search Toggle (From & To pickers) ----------
async function setStationSearchMode(which, open, returnFocus = false) {
  const selectEl = $(`in-${which}`);
  const searchEl = $(`search-${which}`);
  const toggleBtn = $(`toggle-search-${which}`);
  const boxEl = $(`results-box-${which}`);
  const icoSearch = toggleBtn.querySelector('.ico-search');
  const icoClose = toggleBtn.querySelector('.ico-close');

  selectEl.hidden = open;
  searchEl.hidden = !open;
  boxEl.hidden = !open;
  icoSearch.hidden = open;
  icoClose.hidden = !open;
  toggleBtn.setAttribute('aria-pressed', String(open));
  toggleBtn.setAttribute(
    'aria-label',
    open ? `Close ${which} station search` : `Search ${which === 'from' ? 'From' : 'To'} station`
  );
  searchEl.setAttribute('aria-expanded', String(open));

  if (open) {
    searchEl.value = '';
    renderStationSearchResults(which);
    searchEl.focus();
    if (!isTflZonesLoaded()) {
      try {
        await ensureTflZonesLoaded();
        if (toggleBtn.getAttribute('aria-pressed') === 'true') {
          renderStationSearchResults(which);
        }
      } catch {
        // Keep core STATIONS search working if TfL dataset fails to load
      }
    }
  } else {
    searchEl.removeAttribute('aria-activedescendant');
    if (returnFocus) selectEl.focus();
  }
}

function renderStationSearchResults(which) {
  const searchEl = $(`search-${which}`);
  const q = searchEl.value.trim();
  const container = $(`results-${which}`);
  if (!q) {
    searchEl.removeAttribute('aria-activedescendant');
    container.innerHTML = `<div class="quick-zone-empty">Type any WCML, ECML, MML, BML, SWML, PDL, WRL, London NR or Tube station, CRS code, or postcode.</div>`;
    return;
  }
  const matches = searchUnifiedStations(q, 8);
  if (matches.length === 0) {
    searchEl.removeAttribute('aria-activedescendant');
    container.innerHTML = `<div class="quick-zone-empty">No matching station found for "${escapeHtml(q)}".</div>`;
    return;
  }
  let firstSelectable = true;
  let activeOptionId = '';
  container.innerHTML = matches
    .map((m, idx) => {
      const optId = `opt-${which}-${idx}`;
      const isActive = Boolean(m.calcStation && firstSelectable);
      if (isActive) {
        firstSelectable = false;
        activeOptionId = optId;
      }
      const tflNameAttr = m.calcStation && cleanTflName(m.calcStation, m.name) ? ` data-pick-tfl-name="${escapeHtml(m.name)}"` : '';
      return `<button type="button" id="${optId}" role="option" aria-selected="${String(isActive)}" class="quick-zone-item${isActive ? ' is-active' : ''}" ${m.calcStation ? `data-pick-station="${escapeHtml(m.calcStation)}"${tflNameAttr}` : 'disabled aria-disabled="true"'}><span><span class="quick-zone-name">${escapeHtml(m.name)}</span><span class="quick-zone-meta">${escapeHtml(m.meta)}</span></span><span class="pill ${m.badgeTone}">${escapeHtml(m.badge)}</span></button>`;
    })
    .join('');

  if (activeOptionId) searchEl.setAttribute('aria-activedescendant', activeOptionId);
  else searchEl.removeAttribute('aria-activedescendant');
}

function applyStationSearchPick(which, stationName, tflName = null) {
  state.input[which] = stationName;
  state.input[which === 'from' ? 'fromTflName' : 'toTflName'] = cleanTflName(stationName, tflName);
  setStationSearchMode(which, false, true);
  renderCalculator();
}

// ---------- View Switching ----------
const VIEW_TITLES = {
  calculator: 'Fare calculator',
  benchmark: 'MKC–EUS benchmark',
  fares: 'Fares database',
  stations: 'Stations and caps',
  anomalies: 'Fare anomalies',
  zones: 'TfL zone lookup',
};

async function loadAndRenderZonesView() {
  if (!isTflZonesLoaded()) {
    $('zones-count').textContent = 'Loading stations…';
    $('zones-tbody').innerHTML =
      '<tr><td colspan="5"><div class="empty-state">Loading TfL station zone directory…</div></td></tr>';
    try {
      await ensureTflZonesLoaded();
    } catch {
      if (state.view === 'zones') {
        $('zones-count').textContent = 'Unavailable';
        $('zones-tbody').innerHTML =
          '<tr><td colspan="5"><div class="empty-state">Could not load TfL station directory. Please try again.</div></td></tr>';
      }
      return;
    }
  }
  populateZonesControlsOnce();
  if (state.view === 'zones') renderZonesLookup();
}

// ---------- Fare anomalies (precomputed by scripts/build-anomalies.mjs, loaded on demand) ----------
let anomaliesData = null;
let buildAnomaliesHtml = null;
async function renderAnomalies() {
  const tbody = $('anomalies-tbody');
  if (!anomaliesData || !buildAnomaliesHtml) {
    try {
      const [dMod, vMod] = await Promise.all([
        import('./anomalies-data.js?v=3'),
        import('./anomalies.js?v=3'),
      ]);
      anomaliesData = dMod.FARE_ANOMALIES;
      buildAnomaliesHtml = vMod.buildAnomaliesTablesHtml;
    } catch {
      tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">Could not load fare anomalies. Please try again.</div></td></tr>';
      return;
    }
  }
  const { metaText, anomaliesHtml, zonalHtml, gapsHtml } = buildAnomaliesHtml(anomaliesData, { escapeHtml, formatGBP });
  $('anomalies-meta').textContent = metaText;
  tbody.innerHTML = anomaliesHtml;
  $('zonal-payg-tbody').innerHTML = zonalHtml;
  $('route-gaps-tbody').innerHTML = gapsHtml;
}

function switchView(viewName, closeDrawer = true) {
  state.view = viewName;
  updateHash();

  document.querySelectorAll('[data-view-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.viewPanel !== viewName;
  });

  document.querySelectorAll('.nav-item[data-view]').forEach((link) => {
    if (link.dataset.view === viewName) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  $('mobile-view-title').textContent = VIEW_TITLES[viewName] || 'Ticket Tapper Fares';

  if (closeDrawer) toggleMobileNav(false);

  if (viewName === 'calculator') renderCalculator();
  else if (viewName === 'benchmark') renderBenchmark();
  else if (viewName === 'fares') renderFaresDb();
  else if (viewName === 'stations') renderStations();
  else if (viewName === 'anomalies') renderAnomalies();
  else if (viewName === 'zones') loadAndRenderZonesView();
}

function toggleMobileNav(open) {
  const sb = $('app-sidebar');
  const bd = $('sidebar-backdrop');
  const btn = $('menu-open');
  const canvas = document.querySelector('.canvas');
  const wasOpen = sb ? sb.classList.contains('open') : false;
  if (sb) sb.classList.toggle('open', open);
  if (bd) bd.classList.toggle('open', open);
  if (btn) btn.setAttribute('aria-expanded', String(open));
  if (canvas) canvas.inert = Boolean(open);
  if (open && !wasOpen) {
    const target = $('menu-close') || sb?.querySelector('.nav-item');
    if (target && typeof target.focus === 'function') target.focus();
  } else if (!open && wasOpen) {
    if (btn && typeof btn.focus === 'function') btn.focus();
  }
}

// ---------- Draggable Sliding Segmented Controls ----------
function syncSegmentedThumb(container) {
  if (!container) return;
  const thumb = container.querySelector('.seg-thumb');
  const active = container.querySelector('button[aria-pressed="true"]');
  if (!thumb || !active) return;
  const w = active.offsetWidth;
  if (w <= 0) return;
  thumb.style.width = `${w}px`;
  thumb.style.transform = `translateX(${active.offsetLeft}px)`;
}

function initDraggableSegmented(container, onSelect) {
  if (!container) return;
  let thumb = container.querySelector('.seg-thumb');
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = 'seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    container.prepend(thumb);
  }
  container.classList.add('has-thumb');

  let dragging = false;
  let activePointerId = null;
  let lastPickedBtn = null;
  let suppressNextClick = false;

  const getButtons = () => [...container.querySelectorAll('button')];

  const buttonAtClientX = (clientX) => {
    const buttons = getButtons();
    if (buttons.length === 0) return null;
    let best = buttons[0];
    let bestDist = Infinity;
    for (const btn of buttons) {
      const rect = btn.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) return btn;
      const center = rect.left + rect.width / 2;
      const dist = Math.abs(clientX - center);
      if (dist < bestDist) {
        bestDist = dist;
        best = btn;
      }
    }
    return best;
  };

  const moveThumbToPointer = (clientX, targetBtn) => {
    const containerRect = container.getBoundingClientRect();
    const w = targetBtn.offsetWidth;
    const minX = 3;
    const maxX = Math.max(minX, containerRect.width - w - 3);
    const rawX = clientX - containerRect.left - w / 2;
    const clampedX = Math.min(maxX, Math.max(minX, rawX));
    thumb.style.width = `${w}px`;
    thumb.style.transform = `translateX(${clampedX}px)`;
  };

  container.addEventListener(
    'click',
    (e) => {
      if (!suppressNextClick) return;
      suppressNextClick = false;
      e.stopImmediatePropagation();
    },
    true
  );

  container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const btn = e.target.closest('button') || buttonAtClientX(e.clientX);
    if (!btn) return;
    dragging = true;
    activePointerId = e.pointerId;
    lastPickedBtn = btn;
    suppressNextClick = true;
    container.classList.add('is-dragging');
    try {
      container.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    if (btn.getAttribute('aria-pressed') !== 'true') {
      onSelect(btn);
    }
    moveThumbToPointer(e.clientX, btn);
  });

  container.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const btn = buttonAtClientX(e.clientX);
    if (!btn) return;
    moveThumbToPointer(e.clientX, btn);
    if (btn !== lastPickedBtn) {
      lastPickedBtn = btn;
      if (btn.getAttribute('aria-pressed') !== 'true') {
        onSelect(btn);
      }
    }
  });

  const endDrag = (e) => {
    if (!dragging || (e && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    lastPickedBtn = null;
    container.classList.remove('is-dragging');
    syncSegmentedThumb(container);
    setTimeout(() => {
      suppressNextClick = false;
    }, 0);
  };

  container.addEventListener('pointerup', endDrag);
  container.addEventListener('pointercancel', endDrag);

  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const buttons = getButtons();
    const cur = buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    if (cur < 0) return;
    e.preventDefault();
    const next =
      e.key === 'ArrowRight'
        ? (cur + 1) % buttons.length
        : (cur - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
    onSelect(buttons[next]);
  });

  requestAnimationFrame(() => syncSegmentedThumb(container));
}

function initSegmentedKeyboard(container) {
  if (!container) return;
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    const buttons = [...container.querySelectorAll('button:not([disabled])')];
    if (buttons.length === 0) return;
    const focusedIdx = buttons.indexOf(document.activeElement);
    const pressedIdx = buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    const cur = focusedIdx >= 0 ? focusedIdx : pressedIdx >= 0 ? pressedIdx : 0;
    e.preventDefault();
    let next = cur;
    if (e.key === 'ArrowRight') next = (cur + 1) % buttons.length;
    else if (e.key === 'ArrowLeft') next = (cur - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    buttons[next].focus();
    buttons[next].click();
  });
}

// ---------- Event Listeners ----------
function bindEvents() {
  // Click / tap / Enter / Space on a strategy row or card expands its explanation
  const strategiesPanel = $('strategies-panel');
  if (strategiesPanel) {
    const toggleStrategy = (el) => {
      const id = el.dataset.strategy;
      const open = !openStrategies.has(id);
      if (open) openStrategies.add(id);
      else openStrategies.delete(id);
      // Keep the table row and the mobile card for this strategy in step
      strategiesPanel.querySelectorAll('[data-strategy]').forEach((row) => {
        if (row.dataset.strategy !== id) return;
        row.classList.toggle('is-open', open);
        row.setAttribute('aria-expanded', String(open));
        row.title = open ? 'Hide details' : 'Show details';
      });
    };

    strategiesPanel.addEventListener('click', (e) => {
      const row = e.target.closest('[data-strategy]');
      if (!row || e.target.closest('a, button, input, select, textarea')) return;
      // Don't collapse a row while the user is selecting text in it
      if (String(window.getSelection?.() || '').length) return;
      toggleStrategy(row);
    });

    strategiesPanel.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest('[data-strategy]');
      if (!row || row !== e.target) return;
      e.preventDefault();
      toggleStrategy(row);
    });
  }

  // Primary nav
  document.querySelectorAll('.nav-item[data-view]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(el.dataset.view);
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
      state.input = { ...preset.input, fromTflName: null, toTflName: null };
      switchView('calculator');
      setSearched(true);
      return;
    }
    const btn = e.target.closest('button[data-saved-route]');
    if (!btn) return;
    const saved = state.savedRoutes.find((r) => r.id === btn.dataset.savedRoute);
    if (!saved) return;
    const usesNr =
      (typeof saved.input.from === 'string' && saved.input.from.startsWith('NR:')) ||
      (typeof saved.input.to === 'string' && saved.input.to.startsWith('NR:'));
    if (usesNr && !isTflZonesLoaded()) {
      try {
        await ensureTflZonesLoaded();
      } catch {
        // Continue with available station data
      }
    }
    state.input = {
      ...saved.input,
      fromTflName: cleanTflName(saved.input.from, saved.input.fromTflName),
      toTflName: cleanTflName(saved.input.to, saved.input.toTflName),
    };
    switchView('calculator');
    setSearched(true);
  });

  $('calc-practical-note').addEventListener('click', (e) => {
    const link = e.target.closest('a[data-open-benchmark]');
    if (!link) return;
    e.preventDefault();
    switchView('benchmark');
  });

  // Calculator inputs
  for (const which of ['from', 'to']) {
    $(`in-${which}`).addEventListener('change', (e) => {
      state.input[which] = e.target.value;
      if (!e.target.selectedOptions?.[0]?.dataset?.dynamicTfl) {
        state.input[which === 'from' ? 'fromTflName' : 'toTflName'] = null;
      }
      renderCalculator();
    });
  }
  $('in-railcard').addEventListener('change', (e) => {
    state.input.railcard = e.target.value;
    renderCalculator();
  });
  $('in-window').addEventListener('change', (e) => {
    state.input.travelWindow = e.target.value;
    renderCalculator();
  });
  $('in-zones').addEventListener('change', (e) => {
    state.input.londonZones = e.target.value;
    renderCalculator();
  });
  const bindAdv = (id, fn) => { const el = $(id); if (el) el.addEventListener('change', (e) => { fn(e.target.value); renderCalculator(); }); };
  bindAdv('in-format', (v) => { state.input.ticketFormat = v; });
  bindAdv('in-short-start', (v) => { state.input.avoidShortStart = v === 'avoid'; });
  bindAdv('in-step-free', (v) => { state.input.stepFree = v === 'step-free'; });

  const selectDaysBtn = (btn) => {
    if (state.input.daysLabel === btn.dataset.days) return;
    state.input.daysLabel = btn.dataset.days;
    renderCalculator();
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
    renderCalculator();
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
    renderCalculator();
  });

  // Search toggle for both From and To station pickers
  for (const which of ['from', 'to']) {
    const other = which === 'from' ? 'to' : 'from';
    $(`toggle-search-${which}`).addEventListener('click', () => {
      const isOpen = $(`toggle-search-${which}`).getAttribute('aria-pressed') === 'true';
      if (!isOpen) setStationSearchMode(other, false, false);
      setStationSearchMode(which, !isOpen, isOpen);
    });

    $(`search-${which}`).addEventListener('input', () => {
      renderStationSearchResults(which);
    });

    $(`search-${which}`).addEventListener('keydown', (e) => {
      const searchEl = $(`search-${which}`);
      const container = $(`results-${which}`);
      const items = [...container.querySelectorAll('button[data-pick-station]')];
      if (e.key === 'Escape') {
        e.preventDefault();
        setStationSearchMode(which, false, true);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (items.length === 0) return;
        e.preventDefault();
        const cur = items.findIndex((el) => el.classList.contains('is-active'));
        const next =
          e.key === 'ArrowDown'
            ? (cur + 1 + items.length) % items.length
            : (cur - 1 + items.length) % items.length;
        items.forEach((el, idx) => {
          const isNext = idx === next;
          el.classList.toggle('is-active', isNext);
          el.setAttribute('aria-selected', String(isNext));
        });
        if (items[next].id) searchEl.setAttribute('aria-activedescendant', items[next].id);
        items[next].scrollIntoView({ block: 'nearest' });
        return;
      }
      if (e.key === 'Enter' && items.length > 0) {
        e.preventDefault();
        const active = items.find((el) => el.classList.contains('is-active')) || items[0];
        applyStationSearchPick(which, active.dataset.pickStation, active.dataset.pickTflName || null);
      }
    });

    $(`results-${which}`).addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-pick-station]');
      if (!btn) return;
      applyStationSearchPick(which, btn.dataset.pickStation, btn.dataset.pickTflName || null);
    });
  }

  // Dismiss open station search combobox on outside click
  document.addEventListener('click', (e) => {
    for (const which of ['from', 'to']) {
      if ($(`toggle-search-${which}`).getAttribute('aria-pressed') === 'true') {
        if (!e.target.closest(`.field[data-picker="${which}"]`)) {
          setStationSearchMode(which, false, false);
        }
      }
    }
  });

  // Interactive clickable & keyboard-focusable corridor stops
  const handleCorridorStop = (stopEl) => {
    const stnKey = stopEl?.dataset?.corStation;
    if (!stnKey) return;
    const stn = resolveStation(stnKey);
    if (!stn) return;
    const paygInfo = stn.oysterValid
      ? `Oyster and Contactless valid, weekly cap ${formatGBP(stn.paygWeeklyCap)}`
      : stn.contactlessValid
        ? `Contactless only, weekly cap ${formatGBP(stn.paygWeeklyCap)}`
        : 'Outside TfL Contactless (paper or e-ticket)';
    if (stnKey === state.input.from || stnKey === state.input.to) {
      announceStatus(`${stn.name} (${stn.crs}): ${paygInfo}.`);
      return;
    }
    const fromStn = resolveStation(state.input.from);
    const toStn = resolveStation(state.input.to);
    const clickedIsLondon = stn.route === 'CROSS' || stn.order === 0;
    const fromIsLondon = fromStn && (fromStn.route === 'CROSS' || fromStn.order === 0);
    const toIsLondon = toStn && (toStn.route === 'CROSS' || toStn.order === 0);
    let target = 'from';
    if (clickedIsLondon) {
      target = toIsLondon ? 'to' : fromIsLondon ? 'from' : 'to';
    } else {
      target = fromIsLondon && !toIsLondon ? 'to' : 'from';
    }
    state.input[target] = stnKey;
    state.input[target === 'from' ? 'fromTflName' : 'toTflName'] = null;
    renderCalculator();
    announceStatus(`Set ${target === 'from' ? 'From' : 'To'} station to ${stn.name} (${stn.crs}). ${paygInfo}.`);
  };

  $('corridor-diagram').addEventListener('click', (e) => {
    const stopEl = e.target.closest('.cor-stop-btn[data-cor-station]');
    if (!stopEl) return;
    handleCorridorStop(stopEl);
  });

  $('corridor-diagram').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const stopEl = e.target.closest('.cor-stop-btn[data-cor-station]');
    if (!stopEl) return;
    e.preventDefault();
    handleCorridorStop(stopEl);
  });

  $('btn-reset-inputs').addEventListener('click', () => {
    state.input = { ...DEFAULT_INPUT };
    setStationSearchMode('from', false);
    setStationSearchMode('to', false);
    for (const id of ['strategies-panel', 'details-corridor-charts', 'details-rules-notes']) {
      const el = $(id);
      if (el) el.open = false;
    }
    history.replaceState(null, '', '#calculator');
    setSearched(false);
    syncInputsToDom();
    requestAnimationFrame(() => {
      syncSegmentedThumb($('in-days'));
      syncSegmentedThumb($('in-type'));
    });
  });

  const btnSearchFares = $('btn-search-fares');
  if (btnSearchFares) {
    btnSearchFares.addEventListener('click', () => {
      setSearched(true);
      announceStatus('Fare comparison updated.');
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
      renderCalculator();
    }
  });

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

  // Chart mode toggle
  const selectChartModeBtn = (btn) => {
    if (state.chartMode === btn.dataset.chartMode) return;
    state.chartMode = btn.dataset.chartMode;
    $('chart-mode-toggle')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.chartMode === state.chartMode)));
    syncSegmentedThumb($('chart-mode-toggle'));
    renderCalculator();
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

  // Re-render corridor SVG, cost chart, and segmented thumb once progressive disclosure opens
  const detailsCorridorCharts = $('details-corridor-charts');
  if (detailsCorridorCharts) {
    detailsCorridorCharts.addEventListener('toggle', () => {
      if (!detailsCorridorCharts.open) return;
      const res = lastCalcResult || evaluateJourney(state.input);
      requestAnimationFrame(() => {
        renderCorridor(res);
        renderCalcChart(res);
        syncSegmentedThumb($('chart-mode-toggle'));
      });
    });
  }

  // Resync sliding thumbs when mobile journey options disclosure opens
  const calcOptionsDisclosure = $('calc-options-disclosure');
  if (calcOptionsDisclosure) {
    calcOptionsDisclosure.addEventListener('toggle', () => {
      if (!calcOptionsDisclosure.open) return;
      requestAnimationFrame(() => {
        syncSegmentedThumb($('in-days'));
        syncSegmentedThumb($('in-type'));
      });
    });
  }

  // Benchmark controls
  $('btn-load-mkc-calc').addEventListener('click', () => {
    state.input = { ...JOURNEY_PRESETS[1].input, fromTflName: null, toTflName: null };
    switchView('calculator');
    setSearched(true);
  });

  $('mkc-filter-boj').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-boj]');
    if (!btn) return;
    state.mkcBojFilter = btn.dataset.boj;
    $('mkc-filter-boj')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.boj === state.mkcBojFilter)));
    renderBenchmark();
  });
  initSegmentedKeyboard($('mkc-filter-boj'));

  // Fares DB controls
  $('fares-search').addEventListener('input', (e) => {
    state.faresFilter.search = e.target.value;
    renderFaresDb();
  });
  $('fares-route-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-route]');
    if (!btn) return;
    state.faresFilter.route = btn.dataset.route;
    $('fares-route-filter')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.route === state.faresFilter.route)));
    renderFaresDb();
  });
  initSegmentedKeyboard($('fares-route-filter'));

  const faresTypeSync = $('fares-type-sync');
  if (faresTypeSync) {
    faresTypeSync.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-type]');
      if (!btn || state.input.journeyType === btn.dataset.type) return;
      state.input.journeyType = btn.dataset.type;
      renderFaresDb();
    });
    initSegmentedKeyboard(faresTypeSync);
  }

  $('fares-window-filter').addEventListener('change', (e) => {
    state.faresFilter.window = e.target.value;
    renderFaresDb();
  });
  if ($('fares-format-filter')) {
    $('fares-format-filter').addEventListener('change', (e) => {
      state.faresFilter.format = e.target.value;
      renderFaresDb();
    });
  }
  $('fares-rc-sync').addEventListener('change', (e) => {
    state.input.railcard = e.target.value;
    renderFaresDb();
  });
  $('fares-tbody').addEventListener('click', (e) => {
    const resetBtn = e.target.closest('button[data-fares-reset]');
    if (!resetBtn) return;
    state.faresFilter.search = '';
    state.faresFilter.route = 'ALL';
    state.faresFilter.window = 'ALL';
    $('fares-search').value = '';
    state.faresFilter.format = 'ALL';
    $('fares-window-filter').value = 'ALL';
    if ($('fares-format-filter')) $('fares-format-filter').value = 'ALL';
    $('fares-route-filter')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.route === 'ALL')));
    renderFaresDb();
    announceStatus('Fares database filters reset.');
  });
  document.querySelectorAll('.sort-btn[data-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sort;
      if (state.faresFilter.sortKey === key) {
        state.faresFilter.sortDir = state.faresFilter.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.faresFilter.sortKey = key;
        state.faresFilter.sortDir = 'asc';
      }
      renderFaresDb();
    });
  });

  // Stations filter
  $('stations-route-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-route]');
    if (!btn) return;
    state.stationsRoute = btn.dataset.route;
    $('stations-route-filter')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.route === state.stationsRoute)));
    renderStations();
  });
  initSegmentedKeyboard($('stations-route-filter'));

  // TfL Zone Lookup controls
  $('zones-search').addEventListener('input', (e) => {
    state.zonesLookup.query = e.target.value;
    state.zonesLookup.limit = 50;
    renderZonesLookup();
  });

  $('zones-group-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-zgroup]');
    if (!btn) return;
    state.zonesLookup.zoneGroup = btn.dataset.zgroup;
    state.zonesLookup.limit = 50;
    $('zones-group-filter')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zgroup === state.zonesLookup.zoneGroup)));
    renderZonesLookup();
  });
  initSegmentedKeyboard($('zones-group-filter'));

  $('zones-line-filter').addEventListener('change', (e) => {
    state.zonesLookup.line = e.target.value;
    state.zonesLookup.limit = 50;
    renderZonesLookup();
  });

  $('btn-zones-more').addEventListener('click', () => {
    state.zonesLookup.limit += 100;
    renderZonesLookup();
  });

  $('anomalies-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-anomaly-idx]');
    const a = btn && anomaliesData?.anomalies[Number(btn.dataset.anomalyIdx)];
    if (!a) return;
    state.input = { ...state.input, ...a.input, fromTflName: null, toTflName: null };
    switchView('calculator');
    setSearched(true);
  });

  $('zonal-payg-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-zonal-idx]');
    const z = btn && anomaliesData?.zonalBeatsPayg?.[Number(btn.dataset.zonalIdx)];
    if (!z) return;
    state.input = { ...state.input, ...z.input, fromTflName: null, toTflName: null };
    switchView('calculator');
    setSearched(true);
  });

  $('zones-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-use-calc]');
    if (!btn) return;
    const target = btn.dataset.useTarget === 'to' ? 'to' : 'from';
    const calcVal = btn.dataset.useCalc;
    state.input[target] = calcVal;
    state.input[target === 'from' ? 'fromTflName' : 'toTflName'] = cleanTflName(calcVal, btn.dataset.useName);
    switchView('calculator');
    setSearched(true);
  });

  // Hash navigation
  window.addEventListener('hashchange', async () => {
    await readUrlState();
    switchView(state.view, false);
  });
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
    if (state.view === 'calculator') renderCalculator();
    else if (state.view === 'stations') renderStations();
    else if (state.view === 'zones') renderZonesLookup();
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

// ---------- Service Worker Registration ----------
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const { protocol, hostname } = window.location;
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
  if (protocol !== 'https:' && !isLocal) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore service worker registration errors
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}

// ---------- Boot ----------
registerServiceWorker();
const optionsDisclosure = $('calc-options-disclosure');
if (optionsDisclosure && window.matchMedia && window.matchMedia('(max-width: 960px)').matches) {
  optionsDisclosure.open = false;
}
populateControls();
initThemeToggle();
bindEvents();
(async () => {
  await readUrlState();
  switchView(state.view, false);
})();
