import {
  RAILCARDS,
  TRAVEL_WINDOWS,
  LONDON_ZONES_OPTIONS,
  DAYS_OPTIONS,
  JOURNEY_TYPES,
  STATIONS,
  STATION_BY_NAME,
  JOURNEY_PRESETS,
  MKC_BASELINES,
  MKC_COMPARISONS,
  MKC_PRACTICAL_NOTES,
} from './data.js?v=5';
import { evaluateJourney, calcWeeklyCurve, formatGBP } from './engine.js?v=5';
import {
  TFL_STATIONS,
  TFL_FEED_DATE,
  searchTflStations,
  searchUnifiedStations,
  resolveStation,
  getAllTflLines,
  getZoneTariff,
  mapTflStationToCalculator,
  getZoneChartCounts,
} from './tfl-lookup.js?v=5';

// ---------- Application State ----------
const DEFAULT_INPUT = { ...JOURNEY_PRESETS[0].input };
const SAVED_ROUTES_STORAGE_KEY = 'ticket-tapper-saved-routes:v1';
const LEGACY_SAVED_ROUTES_KEY = 'br-ticket-saved-routes:v1';
const THEME_STORAGE_KEY = 'ticket-tapper-theme';

function routeKey(input) {
  return [
    input.from,
    input.to,
    input.railcard,
    input.travelWindow,
    input.londonZones,
    input.daysLabel,
    input.journeyType,
  ].join('|');
}

function loadSavedRoutes() {
  try {
    const raw =
      window.localStorage.getItem(SAVED_ROUTES_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_SAVED_ROUTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        item.input &&
        typeof item.input.from === 'string' &&
        typeof item.input.to === 'string'
    );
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
  input: { ...DEFAULT_INPUT },
  savedRoutes: loadSavedRoutes(),
  chartMode: 'strategies',
  mkcBojFilter: 'all',
  faresFilter: {
    search: '',
    route: 'ALL',
    window: 'ALL',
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

// ---------- URL Hash / Query Serialization ----------
function readUrlState() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return;
  const [viewPart, queryPart] = raw.split('?');
  if (['calculator', 'benchmark', 'fares', 'stations', 'zones'].includes(viewPart)) {
    state.view = viewPart;
  }
  if (!queryPart) return;
  const params = new URLSearchParams(queryPart);
  const byCrs = (code) => STATIONS.find((s) => s.crs.toUpperCase() === String(code).toUpperCase())?.name;

  const from = params.get('from');
  const to = params.get('to');
  const resolveParam = (val) => {
    if (!val) return null;
    const direct = resolveStation(val);
    if (direct) return direct.id || direct.name;
    return byCrs(val);
  };
  if (from) state.input.from = resolveParam(from) || state.input.from;
  if (to) state.input.to = resolveParam(to) || state.input.to;
  if (params.get('rc') && RAILCARDS.some((r) => r.id === params.get('rc'))) state.input.railcard = params.get('rc');
  if (params.get('win') && TRAVEL_WINDOWS.some((w) => w.id === params.get('win'))) state.input.travelWindow = params.get('win');
  if (params.get('z') && LONDON_ZONES_OPTIONS.some((z) => z.id === params.get('z'))) state.input.londonZones = params.get('z');
  if (params.get('d') && DAYS_OPTIONS.some((d) => d.id === params.get('d'))) state.input.daysLabel = params.get('d');
  if (params.get('t') && JOURNEY_TYPES.some((t) => t.id === params.get('t'))) state.input.journeyType = params.get('t');
}

function buildShareUrl() {
  const encodeParam = (val) => {
    if (typeof val === 'string' && val.startsWith('NR:')) return val;
    return STATION_BY_NAME.get(val)?.crs || val;
  };
  const fromCrs = encodeParam(state.input.from);
  const toCrs = encodeParam(state.input.to);
  const params = new URLSearchParams({
    from: fromCrs,
    to: toCrs,
    rc: state.input.railcard,
    win: state.input.travelWindow,
    z: state.input.londonZones,
    d: state.input.daysLabel,
    t: state.input.journeyType,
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
function populateControls() {
  const groups = [
    { label: 'London Underground (Zones 1–3)', items: STATIONS.filter((s) => s.route === 'CROSS') },
    { label: 'WCML (London Euston – Milton Keynes)', items: STATIONS.filter((s) => s.route === 'WCML') },
    { label: "ECML (London King's Cross – Peterborough)", items: STATIONS.filter((s) => s.route === 'ECML') },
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

  renderSavedRoutes();

  $('zones-line-filter').innerHTML =
    '<option value="ALL">All lines</option>' +
    getAllTflLines()
      .map((l) => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`)
      .join('');
  $('zones-feed-stamp').textContent = `TfL feed ${TFL_FEED_DATE}`;
}

function syncSelectStationOption(selectEl, value) {
  selectEl.querySelectorAll('option[data-dynamic-nr]').forEach((o) => o.remove());
  if (typeof value === 'string' && value.startsWith('NR:')) {
    const stn = resolveStation(value);
    if (stn) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.dataset.dynamicNr = 'true';
      const shortZone = stn.zone === '3/Trams fare zone' ? '3' : stn.zone;
      opt.textContent = `${stn.crs} · ${stn.name} (NR · Z${shortZone})`;
      selectEl.prepend(opt);
    }
  }
}

function formatSavedRouteMeta(input) {
  const fromName = resolveStation(input.from)?.name || input.from;
  const toName = resolveStation(input.to)?.name || input.to;
  const shortWindow = String(input.travelWindow || '').replace(/^Weekday\s+/, '');
  const shortRailcard =
    input.railcard === 'None' ? 'Adult' : String(input.railcard || '').replace('Railcard', 'RC');
  return {
    label: `${fromName} → ${toName}`,
    sub: `${input.daysLabel} · ${shortWindow} · ${shortRailcard}`,
  };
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
  if (state.savedRoutes.length === 0) {
    list.innerHTML = `<p class="saved-routes-empty">No saved routes yet. Star a journey to save it here.</p>`;
    return;
  }
  const activeKey = routeKey(state.input);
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
  syncSelectStationOption($('in-from'), state.input.from);
  syncSelectStationOption($('in-to'), state.input.to);
  $('in-from').value = state.input.from;
  $('in-to').value = state.input.to;
  $('in-railcard').value = state.input.railcard;
  $('fares-rc-sync').value = state.input.railcard;
  $('in-window').value = state.input.travelWindow;
  $('in-zones').value = state.input.londonZones;

  $('in-days')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.days === state.input.daysLabel)));

  $('in-type')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.input.journeyType)));

  const activeKey = routeKey(state.input);
  $('preset-list')
    .querySelectorAll('button[data-saved-route]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.savedRoute === activeKey)));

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
    container.innerHTML = `<div class="empty-state">Origin (${escapeHtml(fromStn.crs)}) and destination (${escapeHtml(
      toStn.crs
    )}) are on different lines. Choose two WCML stations, two ECML stations, or a London Zone (1–3).</div>`;
    return;
  }

  if (route === 'CROSS') {
    titleEl.textContent =
      fromStn.isNr || toStn.isNr
        ? `London NR & Tube (${fromStn.crs} to ${toStn.crs})`
        : `London Underground (${fromStn.crs} to ${toStn.crs})`;
  } else {
    titleEl.textContent =
      corridor.route === 'WCML'
        ? `WCML corridor (${fromStn.crs} to ${toStn.crs})`
        : `ECML corridor (${fromStn.crs} to ${toStn.crs})`;
  }

  const n = stations.length;
  const w = Math.max(580, n * 58);
  const h = 78;
  const padX = 28;
  const trackY = 38;
  const xOf = (idx) => padX + (idx * (w - padX * 2)) / Math.max(1, n - 1);

  const idxOfOrder = (ord) => stations.findIndex((s) => s.order === ord);
  const loIdx = idxOfOrder(corridor.lowOrder);
  const hiIdx = idxOfOrder(corridor.highOrder);
  const oysterIdx = idxOfOrder(corridor.oysterLastOrder);
  const contactlessIdx = idxOfOrder(corridor.contactlessLastOrder);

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
      `<text class="cor-boundary-label" x="${bx}" y="11" text-anchor="middle">Oyster limit</text>`
    );
  }
  if (contactlessIdx >= 0 && contactlessIdx < n - 1) {
    const bx = (xOf(contactlessIdx) + xOf(contactlessIdx + 1)) / 2;
    parts.push(`<line x1="${bx}" x2="${bx}" y1="14" y2="54" class="cor-boundary"/>`);
    parts.push(
      `<text class="cor-boundary-label" x="${bx}" y="11" text-anchor="middle">Contactless limit</text>`
    );
  }

  // Station dots & CRS labels
  stations.forEach((s, i) => {
    const cx = xOf(i);
    const isEndpoint = s.order === corridor.lowOrder || s.order === corridor.highOrder;
    const isBetween = loIdx >= 0 && hiIdx >= 0 && i > loIdx && i < hiIdx;
    const isOverhangEnd = corridor.shortStartOverhang && s.order === corridor.shortStartOverhang.toOrder;

    const r = isEndpoint ? 6 : isOverhangEnd ? 4.5 : 3.5;
    const stopClass = isEndpoint ? ' is-end' : isOverhangEnd ? ' is-overhang' : isBetween ? ' is-between' : '';

    parts.push(
      `<g class="cor-stop${stopClass}" style="--i:${i}"><title>${escapeHtml(s.name)} (${s.crs}) · ${
        s.oysterValid ? 'Oyster & Contactless' : s.contactlessValid ? 'Contactless only' : 'Paper / e-ticket only'
      }</title>`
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
        colour: tok('--chart-1', '#1f5f7a'),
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
      colour: tok('--chart-1', '#1f5f7a'),
      mutedColour: tok('--chart-muted', '#c2b8a5'),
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

    window.Charts.line(stage, {
      labels: curve.labels,
      series: curve.series.map((s, idx) => ({
        ...s,
        colour: idx === 0 ? tok('--chart-1', '#1f5f7a') : tok('--chart-2', '#7a7366'),
      })),
      height: 212,
      format: gbpFmt,
      tickFormat: gbpTick,
      reference: ref,
      legend: legendSlot,
    });

    noteEl.textContent = curve.capValue
      ? `Contactless caps automatically at £${curve.capValue.toFixed(2)} Mon–Sun (${result.outerStation.crs}); paper tickets scale linearly.`
      : `${result.outerStation.name} (${result.outerStation.crs}) is outside TfL Contactless; showing paper ticket scaling.`;
  }
}

// ---------- Render Calculator View ----------
function renderCalculator() {
  syncInputsToDom();
  const res = evaluateJourney(state.input);

  // Verdict subtitle + verify link
  $('calc-verdict-sub').textContent = res.verdict;
  $('btn-verify-brfares').href = res.links[0].url;

  // Zones hint when a London Zone is selected
  $('zones-hint').textContent =
    res.lowOrder === 0
      ? 'London Zone cross-London tickets include Tube transfer; Zones 1–6 add-on is £0.00.'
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
        <button type="button" class="btn compact notice-banner-btn" data-switch-tube="${escapeHtml(tip.calcZone)}" data-switch-which="${escapeHtml(tip.which)}">
          Switch to ${escapeHtml(tip.tubeName)} (${escapeHtml(tip.calcZone)})
        </button>
      </div>
    `;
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
  replay($('calc-verdict-sub'));

  // Corridor diagram
  renderCorridor(res);

  // Strategies table & mobile stacked list
  $('strategies-meta').textContent = `${res.input.railcard} · ${res.input.travelWindow} · ${res.input.journeyType}`;
  $('th-weekly').textContent = res.days > 1 ? `Total (${res.input.daysLabel})` : 'Total (1d)';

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

      return `
        <tr class="${isWin ? 'is-winner' : ''}">
          <td>
            <div class="strategy-name">${escapeHtml(opt.label)}</div>
            ${isWin ? '<div style="margin-top:4px;"><span class="pill pos">Cheapest</span></div>' : ''}
          </td>
          <td>
            <div class="${available ? 'strategy-ticket' : 'strategy-na'}">${escapeHtml(opt.ticket)}</div>
            ${opt.route ? `<div class="strategy-route">${escapeHtml(opt.route)}</div>` : ''}
            ${opt.notes ? `<div class="strategy-note">${escapeHtml(opt.notes)}</div>` : ''}
          </td>
          <td style="white-space:nowrap; color: var(--muted);">${opt.operator ? escapeHtml(opt.operator) : '—'}</td>
          <td class="n num">${available ? formatGBP(opt.daily) : '<span class="strategy-na">—</span>'}</td>
          <td class="n num ${available ? 'money' : 'strategy-na'}">
            ${available ? formatGBP(opt.weekly) : '—'}
            ${!isWin && pillHtml ? `<div>${pillHtml}</div>` : ''}
          </td>
        </tr>
      `;
    })
    .join('');

  $('strategies-mobile').innerHTML = res.options
    .map((opt) => {
      const isWin = res.winner && res.winner.id === opt.id;
      const available = opt.weekly != null;
      return `
        <div class="strategy-card ${isWin ? 'is-winner' : ''}">
          <div class="strategy-card-top">
            <div class="strategy-name">
              <span>${escapeHtml(opt.label)}</span>
              ${isWin ? '<span class="pill pos">Cheapest</span>' : ''}
            </div>
            <div class="strategy-card-price">
              <span class="wk">${available ? formatGBP(opt.weekly) : '—'}</span>
              ${available && res.days > 1 ? `<span class="day">${formatGBP(opt.daily)}/day</span>` : ''}
            </div>
          </div>
          <div class="${available ? 'strategy-ticket' : 'strategy-na'}" style="margin-top:4px;">${escapeHtml(opt.ticket)}</div>
          ${opt.route ? `<div class="strategy-route">${escapeHtml(opt.route)} · ${escapeHtml(opt.operator)}</div>` : ''}
          ${opt.notes ? `<div class="strategy-note">${escapeHtml(opt.notes)}</div>` : ''}
        </div>
      `;
    })
    .join('');

  // Chart
  renderCalcChart(res);

  // Rules & Verification panels
  $('rules-route-tag').textContent = res.route === 'MISMATCH' ? 'Cross-route' : `${res.route} · ${res.fromStn.crs}–${res.toStn.crs}`;
  $('calc-practical-note').textContent = res.practicalNote;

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

  $('mkc-baselines-tbody').innerHTML = MKC_BASELINES.map(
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

  const rows = MKC_COMPARISONS.filter((c) => {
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
  $('fares-sub').textContent = `69 verified fares · Effective prices calculated for ${state.input.railcard}, ${state.input.travelWindow}, ${state.input.journeyType}.`;
  $('fares-rc-sync').value = state.input.railcard;

  const q = state.faresFilter.search.trim().toLowerCase();
  let rows = res.pricedFares.filter((f) => {
    if (state.faresFilter.route !== 'ALL' && f.route !== state.faresFilter.route) return false;
    if (state.faresFilter.window !== 'ALL' && f.travelWindow !== state.faresFilter.window) return false;
    if (q) {
      const hay = `${f.route} ${f.origin} ${f.destination} ${f.ticketType} ${f.operator} ${f.validityCode} ${f.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  rows = rows.sort((a, b) => {
    const av = state.faresFilter.sortKey === 'base' ? a.baseAdultFare : a.effectivePrice;
    const bv = state.faresFilter.sortKey === 'base' ? b.baseAdultFare : b.effectivePrice;
    return state.faresFilter.sortDir === 'asc' ? av - bv : bv - av;
  });

  $('fares-count').textContent = `${rows.length} of ${res.pricedFares.length} fares`;

  if (rows.length === 0) {
    $('fares-tbody').innerHTML = `<tr><td colspan="8"><div class="empty-state">No fares match your current search and filter criteria.</div></td></tr>`;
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
      return `
        <tr>
          <td><span class="crs-tag">${escapeHtml(f.route)}</span></td>
          <td>
            <div style="font-weight:500;">${escapeHtml(f.origin)} → ${escapeHtml(f.destination)}${tcBadge}</div>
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
  const rows = STATIONS.filter((s) => (filter === 'ALL' ? true : s.route === filter));
  $('stations-count').textContent = `${rows.length} stations`;
  $('stations-chart-title').textContent =
    filter === 'ALL'
      ? 'Mon–Sun Contactless weekly cap across WCML, ECML and Zones 1–3'
      : filter === 'CROSS'
        ? 'Mon–Sun Contactless weekly cap for London Zones 1–3'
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
      colour: tok('--chart-1', '#1f5f7a'),
      mutedColour: tok('--chart-muted', '#c2b8a5'),
      height: 190,
      format: (v) => `£${Number(v).toFixed(2)}`,
      tickFormat: (v) => `£${v}`,
      annotations: [
        {
          at: maxIdx,
          label: `Max cap ${chartStations[maxIdx].crs}: £${maxCap.toFixed(2)}`,
          short: `£${maxCap.toFixed(0)}`,
          colour: tok('--chart-1', '#1f5f7a'),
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
  const { query, zoneGroup, line, limit } = state.zonesLookup;
  const matches = searchTflStations({ query, zoneGroup, line });
  $('zones-count').textContent =
    matches.length === TFL_STATIONS.length
      ? `${TFL_STATIONS.length} stations`
      : `${matches.length} of ${TFL_STATIONS.length} stations`;

  // Distribution bar chart
  if (state.view === 'zones') {
    const buckets = getZoneChartCounts();
    const labels = buckets.map((b) => b.label);
    const values = buckets.map((b) => b.count);
    const hiIdx =
      zoneGroup === '1'
        ? 0
        : zoneGroup === '2'
          ? 1
          : zoneGroup === '2/3'
            ? 2
            : zoneGroup === '3'
              ? 3
              : zoneGroup === '4-6'
                ? [4, 5, 6]
                : zoneGroup === '7+'
                  ? 7
                  : [0, 1, 2, 3];

    window.Charts.bars($('zones-dist-chart'), {
      labels,
      values,
      highlight: hiIdx,
      colour: tok('--chart-1', '#1f5f7a'),
      mutedColour: tok('--chart-muted', '#c2b8a5'),
      height: 170,
      xAt: labels.map((_, i) => i),
      format: (v) => `${v} stations`,
      tickFormat: (v) => `${v}`,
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
      const zoneLabel = /tram|outside/i.test(s.zone) ? s.zone : `Zone ${s.zone}`;
      const pillClass = mapped ? 'pill pos' : 'pill';
      const actionHtml = mapped
        ? `<button type="button" class="btn compact" data-use-calc="${escapeHtml(mapped.calcStation)}">${escapeHtml(
            mapped.actionLabel
          )}</button>`
        : `<span class="strategy-na" title="Calculator covers Zones 1–3, WCML, and ECML">Zone ${escapeHtml(s.zone)}</span>`;

      return `
        <tr>
          <td>
            <div style="font-weight:500;">${escapeHtml(s.name)}</div>
            ${s.postcode ? `<div style="margin-top:2px;"><span class="crs-tag">${escapeHtml(s.postcode)}</span></div>` : ''}
          </td>
          <td><span class="${pillClass}">${escapeHtml(zoneLabel)}</span></td>
          <td style="font-size:13px; color:var(--muted);">${s.linesText ? escapeHtml(s.linesText) : '—'}</td>
          <td style="font-size:13px;">
            <div class="num">${escapeHtml(tariff.summary)}</div>
            <div class="strategy-route num">${escapeHtml(tariff.cap)}</div>
          </td>
          <td class="n">${actionHtml}</td>
        </tr>
      `;
    })
    .join('');
}

// ---------- Inline Station Search Toggle (From & To pickers) ----------
function setStationSearchMode(which, open) {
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

  if (open) {
    searchEl.value = '';
    renderStationSearchResults(which);
    searchEl.focus();
  }
}

function renderStationSearchResults(which) {
  const q = $(`search-${which}`).value.trim();
  const container = $(`results-${which}`);
  if (!q) {
    container.innerHTML = `<div class="quick-zone-empty">Type any WCML, ECML, London NR or Tube station, CRS code, or postcode.</div>`;
    return;
  }
  const matches = searchUnifiedStations(q, 8);
  if (matches.length === 0) {
    container.innerHTML = `<div class="quick-zone-empty">No matching station found for "${escapeHtml(q)}".</div>`;
    return;
  }
  let firstSelectable = true;
  container.innerHTML = matches
    .map((m) => {
      const activeClass = m.calcStation && firstSelectable ? ' is-active' : '';
      if (m.calcStation && firstSelectable) firstSelectable = false;
      return `
        <button type="button" class="quick-zone-item${activeClass}" ${
          m.calcStation ? `data-pick-station="${escapeHtml(m.calcStation)}"` : 'disabled'
        }>
          <span>
            <span class="quick-zone-name">${escapeHtml(m.name)}</span>
            <span class="quick-zone-meta">${escapeHtml(m.meta)}</span>
          </span>
          <span class="pill ${m.badgeTone}">${escapeHtml(m.badge)}</span>
        </button>
      `;
    })
    .join('');
}

function applyStationSearchPick(which, stationName) {
  state.input[which] = stationName;
  setStationSearchMode(which, false);
  renderCalculator();
}

// ---------- View Switching ----------
const VIEW_TITLES = {
  calculator: 'Fare calculator',
  benchmark: 'MKC–EUS benchmark',
  fares: 'Fares database',
  stations: 'Stations and caps',
  zones: 'TfL zone lookup',
};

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

  $('mobile-view-title').textContent = VIEW_TITLES[viewName] || 'Ticket Fares Tapper';

  if (closeDrawer) toggleMobileNav(false);

  if (viewName === 'calculator') renderCalculator();
  else if (viewName === 'benchmark') renderBenchmark();
  else if (viewName === 'fares') renderFaresDb();
  else if (viewName === 'stations') renderStations();
  else if (viewName === 'zones') renderZonesLookup();
}

function toggleMobileNav(open) {
  const sb = $('app-sidebar');
  const btn = $('menu-open');
  sb.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', String(open));
}

// ---------- Event Listeners ----------
function bindEvents() {
  // Primary nav
  document.querySelectorAll('.nav-item[data-view]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(el.dataset.view);
    });
  });

  // Mobile nav drawer
  $('menu-open').addEventListener('click', () => toggleMobileNav(true));
  $('menu-close').addEventListener('click', () => toggleMobileNav(false));

  // Saved routes (localStorage-backed)
  $('preset-list').addEventListener('click', (e) => {
    const removeBtn = e.target.closest('button[data-remove-route]');
    if (removeBtn) {
      const id = removeBtn.dataset.removeRoute;
      state.savedRoutes = state.savedRoutes.filter((r) => r.id !== id);
      persistSavedRoutes();
      renderSavedRoutes();
      syncFavouriteButton();
      return;
    }
    const btn = e.target.closest('button[data-saved-route]');
    if (!btn) return;
    const saved = state.savedRoutes.find((r) => r.id === btn.dataset.savedRoute);
    if (!saved) return;
    state.input = { ...saved.input };
    switchView('calculator');
  });

  // Calculator inputs
  $('in-from').addEventListener('change', (e) => {
    state.input.from = e.target.value;
    renderCalculator();
  });
  $('in-to').addEventListener('change', (e) => {
    state.input.to = e.target.value;
    renderCalculator();
  });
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

  $('in-days').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-days]');
    if (!btn) return;
    state.input.daysLabel = btn.dataset.days;
    renderCalculator();
  });

  $('in-type').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-type]');
    if (!btn) return;
    state.input.journeyType = btn.dataset.type;
    renderCalculator();
  });

  $('btn-swap').addEventListener('click', () => {
    setStationSearchMode('from', false);
    setStationSearchMode('to', false);
    const prevFrom = state.input.from;
    state.input.from = state.input.to;
    state.input.to = prevFrom;
    renderCalculator();
  });

  // Search toggle for both From and To station pickers
  for (const which of ['from', 'to']) {
    const other = which === 'from' ? 'to' : 'from';
    $(`toggle-search-${which}`).addEventListener('click', () => {
      const isOpen = $(`toggle-search-${which}`).getAttribute('aria-pressed') === 'true';
      if (!isOpen) setStationSearchMode(other, false);
      setStationSearchMode(which, !isOpen);
    });

    $(`search-${which}`).addEventListener('input', () => {
      renderStationSearchResults(which);
    });

    $(`search-${which}`).addEventListener('keydown', (e) => {
      const container = $(`results-${which}`);
      const items = [...container.querySelectorAll('button[data-pick-station]')];
      if (e.key === 'Escape') {
        e.preventDefault();
        setStationSearchMode(which, false);
        $(`in-${which}`).focus();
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
        items.forEach((el, idx) => el.classList.toggle('is-active', idx === next));
        items[next].scrollIntoView({ block: 'nearest' });
        return;
      }
      if (e.key === 'Enter' && items.length > 0) {
        e.preventDefault();
        const active = items.find((el) => el.classList.contains('is-active')) || items[0];
        applyStationSearchPick(which, active.dataset.pickStation);
      }
    });

    $(`results-${which}`).addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-pick-station]');
      if (!btn) return;
      applyStationSearchPick(which, btn.dataset.pickStation);
    });
  }

  $('btn-reset-inputs').addEventListener('click', () => {
    state.input = { ...DEFAULT_INPUT };
    renderCalculator();
  });

  $('calc-special-banner').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-switch-tube]');
    if (!btn) return;
    const which = btn.dataset.switchWhich;
    const calcZone = btn.dataset.switchTube;
    if (which === 'from' || which === 'to') {
      state.input[which] = calcZone;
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
      state.savedRoutes.splice(existingIdx, 1);
    } else {
      const { label, sub } = formatSavedRouteMeta(state.input);
      state.savedRoutes.unshift({
        id,
        label,
        sub,
        input: { ...state.input },
      });
    }
    persistSavedRoutes();
    renderSavedRoutes();
    syncFavouriteButton();
  });

  // Chart mode toggle
  $('chart-mode-toggle').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-chart-mode]');
    if (!btn) return;
    state.chartMode = btn.dataset.chartMode;
    $('chart-mode-toggle')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.chartMode === state.chartMode)));
    renderCalculator();
  });

  // Benchmark controls
  $('btn-load-mkc-calc').addEventListener('click', () => {
    state.input = { ...JOURNEY_PRESETS[1].input };
    switchView('calculator');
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
  $('fares-window-filter').addEventListener('change', (e) => {
    state.faresFilter.window = e.target.value;
    renderFaresDb();
  });
  $('fares-rc-sync').addEventListener('change', (e) => {
    state.input.railcard = e.target.value;
    renderFaresDb();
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

  $('zones-line-filter').addEventListener('change', (e) => {
    state.zonesLookup.line = e.target.value;
    state.zonesLookup.limit = 50;
    renderZonesLookup();
  });

  $('btn-zones-more').addEventListener('click', () => {
    state.zonesLookup.limit += 100;
    renderZonesLookup();
  });

  $('zones-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-use-calc]');
    if (!btn) return;
    state.input.from = btn.dataset.useCalc;
    switchView('calculator');
  });

  // Hash navigation
  window.addEventListener('hashchange', () => {
    readUrlState();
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
    const nextAction = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    const labelText = isDark ? 'Light mode' : 'Dark mode';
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

// ---------- Boot ----------
populateControls();
readUrlState();
initThemeToggle();
bindEvents();
switchView(state.view, false);
