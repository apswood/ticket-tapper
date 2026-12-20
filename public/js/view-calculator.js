import {
  RAILCARDS,
  TRAVEL_WINDOWS,
  LONDON_ZONES_OPTIONS,
  DAYS_OPTIONS,
  JOURNEY_TYPES,
  STATIONS,
  STATION_BY_NAME,
  ROUTE_META,
  MAIN_ROUTES,
  FARE_PROVENANCE,
  DEFAULT_MAX_WALK_MIN,
  clampWalkMinutes,
  buildSafeExternalUrl,
} from './data.js';
import { evaluateJourney, evaluateWithNearbyAsync, calcWeeklyCurve, formatGBP } from './engine.js';
import { describeTravelDate, windowMismatchNote, formatTravelDate, parseInputValue, dayType, restrictionDay, minutesOfDay } from './travel-date.js';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  validateTflName,
  searchUnifiedStations,
  getPopularStationSuggestions,
  getTflStationsByName,
  mapZoneToCalcZone,
  resolveStation,
  tflPickZoneLabel,
} from './tfl-lookup.js';
import { mountUnifiedStationPicker } from './station-picker.js';
import {
  $,
  tok,
  replay,
  escapeHtml,
  announceStatus,
  syncSegmentedThumb,
  withCharts,
  emptyStateHtml,
} from './ui-utils.js';
import { renderCorridor } from './corridor-svg.js';
import { fromCalculatorInput, activeOptions } from './journey-state.js';
import { renderSeasonCallout } from './season-callout.js';
import { renderRailSplit } from './rail-splits.js';
export { renderCorridor };

let contextLinksModPromise = null;
let contextLinksGen = 0;

function scheduleContextualLinks(res) {
  const gen = ++contextLinksGen;
  if (!res || res.sameStation || res.walkingEgg) {
    const slot = $('calc-context-links');
    if (slot) {
      slot.hidden = true;
      slot.innerHTML = '';
    }
    return;
  }
  (contextLinksModPromise ||= import('./calc-context-links.js'))
    .then((m) => {
      if (gen === contextLinksGen) m.renderContextualLinks(res);
    })
    .catch(() => {});
}

const CTRL_RE = /[\u0000-\u001f\u007f]/;
const TONE_ALLOW = new Set(['pos', 'warn', 'accent', 'neutral']);
const safeTone = (t, fb = 'neutral') => (TONE_ALLOW.has(t) ? t : fb);
const fmtMoney = (v) => (Number.isFinite(v) ? formatGBP(v) : 'Check contactless');
const PROV_META = {
  [FARE_PROVENANCE.VERIFIED]: ['Verified fare', 'pos'],
  [FARE_PROVENANCE.ZONE_ESTIMATE]: ['Zone estimate', 'neutral'],
  [FARE_PROVENANCE.CHECK_CONTACTLESS]: ['Check contactless', 'warn'],
};
const SF_TEXT = {
  full: 'Step-free',
  partial: 'Partial step-free',
  none: 'Not step-free',
  unknown: 'Step-free not confirmed',
};
const TX_TEXT = {
  'same-station': 'Same station',
  'walk-transfer': 'Walk between stations',
  'free-out-of-station': 'Free transfer outside barriers',
};
const TFL_LOOKUP_API = {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  validateTflName,
  searchUnifiedStations,
  getPopularStationSuggestions,
  getTflStationsByName,
};

export const isTflZone = (v) =>
  typeof v === 'string' && (v.startsWith('TfL Zone ') || STATION_BY_NAME.get(v)?.route === 'CROSS');

export const cleanTflName = (v, n) => {
  if (typeof n !== 'string' || n.length > 80 || CTRL_RE.test(n)) return null;
  const t = n.trim();
  if (!t || t === v || !isTflZone(v)) return null;
  return isTflZonesLoaded() ? validateTflName(t) : t;
};

/** Resolves 'Now' travel window from local clock using travel-date helpers. */
export function resolveEffectiveWindow(win, now = new Date()) {
  if (win && win !== 'Now') return win;
  if (restrictionDay(now) === 'bh' || dayType(now) === 'weekend') return 'Weekend';
  const m = minutesOfDay(now);
  if ((m >= 390 && m < 570) || (m >= 960 && m < 1140)) return 'Weekday Peak';
  if ((m >= 660 && m < 960) || m >= 1140) return 'Weekday Super Off-Peak';
  return 'Weekday Off-Peak';
}

const nowLabel = (eff) => `Now: ${eff === 'Weekend' ? 'Weekend' : eff.replace(/^Weekday\s+/, 'Weekday ').replace('Off-Peak', 'off-peak').replace('Peak', 'peak').replace('Super ', 'super ')}`;

const effectiveInput = (input) => {
  const effWin = resolveEffectiveWindow(input.travelWindow);
  return effWin === input.travelWindow ? input : { ...input, travelWindow: effWin };
};
const openStrategies = new Set();
const pickers = { from: null, to: null };
let lastCalcResult = null;
let asyncToken = 0;
let undoWalkState = null;

function setProvenancePill(prov) {
  const el = $('kpi-provenance-pill');
  if (!el) return;
  const [label, tone] = PROV_META[prov] || PROV_META[FARE_PROVENANCE.CHECK_CONTACTLESS];
  el.textContent = label;
  el.className = `pill ${safeTone(tone)} kpi-best-pill`;
}

function setHrefSafe(el, rawUrl, fallback = null) {
  if (!el) return;
  const safe = buildSafeExternalUrl(rawUrl) || (fallback ? buildSafeExternalUrl(fallback) : null);
  if (safe) {
    el.href = safe;
    el.rel = 'noopener noreferrer';
    el.hidden = false;
  } else {
    el.removeAttribute('href');
    el.hidden = true;
  }
}

function stationDisplayLabel(val, tflName = null) {
  if (tflName) return tflName;
  const stn = resolveStation(val);
  return stn?.name || String(val || '').replace(/^NR:/, '');
}

function stepFreeLabel(sf, name = '') {
  const base = Object.hasOwn(SF_TEXT, sf) ? SF_TEXT[sf] : SF_TEXT.unknown;
  return sf === 'unknown' && /paddington/i.test(name)
    ? `${base} (Elizabeth line & NR step-free; Bakerloo isn't)`
    : base;
}

export function populateCalculatorControls() {
  const groups = [
    { label: 'TfL Zones 1–6', items: STATIONS.filter((s) => s.route === 'CROSS') },
    ...MAIN_ROUTES.map((r) => ({ label: ROUTE_META[r].long, items: STATIONS.filter((s) => s.route === r) })),
  ];
  const optHtml = groups
    .map(
      (g) =>
        `<optgroup label="${escapeHtml(g.label)}">${g.items
          .map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.route === 'CROSS' ? s.name : `${s.crs} · ${s.name}`)}</option>`)
          .join('')}</optgroup>`
    )
    .join('');
  const blankOpt = '<option value="">Choose station</option>';
  $('in-from').innerHTML = blankOpt + optHtml;
  $('in-to').innerHTML = blankOpt + optHtml;
  $('in-railcard').innerHTML = RAILCARDS.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`).join('');
  $('in-window').innerHTML =
    '<option value="Now">Now</option>' +
    TRAVEL_WINDOWS.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.label)}</option>`).join('');
  $('in-zones').innerHTML = LONDON_ZONES_OPTIONS.map((z) => `<option value="${escapeHtml(z.id)}">${escapeHtml(z.label)}</option>`).join('');
  $('in-days').innerHTML = DAYS_OPTIONS.map(
    (d) => `<button type="button" data-days="${escapeHtml(d.id)}" aria-pressed="false">${escapeHtml(d.short)}</button>`
  ).join('');
  $('in-type').innerHTML = JOURNEY_TYPES.map(
    (t) => `<button type="button" data-type="${escapeHtml(t.id)}" aria-pressed="false">${escapeHtml(t.short)}</button>`
  ).join('');
}

function syncSelectStationOption(selectEl, value, tflName = null) {
  selectEl.querySelectorAll('option[data-dynamic-nr], option[data-dynamic-tfl]').forEach((o) => o.remove());
  if (typeof value === 'string' && value.startsWith('NR:')) {
    const stn = resolveStation(value);
    if (stn) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.dataset.dynamicNr = 'true';
      opt.textContent = `${stn.name} (Z${String(stn.zone || '').replace(/\/Trams fare zone$/i, '')})`;
      selectEl.prepend(opt);
    }
    return;
  }
  const tfl = cleanTflName(value, tflName);
  if (tfl) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.dataset.dynamicTfl = 'true';
    opt.textContent = `${tfl} · ${tflPickZoneLabel(value, tfl) || value}`;
    selectEl.prepend(opt);
  }
}

const OPTIMISE_HINTS = {
  cheapest: 'Ranks by total price.',
  fastest: 'Ranks by arrival time.',
  simplest: 'Fewest tickets within 50p of the cheapest.',
};

let solverCapsPromise = null;
function loadSolverCaps() {
  if (!solverCapsPromise) {
    solverCapsPromise = import('./journey-solver.js').then((m) => m.solverCapabilities()).catch(() => ({ perTrain: false, buses: false }));
  }
  return solverCapsPromise;
}

// The count on "More options", and one removable chip for each option that is not at its default.
function syncOptionsSummary(input, savedRoutes = []) {
  const j = fromCalculatorInput(input);
  const active = activeOptions(j);
  const count = $('options-count');
  if (count) {
    count.hidden = active.length === 0;
    count.textContent = String(active.length);
    count.setAttribute('aria-label', `${active.length} option${active.length === 1 ? '' : 's'} changed`);
  }
  const pills = $('options-summary-pills');
  if (pills) pills.innerHTML = '';
  const chips = $('journey-chips');
  if (chips) {
    chips.hidden = active.length === 0;
    chips.innerHTML = active
      .map(
        (a) =>
          `<button type="button" class="journey-chip" data-clear-option="${escapeHtml(a.id)}" aria-label="Remove: ${escapeHtml(a.label)}"><span>${escapeHtml(a.label)}</span><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg></button>`
      )
      .join('');
  }
  const press = (id, attr, match) => {
    const el = $(id);
    if (!el) return;
    el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(match(b.dataset[attr]))));
  };
  press('in-travel-mode', 'mode', (v) => v === j.travelMode);
  const modeHint = $('travel-mode-hint');
  if (modeHint) {
    modeHint.textContent =
      j.travelMode === 'stepfree' ? 'Routes avoid stairs, with a slower walking pace.' : j.travelMode === 'commute' ? 'Pick one of your saved routes.' : '';
  }
  const commuteRow = $('commute-row');
  if (commuteRow) {
    commuteRow.hidden = j.travelMode !== 'commute';
    const routes = $('commute-routes');
    if (routes && !commuteRow.hidden) {
      const saved = savedRoutes || [];
      routes.innerHTML = saved.length
        ? saved.map((r) => `<button type="button" class="btn compact" data-commute-route="${escapeHtml(r.id)}">${escapeHtml(r.label)}</button>`).join('')
        : '<span class="hint">No saved routes yet. Search a journey, then star it.</span>';
    }
  }
  press('in-optimise', 'optimise', (v) => v === j.optimise);
  const hint = $('optimise-hint');
  if (hint) hint.textContent = OPTIMISE_HINTS[j.optimise];
  press('in-max-tickets', 'tickets', (v) => Number(v) === j.splits.maxTickets);
  press('in-max-changes', 'changes', (v) => (v === 'any' ? j.maxChanges === null : Number(v) === j.maxChanges));
  press('in-when-mode', 'when', (v) => (v === 'depart') === Boolean(input.travelDate));
  const allow = $('in-splits-allow');
  if (allow) allow.checked = j.splits.allow;
  $('in-max-tickets')?.querySelectorAll('button').forEach((b) => { b.disabled = !j.splits.allow; });
  const badge = $('splits-value-badge');
  if (badge) badge.textContent = j.splits.allow ? `Up to ${j.splits.maxTickets} tickets` : 'Off';
  const buses = $('in-buses');
  if (buses) buses.checked = j.buses;
  const vot = $('in-vot');
  if (vot) vot.value = String(j.valueOfTimePerHour);
  const dateInput = $('in-travel-date');
  if (dateInput) dateInput.hidden = !input.travelDate;
  loadSolverCaps().then((caps) => {
    const cap = caps.perTrain && Number.isFinite(caps.maxTickets) ? caps.maxTickets : 3;
    $('in-max-tickets')?.querySelectorAll('button').forEach((b) => { b.hidden = Number(b.dataset.tickets) > cap; });
    const busHint = $('buses-hint');
    if (busHint) busHint.textContent = caps.buses ? 'Adds bus legs to the price.' : 'Off by default. Bus fares are not priced yet.';
  });
}

export function syncCalculatorInputs(state, { onSyncSidebar } = {}) {
  const maxWalkMin = clampWalkMinutes(state.input.maxWalkMin, DEFAULT_MAX_WALK_MIN);
  state.input.maxWalkMin = maxWalkMin;
  syncSelectStationOption($('in-from'), state.input.from, state.input.fromTflName);
  syncSelectStationOption($('in-to'), state.input.to, state.input.toTflName);
  $('in-from').value = state.input.from;
  $('in-to').value = state.input.to;
  for (const which of ['from', 'to']) {
    const p = pickers[which];
    if (p && document.activeElement !== p.input) {
      const nextLbl = stationDisplayLabel(state.input[which], state.input[which === 'from' ? 'fromTflName' : 'toTflName']);
      if (p.input.value !== nextLbl) p.input.value = nextLbl;
    }
  }
  const hasBoth = Boolean(state.input.from && state.input.to);
  const submitBtn = $('btn-search-fares');
  if (submitBtn) submitBtn.disabled = !hasBoth;
  const journeyBtn = $('btn-compare-journey');
  if (journeyBtn) journeyBtn.disabled = !hasBoth;
  $('in-railcard').value = state.input.railcard;
  const faresRcSync = $('fares-rc-sync');
  if (faresRcSync) faresRcSync.value = state.input.railcard;
  $('in-window').value = state.input.travelWindow || 'Now';
  const windowHint = $('window-hint');
  if (windowHint) {
    if (state.input.travelWindow === 'Now') {
      windowHint.textContent = nowLabel(resolveEffectiveWindow('Now'));
    } else {
      const win = TRAVEL_WINDOWS.find((w) => w.id === state.input.travelWindow);
      windowHint.textContent = win?.mixed
        ? 'Priced with peak tickets. Split tickets use the real mix where available.'
        : '';
    }
  }
  $('in-zones').value = state.input.londonZones;

  const setVal = (id, v) => {
    const el = $(id);
    if (el) el.value = v;
  };
  setVal('in-format', state.input.ticketFormat || 'all');
  setVal('in-short-start', state.input.avoidShortStart ? 'avoid' : 'allow');
  setVal('in-step-free', state.input.stepFree ? 'step-free' : 'standard');
  setVal('in-travel-date', state.input.travelDate || '');
  const dateHint = $('travel-date-hint');
  if (dateHint) {
    const mismatch = windowMismatchNote(state.input);
    dateHint.textContent = state.input.travelDate ? [describeTravelDate(state.input), mismatch].filter(Boolean).join(' ') : '';
    dateHint.classList.toggle('hint-warn', Boolean(mismatch));
  }

  $('in-days').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.days === state.input.daysLabel)));
  if ($('days-value-badge')) $('days-value-badge').textContent = state.input.daysLabel;
  $('in-type').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.input.journeyType)));
  const walkEl = $('in-walk');
  if (walkEl) {
    walkEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.walk) === maxWalkMin)));
  }
  if ($('walk-value-badge')) $('walk-value-badge').textContent = maxWalkMin === 0 ? 'Off' : `${maxWalkMin} min`;
  if ($('walk-pace-hint')) {
    $('walk-pace-hint').textContent = state.input.stepFree
      ? 'Slower step-free pace (50 m/min)'
      : 'Standard pace (80 m/min)';
  }
  const faresTypeSync = $('fares-type-sync');
  if (faresTypeSync) {
    faresTypeSync.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.input.journeyType)));
  }

  syncOptionsSummary(state.input, state.savedRoutes);
  syncSegmentedThumb($('in-days'));
  syncSegmentedThumb($('in-type'));
  syncSegmentedThumb($('in-walk'));
  syncSegmentedThumb($('chart-mode-toggle'));
  onSyncSidebar?.();
}

/** The shared head above both views: landing or compact layout, the Tickets | Trains tabs, view-only controls. */
// Plain wording for the ticket trick the engine calls "Start / Finish Short".
function plainStrategyLabel(label) {
  return /^Start \/ Finish Short$/i.test(label) ? 'Cheaper by buying a shorter ticket' : label;
}

export function syncJourneyHead(state) {
  const head = $('journey-head');
  if (!head) return;
  const isTrains = state.view === 'planner';
  head.dataset.searched = String(state.hasSearched || isTrains);
  const tabs = $('journey-tabs-wrap');
  if (tabs) tabs.hidden = !(state.hasSearched || isTrains);
  for (const btn of document.querySelectorAll('[data-journey-view]')) {
    const on = btn.dataset.journeyView === state.view;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
  }
  for (const id of ['options-tickets-head', 'options-tickets-row']) {
    const el = $(id);
    if (el) el.hidden = isTrains;
  }
  const compare = $('btn-compare-journey');
  if (compare) compare.hidden = isTrains;
  const verify = $('btn-verify-brfares');
  if (verify) verify.hidden = isTrains;
  const actions = $('calc-title-actions');
  if (actions) actions.hidden = !state.hasSearched;
  // After a search the form folds into one line; Edit opens it again.
  const ready = Boolean(state.input.from && state.input.to) && (state.hasSearched || isTrains);
  const collapsed = ready && !state.editingJourney;
  head.dataset.collapsed = String(collapsed);
  const summary = $('journey-summary');
  if (summary) summary.hidden = !collapsed;
  if (collapsed) {
    const j = fromCalculatorInput(state.input);
    const n = activeOptions(j).length;
    const when = state.input.travelDate && parseInputValue(state.input.travelDate) ? formatTravelDate(parseInputValue(state.input.travelDate)) : 'Now';
    const parts = [
      `${stationDisplayLabel(state.input.from, state.input.fromTflName)} → ${stationDisplayLabel(state.input.to, state.input.toTflName)}`,
      when,
      j.travelMode === 'stepfree' ? 'Step-free' : '',
      n ? `${n} option${n === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    const text = $('journey-summary-text');
    if (text) text.textContent = parts.join(' · ');
  }
}

export function setCalculatorSearched(state, val) {
  state.hasSearched = Boolean(val);
  if (!state.hasSearched) undoWalkState = null;
  const calcView = $('view-calculator');
  if (calcView) calcView.dataset.searched = String(state.hasSearched);
  syncJourneyHead(state);
  if ($('search-results-region')) $('search-results-region').hidden = !state.hasSearched;
  if ($('calc-quick-picks')) $('calc-quick-picks').hidden = state.hasSearched;
  if ($('calc-quick-picks-wrap')) $('calc-quick-picks-wrap').hidden = state.hasSearched;
  const recentWrap = $('calc-recent-wrap');
  const recent = $('calc-recent');
  if (recentWrap && recent) recentWrap.hidden = state.hasSearched || recent.hidden;
}

function setStrategyExpanded(id, open) {
  const key = String(id);
  if (open) openStrategies.add(key);
  else openStrategies.delete(key);
  const panel = $('strategies-panel');
  if (!panel) return;
  panel.querySelectorAll('[data-strategy]').forEach((row) => {
    if (row.dataset.strategy !== key) return;
    row.classList.toggle('is-open', open);
    const btn = row.querySelector('.strategy-toggle');
    if (btn) {
      btn.setAttribute('aria-expanded', String(open));
      btn.title = open ? 'Hide details' : 'Show details';
    }
  });
}

// ---------- Charts ----------
export function renderCalcChart(result, chartMode) {
  const stage = $('calc-chart-stage');
  const legendSlot = $('calc-chart-legend');
  const noteEl = $('calc-chart-note');
  const titleEl = $('chart-panel-title');
  legendSlot.innerHTML = '';

  if (result.walkingEgg || result.route === 'MISMATCH' || result.sameStation) {
    titleEl.textContent = 'Cost by option';
    stage.innerHTML = emptyStateHtml(
      result.walkingEgg
        ? 'No ticket needed: this one is a walk.'
        : 'Pick two stations with direct fares to chart costs.'
    );
    noteEl.textContent = '';
    return;
  }

  const gbpFmt = (v) => fmtMoney(Number(v));
  const gbpTick = (v) => (v % 1 === 0 ? `£${v}` : `£${v.toFixed(0)}`);

  if (chartMode === 'strategies') {
    titleEl.textContent = result.days > 1 ? `Total cost (${result.input.daysLabel})` : 'Daily cost by option';
    const valid = result.options.filter((o) => Number.isFinite(o.weekly));
    if (!valid.length) {
      stage.innerHTML = emptyStateHtml('No comparable fares for this journey.');
      noteEl.textContent = '';
      return;
    }
    const barLabels = { direct: 'Direct', split: result.lowOrder === 0 ? 'Split' : 'Short-start', travelcard: 'Travelcard', contactless: 'Contactless' };
    const labels = valid.map((o) => barLabels[o.id] || o.shortLabel);
    const values = valid.map((o) => o.weekly);
    const winIdx = result.winner ? valid.findIndex((o) => o.id === result.winner.id) : 0;
    const annotations = winIdx >= 0
      ? [{ at: winIdx, label: `Best: ${gbpFmt(values[winIdx])}`, short: gbpFmt(values[winIdx]), colour: tok('--chart-1', '#1463c9') }]
      : [];
    const ref =
      result.outerStation.contactlessValid && result.days > 1 && Number.isFinite(result.outerStation.paygWeeklyCap) && result.outerStation.paygWeeklyCap <= Math.max(...values) * 1.25
        ? { value: result.outerStation.paygWeeklyCap, label: `Weekly cap ${gbpFmt(result.outerStation.paygWeeklyCap)}` }
        : null;

    withCharts((C) => C.bars(stage, {
      labels, values, highlight: winIdx,
      colour: tok('--chart-1', '#1463c9'), mutedColour: tok('--chart-muted', '#cbd5e1'),
      height: 212, format: gbpFmt, tickFormat: gbpTick, xAt: labels.map((_, i) => i), annotations, reference: ref,
      onSelect: (_d, idx) => {
        const opt = valid[idx];
        if (!opt) return;
        const panel = $('strategies-panel');
        if (panel) panel.open = true;
        if (opt.notes) setStrategyExpanded(opt.id, true);
        const target = panel?.querySelector(`[data-strategy="${CSS.escape ? CSS.escape(String(opt.id)) : String(opt.id)}"]`) || panel;
        if (target) {
          const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
          target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
        }
        announceStatus(`${opt.label}: ${gbpFmt(opt.weekly)}.`);
      },
    }));
    noteEl.textContent = result.savingsVsDirect > 0
      ? `${result.winner.shortLabel} saves ${gbpFmt(result.savingsVsDirect)} vs Direct (${result.input.daysLabel}).`
      : `${result.winner.shortLabel} is the lowest stored fare for this journey.`;
  } else {
    titleEl.textContent = '1–5 days vs weekly cap';
    const curve = calcWeeklyCurve(result.input);
    if (!curve.series.length) {
      stage.innerHTML = emptyStateHtml('Not enough fares to plot 1 to 5 days.');
      noteEl.textContent = '';
      return;
    }
    const ref = Number.isFinite(curve.capValue) ? { value: curve.capValue, label: `Mon–Sun cap ${formatGBP(curve.capValue)}` } : null;
    const lineSeries = curve.series.map((s, idx) => ({ ...s, colour: idx === 0 ? tok('--chart-1', '#1463c9') : tok('--chart-2', '#64748b') }));
    if (Array.isArray(curve.sevenDaySeries)) lineSeries.push({ name: '7-Day Season', values: curve.sevenDaySeries, colour: tok('--positive', '#137a4b'), dash: true });
    if (Array.isArray(curve.flexiWeekly)) lineSeries.push({ name: 'Flexi (8/28d)', values: curve.flexiWeekly, colour: tok('--chart-3', '#94a3b8'), dash: true });
    const activeX = Math.max(0, Math.min(curve.labels.length - 1, (result.days || 1) - 1));
    let crossover = null;
    if (Number.isFinite(curve.capValue) && curve.series.length) {
      const vals = curve.series[0].values || [];
      const capIdx = vals.findIndex((v, i) => v != null && v >= curve.capValue - 0.005 && (i === 0 || vals[i - 1] < curve.capValue - 0.005));
      if (capIdx >= 0) crossover = { x: capIdx, y: curve.capValue, label: `Cap hit (${curve.labels[capIdx]})`, short: `Cap ${curve.labels[capIdx]}`, colour: tok('--chart-1', '#1463c9') };
    }
    withCharts((C) => C.line(stage, {
      labels: curve.labels, series: lineSeries, height: 212, format: gbpFmt, tickFormat: gbpTick,
      reference: ref, legend: legendSlot, activeX, crossover,
    }));
    noteEl.textContent = Number.isFinite(curve.capValue)
      ? `Contactless caps at ${formatGBP(curve.capValue)} Mon–Sun (${result.outerStation.name}).`
      : `${result.outerStation.name} is outside London contactless.`;
  }
}

export function refreshCorridorAndCharts(state) {
  if (!state.hasSearched) return;
  lastCalcResult = lastCalcResult || evaluateJourney(state.input, { maxWalkMin: state.input.maxWalkMin });
  renderCorridor(lastCalcResult);
  renderCalcChart(lastCalcResult, state.chartMode);
}

export function renderCalculatorChartOnly(state) {
  if (!state.hasSearched) return;
  lastCalcResult = lastCalcResult || evaluateJourney(state.input, { maxWalkMin: state.input.maxWalkMin });
  renderCalcChart(lastCalcResult, state.chartMode);
}

// ---------- Undo Bar ----------
function renderUndoBar() {
  const el = $('calc-undo-bar');
  if (!el) return;
  if (!undoWalkState) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  el.innerHTML = `<span>Switched to <strong>${escapeHtml(undoWalkState.pickedLabel)}</strong></span><button type="button" class="btn compact" data-undo-walk="1">Undo</button>`;
}

// ---------- Nearby Cheaper Station Cards (lazy) ----------
function renderNearbySection(nb, fallbackTip, res, maxWalkMin) {
  const card = $('calc-nearby-card');
  const checked = $('calc-nearby-checked');
  const checkedBody = $('calc-nearby-checked-body');
  const checkedCount = $('nearby-checked-count');
  if (!card || !checked) return;

  if (!maxWalkMin) {
    card.hidden = true;
    card.innerHTML = '';
    checked.hidden = true;
    if (checkedBody) checkedBody.innerHTML = '';
    return;
  }

  const pick = nb?.directWalk || nb?.nearby?.[0] || null;
  if (pick && Number.isFinite(pick.savingPerDay) && pick.savingPerDay > 0) {
    const isCalm = Number.isFinite(pick.convenienceCostPerHrGbp) && pick.convenienceCostPerHrGbp < 5;
    const walkMin = Number.isFinite(pick.walkMin) ? Math.round(pick.walkMin) : 0;
    const isDirect = pick.which === 'directWalk';
    const costTxt = Number.isFinite(pick.convenienceCostPerHrGbp)
      ? `${formatGBP(pick.convenienceCostPerHrGbp)}/hr Convenience Cost`
      : 'No extra journey time';
    const sfTxt = stepFreeLabel(pick.stepFree, pick.name);
    const title = isDirect
      ? `Walk ${walkMin} min instead and save ${formatGBP(pick.savingPerDay)}`
      : `Walk ${walkMin} min to save ${formatGBP(pick.savingPerDay)}`;
    const destLabel = pick.displayName || pick.name || '';
    const subParts = [destLabel, costTxt, pick.distM && Number.isFinite(pick.distM) ? `${Math.round(pick.distM)} m` : ''].filter(Boolean);
    const warnNote = pick.stepFreeWarning ? ` · ${pick.stepFreeWarning}` : '';
    const side = pick.which === 'walkEnd' ? 'to' : 'from';
    const targetZone = pick.zone ? mapZoneToCalcZone(pick.zone) : null;
    const altId = pick.mode === 'National Rail' ? (pick.name ? `NR:${pick.name}` : '') : (targetZone || '');
    const btnHtml = !isDirect && altId && pick.name
      ? `<button type="button" class="btn compact" data-use-nearby-which="${escapeHtml(side)}" data-use-nearby-id="${escapeHtml(altId)}" data-use-nearby-name="${escapeHtml(pick.name)}">Use station</button>`
      : '';
    card.className = `calc-nearby-card${isCalm ? ' is-calm' : ''}`;
    card.hidden = false;
    card.innerHTML = `<div class="nearby-copy"><strong>${escapeHtml(title)}</strong><div class="nearby-meta">${escapeHtml(subParts.join(' · '))}</div><div class="nearby-sf">${escapeHtml(sfTxt + warnNote)}</div></div>${btnHtml}`;
  } else if (fallbackTip && Number.isFinite(fallbackTip.walkMin) && fallbackTip.walkMin <= maxWalkMin && Number.isFinite(fallbackTip.saving)) {
    const nrName = fallbackTip.which === 'from' ? res.fromStn.name : res.toStn.name;
    const periodText = res.days > 1 ? `${res.input.daysLabel} total` : 'trip';
    card.className = 'calc-nearby-card';
    card.hidden = false;
    card.innerHTML = `<div class="nearby-copy"><strong>Walk ${escapeHtml(String(Math.round(fallbackTip.walkMin)))} min to save ${escapeHtml(formatGBP(fallbackTip.saving))}</strong><div class="nearby-meta">${escapeHtml(fallbackTip.tubeName)} (${escapeHtml(fallbackTip.calcZone)}) · ~${escapeHtml(String(Math.round(fallbackTip.distM)))} m from ${escapeHtml(nrName)} · ${escapeHtml(periodText)} ${escapeHtml(formatGBP(fallbackTip.nrTotal))} → ${escapeHtml(formatGBP(fallbackTip.tubeTotal))}</div></div><button type="button" class="btn compact" data-use-nearby-which="${escapeHtml(fallbackTip.which)}" data-use-nearby-id="${escapeHtml(fallbackTip.calcZone)}" data-use-nearby-name="${escapeHtml(fallbackTip.tubeName)}">Use station</button>`;
  } else {
    card.hidden = true;
    card.innerHTML = '';
  }

  const extra = [...(nb?.nearby?.slice(1) || []), ...(nb?.suppressedNearby || [])];
  const barriers = nb?.blockedBarriers || [];
  const totalChecked = extra.length + barriers.length;
  if (!totalChecked || !checkedBody) {
    checked.hidden = true;
    if (checkedBody) checkedBody.innerHTML = '';
    return;
  }
  if (checkedCount) checkedCount.textContent = String(totalChecked);
  const rows = [
    ...extra.map((x) => {
      const sf = stepFreeLabel(x.stepFree, x.name);
      const cc = Number.isFinite(x.convenienceCostPerHrGbp) ? `${formatGBP(x.convenienceCostPerHrGbp)}/hr` : 'no extra time';
      return `<li><strong>${escapeHtml(x.displayName || x.name)}</strong> · ${escapeHtml(String(Math.round(x.walkMin || 0)))} min walk · saves ${escapeHtml(fmtMoney(x.savingPerDay))}/day (${escapeHtml(cc)}) · ${escapeHtml(sf)}</li>`;
    }),
    ...barriers.map((b) => `<li><strong>${escapeHtml(b.name || 'Blocked crossing')}</strong> · ${escapeHtml(b.reason || 'Detour too long or blocked crossing')}</li>`),
  ];
  checkedBody.innerHTML = `<ul class="nearby-checked-list">${rows.join('')}</ul>`;
  checked.hidden = false;
}

// ---------- Cross-Corridor / Intra-London Route Option Cards (lazy) ----------
function renderRouteOptionCards(cc, routeStripFn, res) {
  const box = $('calc-route-options');
  if (!box) return;
  if (!cc || !cc.ok || !Array.isArray(cc.options) || !cc.options.length) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }

  const bestSig = cc.cheapest?.signature;
  const roleLabel = (opt) => {
    if (cc.sameRoute) return 'Best route';
    if (opt.signature === cc.fastest?.signature) return 'Fastest';
    if (opt.signature === cc.cheapest?.signature) return 'Cheapest';
    return 'With walk';
  };

  const cardsHtml = cc.options.slice(0, 3).map((opt) => {
    const isBest = opt.signature === bestSig;
    const price = Number.isFinite(opt.totalGbp) ? formatGBP(opt.totalGbp) : 'Check contactless';
    const [provTxt, provTone] = PROV_META[opt.provenance] || PROV_META[FARE_PROVENANCE.CHECK_CONTACTLESS];
    const txLabel = TX_TEXT[opt.transferType] || '';
    const meta = [
      opt.viaLabel && `Via ${opt.viaLabel}`,
      opt.crossMins > 0 && `${Math.round(opt.crossMins)} min across London`,
      opt.walkMins > 0 && `${Math.round(opt.walkMins)} min walk`,
      txLabel,
    ].filter(Boolean).join(' · ');
    const strip = routeStripFn && Array.isArray(opt.legs) && opt.legs.length ? routeStripFn(opt.legs) : '';
    const pink = opt.pinkCardReaderStations?.length
      ? `<div class="ro-pink">${escapeHtml(`Tap a pink reader at ${opt.pinkCardReaderStations.join(', ')} to pay less`)}</div>`
      : '';
    const notes = (opt.transferNotes || []).slice(0, 2).map((n) => `<div class="ro-note">${escapeHtml(n)}</div>`).join('');
    return `<article class="ro-card${isBest ? ' is-best' : ''}"><div class="ro-head"><span class="ro-role">${escapeHtml(roleLabel(opt))}</span><span class="pill ${safeTone(provTone)}">${escapeHtml(provTxt)}</span></div><div class="ro-price num">${escapeHtml(price)}</div>${strip}${meta ? `<div class="ro-meta">${escapeHtml(meta)}</div>` : ''}${pink}${notes}</article>`;
  }).join('');

  const summaryHtml = cc.summary ? `<p class="ro-summary">${escapeHtml(cc.summary)}</p>` : '';
  const throughHtml = cc.throughTicketNote ? `<p class="ro-through-note">${escapeHtml(cc.throughTicketNote)}</p>` : '';
  box.innerHTML = `${summaryHtml}<div class="ro-grid">${cardsHtml}</div>${throughHtml}`;
  box.hidden = false;

  if (res.route === 'MISMATCH' && cc.cheapest) {
    const cheapPrice = Number.isFinite(cc.cheapest.totalGbp) ? formatGBP(cc.cheapest.totalGbp) : 'Check contactless';
    if ($('calc-special-banner')) {
      $('calc-special-banner').hidden = true;
      $('calc-special-banner').innerHTML = '';
    }
    $('kpi-win-label').textContent = cc.sameRoute ? 'Best route' : 'Cheapest route';
    $('kpi-win-val').innerHTML = `${escapeHtml(cheapPrice)}<small>${escapeHtml(res.days > 1 ? `/ ${res.input.daysLabel}` : '/ trip')}</small>`;
    $('kpi-win-sub').textContent = cc.cheapest.viaLabel ? `Via ${cc.cheapest.viaLabel}` : 'Across London';
    setProvenancePill(cc.provenance);
    if ($('mv-strategy')) $('mv-strategy').textContent = 'Best route';
    if ($('mv-cost')) $('mv-cost').textContent = cheapPrice;
    if ($('mv-sub')) $('mv-sub').textContent = cc.cheapest.viaLabel ? `Via ${cc.cheapest.viaLabel}` : 'Combined estimate';
    if (cc.singleLegWarning && $('calc-single-leg-banner') && !$('calc-single-leg-banner').textContent) {
      $('calc-single-leg-banner').hidden = false;
      $('calc-single-leg-banner').className = 'notice-banner';
      $('calc-single-leg-banner').innerHTML = '<strong>Single-leg pricing note</strong><p>Check whether a single through-ticket is cheaper than separate legs.</p>';
    }
  }
}

async function runLazyEnhancements(state, res, token) {
  const maxWalkMin = clampWalkMinutes(state.input.maxWalkMin, DEFAULT_MAX_WALK_MIN);
  const needRoute =
    !res.walkingEgg &&
    !res.sameStation &&
    (res.route === 'MISMATCH' || res.isPureTube || res.lowOrder === 0 || (res.fromStn.route === 'CROSS' && res.toStn.route === 'CROSS'));
  const effIn = effectiveInput(state.input);
  const needNearby = !res.walkingEgg && !res.sameStation && res.route !== 'MISMATCH' && maxWalkMin > 0;

  if (!needRoute) {
    const box = $('calc-route-options');
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }
  if (!needNearby) renderNearbySection(null, null, res, 0);

  if (!needRoute && !needNearby) return;
  try {
    const [nbRes, ccMod, lcMod] = await Promise.all([
      needNearby
        ? evaluateWithNearbyAsync({ ...effIn, maxWalkMin }, { maxWalkMin, stepFreeMode: Boolean(effIn.stepFree) }).catch(() => null)
        : Promise.resolve(null),
      needRoute ? import('./cross-corridor.js').catch(() => null) : Promise.resolve(null),
      needRoute ? import('./line-colours.js').catch(() => null) : Promise.resolve(null),
    ]);
    if (token !== asyncToken) return;
    if (needNearby) renderNearbySection(nbRes?.nearbyAlternatives || null, res.nearbyTubeTip, res, maxWalkMin);
    if (needRoute && ccMod?.composeCrossCorridorJourney) {
      const cc = ccMod.composeCrossCorridorJourney(res.fromStn, res.toStn, { ...effIn, maxWalkMin }, { maxWalkMin });
      renderRouteOptionCards(cc, lcMod?.routeStripHtml || null, res);
    }
  } catch {
    if (token === asyncToken && needNearby) renderNearbySection(null, res.nearbyTubeTip, res, maxWalkMin);
  }
}

// ---------- Main Calculator Render ----------
export function renderCalculator(state, { onSyncSidebar } = {}) {
  syncCalculatorInputs(state, { onSyncSidebar });
  if (!state.hasSearched || !state.input.from || !state.input.to) {
    const zonesHint = $('zones-hint');
    if (zonesHint) zonesHint.textContent = '';
    requestAnimationFrame(() => {
      syncSegmentedThumb($('in-days'));
      syncSegmentedThumb($('in-type'));
      syncSegmentedThumb($('in-walk'));
    });
    return;
  }

  const maxWalkMin = clampWalkMinutes(state.input.maxWalkMin, DEFAULT_MAX_WALK_MIN);
  const effIn = effectiveInput(state.input);
  const res = evaluateJourney({ ...effIn, maxWalkMin }, { maxWalkMin });
  lastCalcResult = res;
  const token = ++asyncToken;

  setHrefSafe($('btn-verify-brfares'), res.links?.[0]?.url, 'https://www.brfares.com/');

  const mvStrategy = $('mv-strategy');
  const mvCost = $('mv-cost');
  const mvSub = $('mv-sub');
  if (mvStrategy && mvCost && mvSub) {
    if (res.walkingEgg) {
      mvStrategy.textContent = 'Walk (free)';
      mvCost.textContent = '£0.00';
      mvSub.textContent = 'On foot · saves 100%';
    } else if (res.winner && Number.isFinite(res.winner.weekly)) {
      mvStrategy.textContent = plainStrategyLabel(res.winner.shortLabel);
      mvCost.textContent = formatGBP(res.winner.weekly);
      const period = res.days > 1 ? res.input.daysLabel : '1 trip';
      mvSub.textContent = res.savingsVsDirect > 0
        ? `${period} · Saves ${formatGBP(res.savingsVsDirect)}`
        : `${period} · ${fmtMoney(res.winner.daily)}/day`;
    } else {
      mvStrategy.textContent = res.route === 'MISMATCH' ? 'Finding route' : 'Best option';
      mvCost.textContent = res.route === 'MISMATCH' ? '…' : 'Check contactless';
      mvSub.textContent = res.route === 'MISMATCH' ? 'Checking London hubs' : 'Exact fare not stored';
    }
  }

  $('zones-hint').textContent =
    res.lowOrder === 0
      ? 'Cross-London tickets include Tube transfer; extra Zones add-on is £0.00.'
      : res.input.londonZones === 'Zone 1-2 only'
        ? `Adds Zone 1–2 cap (${fmtMoney(res.londonAddon)}) to rail tickets.`
        : res.londonAddon > 0
          ? `Adds ${fmtMoney(res.londonAddon)}/day to Direct and Short-start options.`
          : 'Terminus-to-terminus only.';

  renderUndoBar();

  const banner = $('calc-special-banner');
  if (res.walkingEgg) {
    banner.hidden = false;
    banner.className = 'notice-banner positive';
    banner.innerHTML = `<strong>${escapeHtml(res.walkingEgg.verdict)}</strong><p>${escapeHtml(res.walkingEgg.note)}</p>`;
  } else if (res.sameStation) {
    banner.hidden = false;
    banner.className = 'notice-banner';
    banner.innerHTML = `<strong>${escapeHtml(res.verdict)}</strong><p>${escapeHtml(res.practicalNote)}</p>`;
  } else if (res.route === 'MISMATCH') {
    banner.hidden = true;
    banner.innerHTML = '';
  } else {
    banner.hidden = true;
    banner.innerHTML = '';
  }

  // Never swallow singleLegWarning behind nearby walking tips!
  const slBanner = $('calc-single-leg-banner');
  if (slBanner) {
    if (!res.walkingEgg && !res.sameStation && res.singleLegWarning && res.singleLegNote) {
      slBanner.hidden = false;
      slBanner.className = 'notice-banner';
      slBanner.innerHTML = `<strong>Single-leg pricing note</strong><p>${escapeHtml(res.singleLegNote)}</p>`;
    } else {
      slBanner.hidden = true;
      slBanner.innerHTML = '';
    }
  }

  // Verdict strip (best fare BIGGEST + 1 calm provenance pill)
  if (res.walkingEgg) {
    $('kpi-win-label').textContent = 'Best option';
    $('kpi-win-val').innerHTML = '£0.00<small>on foot</small>';
    $('kpi-win-sub').innerHTML = '<span class="pos">Saves 100% vs Tube or rail</span>';
    setProvenancePill(FARE_PROVENANCE.VERIFIED);
    $('kpi-daily-val').textContent = '£0.00';
    $('kpi-daily-sub').textContent = 'No ticket required';
    $('kpi-cap-label').textContent = 'Weekly cap';
    $('kpi-cap-val').textContent = Number.isFinite(res.outerStation.paygWeeklyCap) ? formatGBP(res.outerStation.paygWeeklyCap) : 'Check contactless';
    $('kpi-cap-sub').textContent = `${res.outerStation.name} cap`;
  } else if (res.winner && Number.isFinite(res.winner.weekly)) {
    const daysEsc = escapeHtml(res.days > 1 ? `/ ${res.input.daysLabel}` : '/ trip');
    $('kpi-win-label').textContent = plainStrategyLabel(res.winner.shortLabel);
    $('kpi-win-val').innerHTML = `${escapeHtml(formatGBP(res.winner.weekly))}<small>${daysEsc}</small>`;
    $('kpi-win-sub').innerHTML = res.savingsVsDirect > 0
      ? `<span class="pos">Saves ${escapeHtml(formatGBP(res.savingsVsDirect))} vs Direct</span>`
      : `Lowest of ${res.options.filter((o) => Number.isFinite(o.weekly)).length} options`;
    setProvenancePill(res.provenance || res.winner.provenance || FARE_PROVENANCE.ZONE_ESTIMATE);
    $('kpi-daily-val').innerHTML = `${escapeHtml(fmtMoney(res.winner.daily))}<small>/ day</small>`;
    $('kpi-daily-sub').textContent = Number.isFinite(res.options[0].daily)
      ? `Direct: ${formatGBP(res.options[0].daily)}/d`
      : 'Check BR Fares for direct fare';
    $('kpi-cap-label').textContent = `Weekly cap (${res.outerStation.crs})`;
    if (res.outerStation.contactlessValid && Number.isFinite(res.outerStation.paygWeeklyCap)) {
      $('kpi-cap-val').textContent = formatGBP(res.outerStation.paygWeeklyCap);
      $('kpi-cap-sub').innerHTML = res.options[3].hitsWeeklyCap
        ? `<span class="pos">Cap hit on ${escapeHtml(res.input.daysLabel)}</span>`
        : `${res.outerStation.oysterValid ? 'Oyster & Contactless' : 'Contactless only'} · daily ${escapeHtml(fmtMoney(res.options[3].dailyCap))}`;
    } else {
      $('kpi-cap-val').textContent = 'Check contactless';
      $('kpi-cap-sub').textContent = `Outside London caps (${res.outerStation.name})`;
    }
  } else {
    $('kpi-win-label').textContent = res.route === 'MISMATCH' ? 'Cross-corridor route' : 'Best option';
    $('kpi-win-val').textContent = res.route === 'MISMATCH' ? 'Checking…' : 'Check contactless';
    $('kpi-win-sub').textContent = res.route === 'MISMATCH' ? 'Comparing London interchanges' : 'Exact fare not stored locally';
    setProvenancePill(FARE_PROVENANCE.CHECK_CONTACTLESS);
    $('kpi-daily-val').textContent = 'Check contactless';
    $('kpi-daily-sub').textContent = '—';
    $('kpi-cap-label').textContent = 'Weekly cap';
    $('kpi-cap-val').textContent = res.outerStation.contactlessValid && Number.isFinite(res.outerStation.paygWeeklyCap) ? formatGBP(res.outerStation.paygWeeklyCap) : 'Check contactless';
    $('kpi-cap-sub').textContent = res.outerStation.contactlessValid ? res.outerStation.name : 'Outside London caps';
  }

  replay($('calc-kpis'));
  renderCorridor(res);

  $('strategies-meta').textContent = `${res.input.railcard === 'None' ? 'Adult' : res.input.railcard} · ${res.input.travelWindow} · ${res.input.journeyType}`;
  $('th-weekly').innerHTML = `Total<span class="th-sub">${escapeHtml(res.days > 1 ? res.input.daysLabel : '1 day')}</span>`;

  const strategyLabel = (label) =>
    escapeHtml(label).replace(/\(Z[^)]*\)/g, (m) => `<span class="strategy-nowrap">${m}</span>`);
  const isOpen = (opt) => openStrategies.has(String(opt.id));
  const rowAttr = (opt) => (opt.notes ? `data-strategy="${escapeHtml(opt.id)}"` : '');
  const toggleTitle = (opt, noteId) => {
    const labelHtml = `<span>${strategyLabel(opt.label)}</span>`;
    if (!opt.notes) return labelHtml;
    return `<button type="button" class="strategy-toggle" aria-expanded="${isOpen(opt)}" aria-controls="${escapeHtml(noteId)}" title="${isOpen(opt) ? 'Hide' : 'Show'} details">${labelHtml}<span class="strategy-chevron" aria-hidden="true"></span></button>`;
  };
  const fulfilPillHtml = (opt) => {
    if (opt.formatExcluded) return `<span class="pill warn">${escapeHtml(opt.excludedLabel || 'Skipped')}</span>`;
    if (opt.luOriginBlocked) return `<span class="pill warn">${escapeHtml(opt.fulfilmentLabel)}</span>`;
    if (opt.requiresPaper) return `<span class="pill">${escapeHtml(opt.fulfilmentLabel)}</span>`;
    if ((res.startsAtLu || (res.ticketFormat && res.ticketFormat !== 'all')) && opt.fulfilmentLabel) {
      return `<span class="pill pos">${escapeHtml(opt.fulfilmentLabel)}</span>`;
    }
    return '';
  };

  $('strategies-tbody').innerHTML = res.options.map((opt) => {
    const isWin = res.winner && res.winner.id === opt.id;
    const avail = Number.isFinite(opt.weekly);
    const diff = avail && res.winner && !isWin && Number.isFinite(res.winner.weekly) ? opt.weekly - res.winner.weekly : 0;
    const fulfilPill = fulfilPillHtml(opt);
    const noteId = `strategy-note-${escapeHtml(opt.id)}`;
    const rowCls = [isWin ? 'is-winner' : '', opt.notes ? 'is-expandable' : '', isOpen(opt) ? 'is-open' : ''].filter(Boolean).join(' ');
    const pillRow = isWin || fulfilPill ? `<div class="strategy-pills">${isWin ? '<span class="pill pos">Best</span>' : ''}${fulfilPill}</div>` : '';
    const diffHtml = !isWin && diff > 0 ? `<div><span class="strategy-route">+${escapeHtml(formatGBP(diff))}</span></div>` : '';
    return `<tr class="${rowCls}" ${rowAttr(opt)}><td data-label="Option"><div class="strategy-name">${toggleTitle(opt, noteId)}</div>${pillRow}</td><td data-label="Ticket"><div class="${avail ? 'strategy-ticket' : 'strategy-na'}">${escapeHtml(opt.ticket)}</div>${opt.route ? `<div class="strategy-route">${escapeHtml(opt.route)}</div>` : ''}${opt.notes ? `<div class="strategy-note" id="${noteId}">${escapeHtml(opt.notes)}</div>` : ''}</td><td class="strategy-operator" data-label="Operator">${opt.operator ? escapeHtml(opt.operator) : '—'}</td><td class="n num" data-label="Daily">${avail ? escapeHtml(fmtMoney(opt.daily)) : '<span class="strategy-na">—</span>'}</td><td class="n num ${avail ? 'money' : 'strategy-na'}" data-label="Total">${avail ? escapeHtml(formatGBP(opt.weekly)) : 'Check contactless'}${diffHtml}</td></tr>`;
  }).join('');

  const seasonEl = $('season-callout');
  renderSeasonCallout(seasonEl, res);
  if (seasonEl) {
    seasonEl.classList.toggle('is-elevated', Boolean(res.seasonComparison?.cheaperThanDaily && res.days >= 2));
  }
  renderRailSplit($('rail-split'), res);

  const rcBreakEl = $('railcard-breakeven');
  if (rcBreakEl) {
    const advice = res.railcardAdvice;
    if (advice && advice.mode === 'cheaper-without') {
      rcBreakEl.hidden = false;
      rcBreakEl.className = 'railcard-breakeven is-warn';
      rcBreakEl.innerHTML = `<div class="railcard-breakeven-copy"><div class="railcard-breakeven-title"><span class="pill warn">Cheaper without railcard</span> Skip ${escapeHtml(advice.railcard)} — <span class="num">${escapeHtml(fmtMoney(advice.adultPrice))}</span> adult saves <span class="num">${escapeHtml(fmtMoney(advice.savingWithout))}</span></div><div class="railcard-breakeven-sub">${escapeHtml(advice.reason)}</div></div><button type="button" class="btn compact railcard-advice-btn" data-set-railcard="None">Remove railcard</button>`;
    } else if (advice && advice.mode === 'suggest') {
      rcBreakEl.hidden = false;
      rcBreakEl.className = 'railcard-breakeven is-suggest';
      const tripUnit = advice.tripsToPayBack === 1 ? 'trip' : 'trips';
      rcBreakEl.innerHTML = `<div class="railcard-breakeven-copy"><div class="railcard-breakeven-title"><span class="pill accent">Railcard tip</span> ${escapeHtml(advice.suggestedRailcard)} pays back in ${escapeHtml(String(advice.tripsToPayBack))} ${tripUnit}</div><div class="railcard-breakeven-sub">Saves <span class="num">${escapeHtml(fmtMoney(advice.savingPerDay))}</span>/day (<span class="num">${escapeHtml(fmtMoney(advice.railcardPrice))}</span> vs <span class="num">${escapeHtml(fmtMoney(advice.currentPrice))}</span>). Card cost <span class="num">${escapeHtml(fmtMoney(advice.annualCost))}</span>/yr.</div></div><button type="button" class="btn compact railcard-advice-btn" data-set-railcard="${escapeHtml(advice.suggestedRailcard)}">Apply card</button>`;
    } else if (advice && advice.mode === 'saving') {
      rcBreakEl.hidden = false;
      rcBreakEl.className = 'railcard-breakeven';
      const dayUnit = advice.tripsToPayBack === 1 ? 'day' : 'days';
      rcBreakEl.innerHTML = `<div class="railcard-breakeven-copy"><div class="railcard-breakeven-title"><span class="pill pos">Railcard payback</span> ${escapeHtml(advice.railcard)} breaks even in ${escapeHtml(String(advice.tripsToPayBack))} ${dayUnit}</div><div class="railcard-breakeven-sub">Saves <span class="num">${escapeHtml(fmtMoney(advice.savingPerDay))}</span>/day (<span class="num">${escapeHtml(fmtMoney(advice.savingPerWeek))}</span> for ${escapeHtml(res.input.daysLabel)}) vs Adult (<span class="num">${escapeHtml(fmtMoney(advice.baselineWeekly))}</span>).</div></div><div class="railcard-breakeven-stat num">${escapeHtml(String(advice.tripsToPayBack))} ${dayUnit}</div>`;
    } else {
      rcBreakEl.hidden = true;
      rcBreakEl.className = 'railcard-breakeven';
      rcBreakEl.innerHTML = '';
    }
  }

  renderCalcChart(res, state.chartMode);

  $('rules-route-tag').textContent = res.route === 'MISMATCH' ? 'Cross-corridor' : `${res.route} · ${res.fromStn.crs}–${res.toStn.crs}`;
  const showMkcBenchmarkLink =
    res.route === 'WCML' &&
    (Boolean(res.corridor?.shortStartOverhang) ||
      (res.winner?.id === 'split' && String(res.options[1]?.route || '').includes('Milton Keynes')));
  const practicalEl = $('calc-practical-note');
  const fullPracticalText = [res.practicalNote, res.singleLegNote].filter(Boolean).join(' ');
  practicalEl.innerHTML = showMkcBenchmarkLink
    ? `${escapeHtml(fullPracticalText)} <a href="#benchmark" class="validity-link" data-open-benchmark>MKC–EUS benchmark</a>`
    : escapeHtml(fullPracticalText);

  const displayRules = res.rules.slice();
  if (displayRules.length < 2) {
    displayRules.push({
      code: 'Break of journey',
      title: 'Starting or finishing short',
      body: 'Starting, finishing, or breaking a journey short is allowed unless restricted by the ticket.',
    });
  }
  $('calc-rules-list').innerHTML = displayRules
    .map((r) => `<div class="rule-item"><div><span class="crs-tag">${escapeHtml(r.code)}</span> <strong class="rule-title">${escapeHtml(r.title)}</strong></div><p>${escapeHtml(r.body)}</p></div>`)
    .join('');

  $('calc-verify-links').innerHTML = (res.links || [])
    .map((lk) => {
      const safeUrl = buildSafeExternalUrl(lk.url);
      if (!safeUrl) return '';
      return `<a class="verify-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"><div><span class="verify-link-label">${escapeHtml(lk.label)}</span><span class="verify-link-sub">${escapeHtml(lk.detail)}</span></div><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h6.5V10M12.5 3.5L4 12"/></svg></a>`;
    })
    .join('');

  scheduleContextualLinks(res);
  void runLazyEnhancements(state, res, token);

  requestAnimationFrame(() => {
    syncSegmentedThumb($('in-days'));
    syncSegmentedThumb($('in-type'));
    syncSegmentedThumb($('in-walk'));
  });
}

// ---------- Interactions (unified station-picker.js + nearby/undo) ----------
export function bindCalculatorInteractions({ state, onInputChange, onOpenBenchmark }) {
  for (const which of ['from', 'to']) {
    const slot = $(`picker-${which}`);
    if (!slot || pickers[which]) continue;
    const p = mountUnifiedStationPicker(slot, {
      label: which === 'from' ? 'From station' : 'To station',
      placeholder: 'Search station, code or postcode…',
      tflLookup: TFL_LOOKUP_API,
      prefetchOnIdle: true,
      onSelect: (it) => {
        const val = it.value || it.calcStation;
        if (!val) return;
        undoWalkState = null;
        state.input[which] = val;
        state.input[which === 'from' ? 'fromTflName' : 'toTflName'] = cleanTflName(val, it.tflName || null);
        onInputChange();
        announceStatus(`Set ${which === 'from' ? 'From' : 'To'} to ${it.name || val}.`);
      },
    });
    if (p) {
      pickers[which] = p;
      const lbl = $(`label-${which}`);
      if (lbl && p.input?.id) lbl.htmlFor = p.input.id;
    }
  }

  $('calc-nearby-card')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-use-nearby-id]');
    if (!btn) return;
    const { useNearbyWhich: which, useNearbyId: nextId, useNearbyName: nextName } = btn.dataset;
    if (which !== 'from' && which !== 'to') return;
    undoWalkState = {
      from: state.input.from,
      to: state.input.to,
      fromTflName: state.input.fromTflName,
      toTflName: state.input.toTflName,
      pickedLabel: nextName || nextId,
    };
    state.input[which] = nextId;
    state.input[which === 'from' ? 'fromTflName' : 'toTflName'] = cleanTflName(nextId, nextName || null);
    onInputChange();
    announceStatus(`Switched ${which} station to ${nextName || nextId}. Use Undo to revert.`);
  });

  $('calc-undo-bar')?.addEventListener('click', (e) => {
    if (!e.target.closest('button[data-undo-walk]') || !undoWalkState) return;
    const prev = undoWalkState;
    undoWalkState = null;
    state.input.from = prev.from;
    state.input.to = prev.to;
    state.input.fromTflName = prev.fromTflName;
    state.input.toTflName = prev.toTflName;
    onInputChange();
    announceStatus('Restored previous stations.');
  });

  const strategiesPanel = $('strategies-panel');
  if (strategiesPanel) {
    const toggleStrategy = (el) => {
      const id = el.dataset.strategy;
      setStrategyExpanded(id, !openStrategies.has(id));
    };
    strategiesPanel.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('button.strategy-toggle');
      if (toggleBtn) {
        const row = toggleBtn.closest('[data-strategy]');
        if (row) toggleStrategy(row);
        return;
      }
      const row = e.target.closest('[data-strategy]');
      if (!row || e.target.closest('a, button, input, select, textarea')) return;
      if (String(window.getSelection?.() || '').length) return;
      toggleStrategy(row);
    });
  }

  for (const rcSwitchEl of [$('railcard-breakeven'), $('rail-split')]) {
    rcSwitchEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-set-railcard]');
      if (!btn) return;
      const nextRc = btn.dataset.setRailcard;
      if (!nextRc || state.input.railcard === nextRc) return;
      state.input.railcard = nextRc;
      onInputChange();
      announceStatus(nextRc === 'None' ? 'Removed Railcard (Adult fares).' : `Applied ${nextRc}.`);
    });
  }

  $('calc-practical-note').addEventListener('click', (e) => {
    if (!e.target.closest('a[data-open-benchmark]')) return;
    e.preventDefault();
    onOpenBenchmark?.();
  });

  const handleCorridorStop = (stopEl) => {
    const stnKey = stopEl?.dataset?.corStation;
    if (!stnKey) return;
    const stn = resolveStation(stnKey);
    if (!stn) return;
    const paygInfo = stn.oysterValid
      ? `Oyster and contactless valid, weekly cap ${fmtMoney(stn.paygWeeklyCap)}`
      : stn.contactlessValid
        ? `Contactless only, weekly cap ${fmtMoney(stn.paygWeeklyCap)}`
        : 'Outside London contactless';
    if (stnKey === state.input.from || stnKey === state.input.to) {
      announceStatus(`${stn.name}: ${paygInfo}.`);
      return;
    }
    const fromStn = resolveStation(state.input.from);
    const toStn = resolveStation(state.input.to);
    const clickedIsLondon = stn.route === 'CROSS' || stn.order === 0;
    const fromIsLondon = fromStn && (fromStn.route === 'CROSS' || fromStn.order === 0);
    const toIsLondon = toStn && (toStn.route === 'CROSS' || toStn.order === 0);
    const target = clickedIsLondon ? (toIsLondon ? 'to' : fromIsLondon ? 'from' : 'to') : fromIsLondon && !toIsLondon ? 'to' : 'from';
    state.input[target] = stnKey;
    state.input[target === 'from' ? 'fromTflName' : 'toTflName'] = null;
    undoWalkState = null;
    onInputChange();
    announceStatus(`Set ${target === 'from' ? 'From' : 'To'} to ${stn.name}. ${paygInfo}.`);
  };

  $('corridor-diagram').addEventListener('click', (e) => {
    const stopEl = e.target.closest('.cor-stop-btn[data-cor-station]');
    if (stopEl) handleCorridorStop(stopEl);
  });
  $('corridor-diagram').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const stopEl = e.target.closest('.cor-stop-btn[data-cor-station]');
    if (!stopEl) return;
    e.preventDefault();
    handleCorridorStop(stopEl);
  });
}
