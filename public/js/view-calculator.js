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
} from './data.js?v=7';
import { evaluateJourney, calcWeeklyCurve, formatGBP } from './engine.js?v=8';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  searchUnifiedStations,
  resolveStation,
  tflPickZoneLabel,
} from './tfl-lookup.js?v=5';
import {
  $,
  tok,
  replay,
  escapeHtml,
  announceStatus,
  syncSegmentedThumb,
} from './ui-utils.js';
import { MULTI_TERMINUS_GROUPS } from './journey-planner.js';
import { LONDON_NODES } from './london-graph.js';
import { RDM_STATIONS } from './rdm-stations.js';
import { findSameNlcOsis, findOsiBetween } from './osi-data.js';
import { renderCorridor } from './corridor-svg.js';
export { renderCorridor };

export const isTflZone = (v) =>
  typeof v === 'string' && (v.startsWith('TfL Zone ') || STATION_BY_NAME.get(v)?.route === 'CROSS');

export const cleanTflName = (v, n) => {
  const t = typeof n === 'string' ? n.trim() : '';
  return t && t !== v && isTflZone(v) ? t : null;
};

// Strategy ids (as strings) whose explanation row the user has expanded
const openStrategies = new Set();
let lastCalcResult = null;

export function populateCalculatorControls() {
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

  $('in-railcard').innerHTML = RAILCARDS.map(
    (r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`
  ).join('');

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
    // Boundary stations show both zones (e.g. "Earl's Court · TfL Zone 1/2"); they are priced on the cheapest one
    opt.textContent = `${tfl} · ${tflPickZoneLabel(value, tfl) || value}`;
    selectEl.prepend(opt);
  }
}

function syncOptionsSummaryPills(input, res = null) {
  const summaryPills = $('options-summary-pills');
  if (!summaryPills) return;
  const shortRc =
    input.railcard === 'None'
      ? 'Adult'
      : String(input.railcard).replace(/\s+Railcard$/i, ' RC');
  const shortWin = String(input.travelWindow || '').replace(/^Weekday\s+/i, '');
  const zoneOpt = LONDON_ZONES_OPTIONS.find((z) => z.id === input.londonZones);
  const isCross = res ? res.lowOrder === 0 : isTflZone(input.from) || isTflZone(input.to);
  const hasZones = res ? res.londonAddon > 0 : input.londonZones !== 'None (Terminus only)';
  const shortZones = isCross ? 'Cross-London' : hasZones ? zoneOpt?.short || input.londonZones : 'No Zones';
  summaryPills.innerHTML = [shortRc, shortWin, shortZones]
    .filter(Boolean)
    .map((txt) => `<span class="options-pill">${escapeHtml(txt)}</span>`)
    .join('');
}

export function syncCalculatorInputs(state, { onSyncSidebar } = {}) {
  syncSelectStationOption($('in-from'), state.input.from, state.input.fromTflName);
  syncSelectStationOption($('in-to'), state.input.to, state.input.toTflName);
  $('in-from').value = state.input.from;
  $('in-to').value = state.input.to;
  $('in-railcard').value = state.input.railcard;
  const faresRcSync = $('fares-rc-sync');
  if (faresRcSync) faresRcSync.value = state.input.railcard;
  $('in-window').value = state.input.travelWindow;
  $('in-zones').value = state.input.londonZones;

  const setVal = (id, v) => {
    const el = $(id);
    if (el) el.value = v;
  };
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

  onSyncSidebar?.();
}

export function setCalculatorSearched(state, val) {
  state.hasSearched = Boolean(val);
  const calcView = $('view-calculator');
  if (calcView) calcView.dataset.searched = String(state.hasSearched);
  const titleActions = $('calc-title-actions');
  if (titleActions) titleActions.hidden = !state.hasSearched;
  const resultsRegion = $('search-results-region');
  if (resultsRegion) resultsRegion.hidden = !state.hasSearched;
}

// ---------- Render Calculator Charts ----------
export function renderCalcChart(result, chartMode) {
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

  if (chartMode === 'strategies') {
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

export function refreshCorridorAndCharts(state) {
  if (!state.hasSearched) return;
  const res = lastCalcResult || evaluateJourney(state.input);
  lastCalcResult = res;
  renderCorridor(res);
  renderCalcChart(res, state.chartMode);
}

export function renderCalculatorChartOnly(state) {
  if (!state.hasSearched) return;
  const res = lastCalcResult || evaluateJourney(state.input);
  lastCalcResult = res;
  renderCalcChart(res, state.chartMode);
}

// ---------- Render Calculator View ----------
export function renderCalculator(state, { onSyncSidebar } = {}) {
  syncCalculatorInputs(state, { onSyncSidebar });
  if (!state.hasSearched) {
    syncOptionsSummaryPills(state.input);
    const zonesHint = $('zones-hint');
    if (zonesHint) zonesHint.textContent = '';
    requestAnimationFrame(() => {
      syncSegmentedThumb($('in-days'));
      syncSegmentedThumb($('in-type'));
    });
    return;
  }

  const res = evaluateJourney(state.input);
  lastCalcResult = res;

  $('btn-verify-brfares').href = res.links[0].url;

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

  syncOptionsSummaryPills(res.input, res);

  $('zones-hint').textContent =
    res.lowOrder === 0
      ? 'TfL Zone cross-London tickets include Tube transfer; Zones 1–6 add-on is £0.00.'
      : res.input.londonZones === 'Zone 1-2 only'
        ? `Adds TfL Zone 1–2 daily cap (£${res.londonAddon.toFixed(2)}) to rail tickets; compared against Z1–6 Day Travelcard and PAYG.`
        : res.londonAddon > 0
          ? `Adds £${res.londonAddon.toFixed(2)}/day PAYG to Direct and Short-Start options.`
          : 'Terminus-to-terminus only (no Tube/Bus add-on).';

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
  renderCorridor(res);

  $('strategies-meta').textContent = `${res.input.railcard} · ${res.input.travelWindow} · ${res.input.journeyType}`;
  $('th-weekly').innerHTML = `Total<span class="th-sub">${escapeHtml(res.days > 1 ? res.input.daysLabel : '1 day')}</span>`;

  const strategyLabel = (label) =>
    escapeHtml(label).replace(/\(Z[^)]*\)/g, (m) => `<span class="strategy-nowrap">${m}</span>`);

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

  const rcBreakEl = $('railcard-breakeven');
  if (rcBreakEl) {
    const advice = res.railcardAdvice;
    if (advice && advice.mode === 'cheaper-without') {
      rcBreakEl.hidden = false;
      rcBreakEl.className = 'railcard-breakeven is-warn';
      rcBreakEl.innerHTML = `
        <div class="railcard-breakeven-copy">
          <div class="railcard-breakeven-title"><span class="pill warn">Cheaper without railcard</span> Skip ${escapeHtml(advice.railcard)} — <span class="num">${formatGBP(advice.adultPrice)}</span> adult fare saves <span class="num">${formatGBP(advice.savingWithout)}</span></div>
          <div class="railcard-breakeven-sub">${escapeHtml(advice.reason)}</div>
        </div>
        <button type="button" class="btn compact railcard-advice-btn" data-set-railcard="None">Switch to No Railcard</button>
      `;
    } else if (advice && advice.mode === 'suggest') {
      rcBreakEl.hidden = false;
      rcBreakEl.className = 'railcard-breakeven is-suggest';
      const tripUnit = advice.tripsToPayBack === 1 ? 'trip' : 'trips';
      rcBreakEl.innerHTML = `
        <div class="railcard-breakeven-copy">
          <div class="railcard-breakeven-title"><span class="pill accent">Railcard tip</span> ${escapeHtml(advice.suggestedRailcard)} pays for itself in ${advice.tripsToPayBack} ${tripUnit}</div>
          <div class="railcard-breakeven-sub">Saves <span class="num">${formatGBP(advice.savingPerDay)}</span>/day (<span class="num">${formatGBP(advice.railcardPrice)}</span> vs <span class="num">${formatGBP(advice.currentPrice)}</span>). Annual card cost <span class="num">${formatGBP(advice.annualCost)}</span>.</div>
        </div>
        <button type="button" class="btn compact railcard-advice-btn" data-set-railcard="${escapeHtml(advice.suggestedRailcard)}">Apply ${escapeHtml(advice.suggestedRailcard)}</button>
      `;
    } else if (advice && advice.mode === 'saving') {
      rcBreakEl.hidden = false;
      rcBreakEl.className = 'railcard-breakeven';
      const dayUnit = advice.tripsToPayBack === 1 ? 'day' : 'days';
      rcBreakEl.innerHTML = `
        <div class="railcard-breakeven-copy">
          <div class="railcard-breakeven-title"><span class="pill pos">Railcard payback</span> ${escapeHtml(advice.railcard)} breaks even in ${advice.tripsToPayBack} ${dayUnit}</div>
          <div class="railcard-breakeven-sub">Saves <span class="num">${formatGBP(advice.savingPerDay)}</span>/day (<span class="num">${formatGBP(advice.savingPerWeek)}</span> for ${escapeHtml(res.input.daysLabel)}) vs Adult (<span class="num">${formatGBP(advice.baselineWeekly)}</span>). Annual card cost <span class="num">${formatGBP(advice.annualCost)}</span>.</div>
        </div>
        <div class="railcard-breakeven-stat num">${advice.tripsToPayBack} ${dayUnit}</div>
      `;
    } else {
      rcBreakEl.hidden = true;
      rcBreakEl.className = 'railcard-breakeven';
      rcBreakEl.innerHTML = '';
    }
  }

  renderCalcChart(res, state.chartMode);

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

  renderContextualLinks(res);

  requestAnimationFrame(() => {
    syncSegmentedThumb($('in-days'));
    syncSegmentedThumb($('in-type'));
  });
}

function normStationKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/^nr:/, '')
    .replace(/\b(london|international|intl|rail station|underground station)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveLondonNodeId(station, tflName) {
  const candidates = [tflName, station?.crs, station?.name].filter(Boolean);
  for (const c of candidates) {
    const upper = String(c).trim().toUpperCase();
    if (LONDON_NODES[upper]) return upper;
    if (upper === 'STP') return 'KGX';
    const key = normStationKey(c);
    if (!key) continue;
    if (key.includes('st pancras') || key.includes('kings cross') || key.includes("king's cross")) return 'KGX';
    if (key.includes('highbury') && key.includes('islington')) return 'HHY';
    if (key.includes('shepherd') && key.includes('bush')) return 'SPB';
    if (key.includes('earls court') || key.includes("earl's court")) return 'ECT';
    if (key === 'east putney') return 'EPU';
    for (const node of Object.values(LONDON_NODES)) {
      if (normStationKey(node.name) === key) return node.id;
    }
  }
  return null;
}

function resolveRdmDestCrs(station, tflName) {
  const crs = String(station?.crs || '').toUpperCase();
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

function renderContextualLinks(res) {
  const slot = $('calc-context-links');
  if (!slot) return;
  if (!res || res.sameStation || res.walkingEgg) {
    slot.hidden = true;
    slot.innerHTML = '';
    return;
  }

  const links = [];
  const fromCrs = resolveRdmDestCrs(res.fromStn, res.input.fromTflName);
  const toCrs = resolveRdmDestCrs(res.toStn, res.input.toTflName);
  const plannerDest =
    [res.outerStation?.crs, toCrs, fromCrs].find((c) => c && MULTI_TERMINUS_GROUPS[c]) ||
    [res.outerStation?.crs, toCrs, fromCrs].find((c) => c && RDM_STATIONS[c]);

  if (plannerDest) {
    const destLabel = MULTI_TERMINUS_GROUPS[plannerDest]?.label || RDM_STATIONS[plannerDest]?.name || plannerDest;
    const qs = new URLSearchParams({ to: plannerDest }).toString();
    links.push(
      `<a class="btn compact calc-context-link" href="#planner?${qs}">Next trains to ${escapeHtml(destLabel)} (${escapeHtml(plannerDest)})</a>`
    );
  }

  const nFrom = resolveLondonNodeId(res.fromStn, res.input.fromTflName);
  const nTo = resolveLondonNodeId(res.toStn, res.input.toTflName);
  const crossRelevant = (nFrom && nTo && nFrom !== nTo) || res.isCrossLondon || res.isPureTube || res.input.londonZones !== 'None';
  if (crossRelevant) {
    let crossFrom = nFrom || (nTo === 'PUT' ? 'EUS' : 'PUT');
    let crossTo = nTo || (crossFrom === 'EUS' ? 'PUT' : 'EUS');
    if (crossFrom === crossTo) {
      crossFrom = 'PUT';
      crossTo = 'EUS';
    }
    const win = /peak/i.test(res.input.travelWindow) && !/off-peak/i.test(res.input.travelWindow) ? 'peak' : 'offpeak';
    const rc = mapPathfinderRailcard(res.input.railcard);
    const qs = new URLSearchParams({ from: crossFrom, to: crossTo, window: win, rc }).toString();
    const fromName = LONDON_NODES[crossFrom]?.name || crossFrom;
    const toName = LONDON_NODES[crossTo]?.name || crossTo;
    links.push(
      `<a class="btn compact calc-context-link" href="#cross-london?${qs}">Cross-London routes (${escapeHtml(fromName)} to ${escapeHtml(toName)})</a>`
    );
  }

  if (links.length === 0) {
    slot.hidden = true;
    slot.innerHTML = '';
    return;
  }

  const osiHints = [];
  const pairOsi = (fromCrs || nFrom) && (toCrs || nTo) ? findOsiBetween(nFrom || fromCrs, nTo || toCrs) : null;
  if (pairOsi) {
    osiHints.push(`${pairOsi.nameA} <-> ${pairOsi.nameB} (${pairOsi.mins} min ${pairOsi.type})`);
  } else {
    const checkKeys = [...new Set([plannerDest, nFrom, nTo, res.input.fromTflName, res.input.toTflName].filter(Boolean))];
    for (const k of checkKeys) {
      const same = findSameNlcOsis(k);
      if (same.length > 0) {
        osiHints.push(`Same-station OSI at ${same[0].nameA} (${same[0].minsAB} min ${same[0].type})`);
        break;
      }
    }
  }
  const osiBadgeHtml = osiHints.length
    ? `<span class="pill osi" title="TfL Out-of-Station Interchange window">OSI</span><span class="calc-context-osi">${escapeHtml(osiHints[0])}</span>`
    : '';

  slot.hidden = false;
  slot.innerHTML = `<span class="calc-context-label">Live &amp; routing tools</span>${links.join('')}${osiBadgeHtml}`;
}

// ---------- Inline Station Search Combobox & Corridor Interactions ----------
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

export async function setStationSearchMode(which, open, returnFocus = false) {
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

export function bindCalculatorInteractions({ state, onInputChange, onOpenBenchmark }) {
  const applyStationSearchPick = (which, stationName, tflName = null) => {
    state.input[which] = stationName;
    state.input[which === 'from' ? 'fromTflName' : 'toTflName'] = cleanTflName(stationName, tflName);
    setStationSearchMode(which, false, true);
    onInputChange();
  };

  const strategiesPanel = $('strategies-panel');
  if (strategiesPanel) {
    const toggleStrategy = (el) => {
      const id = el.dataset.strategy;
      const open = !openStrategies.has(id);
      if (open) openStrategies.add(id);
      else openStrategies.delete(id);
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

  const rcBreakEl = $('railcard-breakeven');
  if (rcBreakEl) {
    rcBreakEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-set-railcard]');
      if (!btn) return;
      const nextRc = btn.dataset.setRailcard;
      if (!nextRc || state.input.railcard === nextRc) return;
      state.input.railcard = nextRc;
      onInputChange();
      announceStatus(
        nextRc === 'None' ? 'Switched to No Railcard (Adult fares).' : `Applied ${nextRc}.`
      );
    });
  }

  $('calc-practical-note').addEventListener('click', (e) => {
    const link = e.target.closest('a[data-open-benchmark]');
    if (!link) return;
    e.preventDefault();
    onOpenBenchmark?.();
  });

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

  document.addEventListener('click', (e) => {
    for (const which of ['from', 'to']) {
      if ($(`toggle-search-${which}`).getAttribute('aria-pressed') === 'true') {
        if (!e.target.closest(`.field[data-picker="${which}"]`)) {
          setStationSearchMode(which, false, false);
        }
      }
    }
  });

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
    onInputChange();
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
}
