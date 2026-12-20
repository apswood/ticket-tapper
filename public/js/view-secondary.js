import {
  FARES_META,
  RAILCARDS,
  STATIONS,
  JOURNEY_PRESETS,
  MKC_PRACTICAL_NOTES,
  buildMkcBaselines,
  buildMkcComparisons,
  buildSafeExternalUrl,
  stationRoutes,
} from './data.js';
import { evaluateJourney, calcEffectiveFare, formatGBP } from './engine.js';
import {
  ensureTflZonesLoaded,
  isTflZonesLoaded,
  getTflStations,
  getTflFeedDate,
  searchTflStations,
  getAllTflLines,
  getZoneTariff,
  mapTflStationToCalculator,
  getZoneChartCounts,
  isSelectableNrStation,
} from './tfl-lookup.js';
import { $, tok, escapeHtml, announceStatus, initSegmentedKeyboard, withCharts, emptyStateHtml, errorStateHtml, skeletonHtml } from './ui-utils.js';
import { cleanTflName } from './view-calculator.js';

const MAX_ZONES_LIMIT = 1000;
const SF_BADGE = { full: ['pos', 'Step-free'], partial: ['neutral', 'Partial step-free'], none: ['neutral', 'Not step-free'] };
const LO_NAMES = new Set(['Liberty', 'Lioness', 'Mildmay', 'Suffragette', 'Weaver', 'Windrush']);

export function clampZonesLimit(raw, total = MAX_ZONES_LIMIT) {
  const cap = Math.min(MAX_ZONES_LIMIT, Math.max(50, Number.isFinite(total) ? Math.trunc(total) : MAX_ZONES_LIMIT));
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(cap, Math.trunc(n)) : 50;
}

export function stepFreeBadgeHtml(sf) {
  const [cls, label] = Object.hasOwn(SF_BADGE, sf) ? SF_BADGE[sf] : ['neutral', 'Step-free not confirmed'];
  return `<span class="pill ${cls}">${label}</span>`;
}

export function computeZoneStats(stations) {
  const c = { total: 0, tube: 0, overground: 0, elizabeth: 0, dlr: 0, tram: 0, nr: 0, stepFree: 0, pinkReader: 0 };
  for (const s of Array.isArray(stations) ? stations : []) {
    c.total++;
    const lines = Array.isArray(s.lines) ? s.lines : [];
    if (s.isTube) c.tube++;
    if (lines.some((l) => LO_NAMES.has(l))) c.overground++;
    if (lines.includes('Elizabeth line')) c.elizabeth++;
    if (lines.includes('DLR')) c.dlr++;
    if (lines.includes('Tram')) c.tram++;
    if (s.isNr) c.nr++;
    if (s.stepFree === 'full') c.stepFree++;
    if (s.pinkReader) c.pinkReader++;
  }
  return c;
}

export function buildCalculatorHandoff(currentInput, dataset = {}) {
  const target = dataset.useTarget === 'to' ? 'to' : 'from';
  const calcVal = String(dataset.useCalc || '').trim();
  const useName = typeof dataset.useName === 'string' ? dataset.useName.trim() : '';
  const useId = typeof dataset.useId === 'string' ? dataset.useId.trim() : '';
  const nextInput = { ...currentInput };
  nextInput[target] = calcVal;
  nextInput[target === 'from' ? 'fromTflName' : 'toTflName'] =
    cleanTflName(calcVal, useName) || (calcVal.startsWith('NR:') && useName ? useName : null);
  nextInput[target === 'from' ? 'fromTflId' : 'toTflId'] = useId || null;
  return nextInput;
}

let zonesControlsPopulated = false;
let anomaliesData = null;
let buildAnomaliesHtml = null;
let minedData = null;
let minedView = null;

export function populateSecondaryControls() {
  const faresRcSync = $('fares-rc-sync');
  if (faresRcSync) {
    faresRcSync.innerHTML = RAILCARDS.map(
      (r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`
    ).join('');
  }

  const faresSub = $('fares-sub');
  if (faresSub) {
    faresSub.textContent = `${FARES_META.fareCount} verified fares recalculated live for your selected railcard and travel window.`;
  }
  const faresCount = $('fares-count');
  if (faresCount) faresCount.textContent = `${FARES_META.fareCount} fares`;
  const stationsSub = $('stations-sub');
  if (stationsSub) {
    // One-sentence lede (docs/design-rules.md §4): the boundary stations show in the chart and table below.
    stationsSub.textContent = `${FARES_META.stationCount} stations. Pick a route to see where Oyster and contactless stop working, and the daily and weekly caps at each station.`;
  }
  const stationsAllBtn = $('stations-all-btn');
  if (stationsAllBtn) stationsAllBtn.textContent = `All ${FARES_META.stationCount}`;
}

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
  const all = getTflStations();
  const stats = computeZoneStats(all);
  const sub = $('zones-lookup-sub');
  if (sub && stats.total > 0) {
    sub.textContent = `${stats.total} stations across Tube, Overground, Elizabeth line, DLR, Tram and National Rail. Search by name, line or postcode.`;
  }
  const chart = $('zones-dist-chart');
  if (chart && !$('zones-stats')) {
    const p = document.createElement('p');
    p.id = 'zones-stats';
    p.className = 'zones-stats num';
    p.textContent = `Tube ${stats.tube} · Overground ${stats.overground} · Elizabeth ${stats.elizabeth} · DLR ${stats.dlr} · Tram ${stats.tram} · National Rail ${stats.nr} · Step-free ${stats.stepFree} · Pink reader ${stats.pinkReader}`;
    chart.before?.(p);
  }
}

// ---------- Render MKC-EUS Benchmark View ----------
export function renderBenchmark(state) {
  const fmtCell = (val, note, prefix = '') => {
    if (val != null) return `<span class="num">${prefix}${formatGBP(val)}</span>`;
    return `<span class="strategy-na" title="${escapeHtml(note || '')}">—${note ? `<span class="strategy-route">${escapeHtml(note)}</span>` : ''}</span>`;
  };

  const baselines = buildMkcBaselines(calcEffectiveFare);
  const comparisons = buildMkcComparisons(calcEffectiveFare);

  $('mkc-baselines-tbody').innerHTML = baselines
    .map(
      (b) => `
      <tr>
        <td class="cell-strong">${escapeHtml(b.flow)}</td>
        <td class="n money">${fmtCell(b.adult)}</td>
        <td class="n">${fmtCell(b.networkRc, b.networkRcNote)}</td>
        <td class="n">${fmtCell(b.y1625Rc, b.y1625RcNote, b.y1625RcPrefix || '')}</td>
        <td class="n">${fmtCell(b.contactless, b.contactlessNote)}</td>
        <td class="n">${fmtCell(b.oyster, b.oysterNote)}</td>
        <td class="cell-note">${escapeHtml(b.notes)}</td>
      </tr>
    `
    )
    .join('');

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
          <div class="cell-strong">${escapeHtml(c.ticket)}</div>
          <div class="strategy-route">${escapeHtml(c.operator)} · ${escapeHtml(c.days)}</div>
        </td>
        <td class="cell-meta">
          <div><span class="cell-muted">South:</span> ${escapeHtml(c.southbound)}</div>
          <div class="cell-sub"><span class="cell-muted">North:</span> ${escapeHtml(c.northbound)}</div>
        </td>
        <td class="cell-meta">
          <div class="cell-gap">${bojPill(c.bojStatus)}</div>
          <div class="cell-muted">${escapeHtml(c.boj)}</div>
        </td>
        <td class="cell-meta">
          <div class="${
            c.sentiment === 'positive' ? 'cell-pos' : c.sentiment === 'negative' ? 'cell-neg' : 'cell-strong'
          }">${escapeHtml(c.maxSaving)}</div>
          <div class="strategy-route">${escapeHtml(c.savingNoRc)}</div>
        </td>
        <td class="cell-note">
          <div><strong class="cell-key">Network:</strong> ${escapeHtml(c.savingNetwork)}</div>
          <div class="cell-sub"><strong class="cell-key">16–25:</strong> ${escapeHtml(c.saving1625)}</div>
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
const DEFAULT_FARES_PAGE_SIZE = 50;
let faresPriceCache = { key: '', pricedFares: null };

function getCachedPricedFares(state) {
  const key = `${state.input.railcard}|${state.input.travelWindow}|${state.input.journeyType}|${state.input.travelDate || ''}`;
  if (faresPriceCache.key === key && faresPriceCache.pricedFares) {
    return faresPriceCache.pricedFares;
  }
  const fallbackFrom = state.input.from || (state.input.to === 'Hemel Hempstead' ? 'London Euston' : 'Hemel Hempstead');
  const fallbackTo = state.input.to || (fallbackFrom === 'London Euston' ? 'Hemel Hempstead' : 'London Euston');
  const evalInput =
    state.input.from && state.input.to && state.input.from !== state.input.to
      ? state.input
      : {
          ...state.input,
          from: fallbackFrom,
          to: fallbackTo === fallbackFrom ? (fallbackFrom === 'London Euston' ? 'Hemel Hempstead' : 'London Euston') : fallbackTo,
        };
  const pricedFares = evaluateJourney(evalInput).pricedFares;
  faresPriceCache = { key, pricedFares };
  return pricedFares;
}

export function renderFaresDb(state) {
  const pricedFares = getCachedPricedFares(state);
  $('fares-sub').textContent = `${pricedFares.length} verified fares · Effective prices calculated for ${state.input.railcard}, ${state.input.travelWindow}, ${state.input.journeyType}.`;
  $('fares-rc-sync').value = state.input.railcard;
  const faresTypeSync = $('fares-type-sync');
  if (faresTypeSync) {
    faresTypeSync
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.input.journeyType)));
  }

  const q = state.faresFilter.search.trim().toLowerCase();
  let rows = pricedFares.filter((f) => {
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

  const requestedLimit = Number.isFinite(Number(state.faresFilter.limit))
    ? Math.floor(Number(state.faresFilter.limit))
    : DEFAULT_FARES_PAGE_SIZE;
  const limit = Math.max(DEFAULT_FARES_PAGE_SIZE, requestedLimit);
  const shown = rows.slice(0, limit);
  const moreRow = $('fares-more-row');
  const moreBtn = $('btn-fares-more');

  $('fares-count').textContent =
    rows.length === pricedFares.length
      ? `Showing ${shown.length} of ${pricedFares.length} fares`
      : `Showing ${shown.length} of ${rows.length} matching fares (${pricedFares.length} total)`;

  if (moreRow && moreBtn) {
    const remaining = rows.length - shown.length;
    moreRow.hidden = remaining <= 0;
    if (remaining > 0) {
      const nextStep = Math.min(100, remaining);
      moreBtn.textContent = `Show ${nextStep} more`;
    }
  }

  if (rows.length === 0) {
    $('fares-tbody').innerHTML = `<tr><td colspan="8">${emptyStateHtml('No fares match this search and these filters.', { action: { label: 'Reset filters', attr: 'data-fares-reset' } })}</td></tr>`;
    return;
  }

  $('fares-tbody').innerHTML = shown
    .map((f) => {
      const safeUrl = f.validityCode
        ? buildSafeExternalUrl(`https://www.nationalrail.co.uk/ticket-types/validity/${encodeURIComponent(f.validityCode)}/`)
        : null;
      const codeHtml = f.validityCode
        ? (safeUrl
          ? `<a class="validity-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.validityCode)}</a>`
          : `<span class="crs-tag">${escapeHtml(f.validityCode)}</span>`)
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
            <div class="fare-flow">${escapeHtml(f.origin)} → ${escapeHtml(f.destination)}${tcBadge}${fmtBadge}</div>
            <div class="strategy-route">${escapeHtml(f.ticketType)}</div>
          </td>
          <td class="fare-op">${escapeHtml(f.operator)}</td>
          <td class="fare-window">${escapeHtml(f.travelWindow)}</td>
          <td>${codeHtml}</td>
          <td class="n num fare-base">${formatGBP(f.baseAdultFare)}</td>
          <td class="n num money fare-eff${f.discounted ? ' is-discounted' : ''}">${formatGBP(f.effectivePrice)}</td>
          <td class="fare-notes">
            <div class="fare-notes-main${f.clamped ? ' is-clamped' : ''}">${escapeHtml(f.effectiveNote)}</div>
            ${f.notes ? `<details class="fare-notes-more"><summary>Details</summary><div class="fare-notes-sub">${escapeHtml(f.notes)}</div></details>` : ''}
          </td>
        </tr>
      `;
    })
    .join('');
}

// ---------- Render Stations & Caps View ----------
export function renderStations(state) {
  const filter = state.stationsRoute;
  const rows = STATIONS.filter((s) => (filter === 'ALL' ? true : stationRoutes(s).includes(filter)));
  $('stations-count').textContent = `${rows.length} stations`;
  $('stations-chart-title').textContent =
    filter === 'ALL'
      ? 'Mon–Sun Contactless weekly cap across WCML, ECML, MML, BML, SWML, PDL, WRL, WNR and TfL Zones 1–6'
      : filter === 'CROSS'
        ? 'Mon–Sun Contactless weekly cap for TfL Zones 1–6'
        : `Mon–Sun Contactless weekly cap along ${filter}`;

  const outsideStations = rows.filter((s) => !s.contactlessValid || s.paygWeeklyCap == null);
  const chartMeta = $('stations-chart-meta');
  if (chartMeta) {
    chartMeta.textContent =
      outsideStations.length === 0
        ? 'All stations in this view accept TfL Contactless.'
        : `Stations without bars are outside TfL Contactless (${outsideStations.map((s) => s.name).join(', ')})`;
  }

  const chartStations = rows.filter((s) => s.paygWeeklyCap != null);
  const stage = $('stations-cap-chart');
  if (chartStations.length > 0 && state.view === 'stations') {
    const labels = chartStations.map((s) => s.crs);
    const values = chartStations.map((s) => s.paygWeeklyCap);
    const maxCap = Math.max(...values);
    const maxIdx = values.indexOf(maxCap);

    withCharts((C) => C.bars(stage, {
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
    }));
  }

  $('stations-tbody').innerHTML = rows
    .map(
      (s) => `
      <tr>
        <td class="n num cell-muted">${s.order}</td>
        <td class="cell-strong">${escapeHtml(s.name)}</td>
        <td><span class="crs-tag">${escapeHtml(s.crs)}</span></td>
        <td>${s.oysterValid ? '<span class="pill pos">Valid</span>' : '<span class="strategy-na">—</span>'}</td>
        <td>${s.contactlessValid ? '<span class="pill pos">Valid</span>' : '<span class="pill neg">Outside</span>'}</td>
        <td class="cell-muted">${s.fastTocStops ? 'Stops' : '—'}</td>
        <td class="n num">${formatGBP(s.paygDailyPeakCap)}</td>
        <td class="n num">${formatGBP(s.paygDailyOffPeakCap)}</td>
        <td class="n num money">${formatGBP(s.paygWeeklyCap)}</td>
      </tr>
    `
    )
    .join('');
}

// ---------- Render TfL Zone Lookup View ----------
export function renderZonesLookup(state) {
  if (!isTflZonesLoaded()) return;
  const allTflStations = getTflStations();
  const { query, zoneGroup, line, limit } = state.zonesLookup;
  const matches = searchTflStations({ query, zoneGroup, line });
  $('zones-count').textContent =
    matches.length === allTflStations.length
      ? `${allTflStations.length} stations`
      : `${matches.length} of ${allTflStations.length} stations`;

  if (state.view === 'zones') {
    const buckets = getZoneChartCounts();
    const labels = buckets.map((b) => b.label);
    const values = buckets.map((b) => b.count);
    const hiMap = { 1: 0, 2: 1, '2/3': 2, 3: 3, '4-6': [4, 5, 6], '7+': 7 };
    const hiIdx = Object.hasOwn(hiMap, zoneGroup) ? hiMap[zoneGroup] : [0, 1, 2, 3, 4, 5, 6];
    const bucketToGroup = ['1', '2', '2/3', '3', '4-6', '4-6', '4-6', '7+'];

    withCharts((C) => C.bars($('zones-dist-chart'), {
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
        renderZonesLookup(state);
        announceStatus(
          state.zonesLookup.zoneGroup === 'ALL'
            ? 'Showing all TfL fare zones.'
            : `Filtered TfL Zone Lookup to TfL Zone ${state.zonesLookup.zoneGroup}.`
        );
      },
    }));
  }

  const safeLimit = clampZonesLimit(limit, allTflStations.length);
  const shown = matches.slice(0, safeLimit);
  const moreRow = $('zones-more-row');
  if (matches.length > safeLimit) {
    moreRow.hidden = false;
    $('btn-zones-more').textContent = `Show more (${matches.length - safeLimit} remaining)`;
  } else {
    moreRow.hidden = true;
  }

  if (shown.length === 0) {
    $('zones-tbody').innerHTML = `<tr><td colspan="5">${emptyStateHtml(`No London stations match "${query}" with these filters. Check the spelling or clear a filter.`)}</td></tr>`;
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
      const keepName = calcTarget && (cleanTflName(calcTarget, s.name) || calcTarget.startsWith('NR:'));
      const tflNameAttr = keepName ? ` data-use-name="${escapeHtml(s.name)}"` : '';
      const idAttr = s.id ? ` data-use-id="${escapeHtml(s.id)}"` : '';
      const qualNote = s.qualifier ? ` (${s.qualifier})` : '';
      const actionHtml = calcTarget
        ? `<div class="zone-use-group">
            <button type="button" class="btn compact" data-use-calc="${escapeHtml(calcTarget)}"${tflNameAttr}${idAttr} data-use-target="from" aria-label="Calculate fare from ${escapeHtml(s.name + qualNote)}">From</button>
            <button type="button" class="btn compact" data-use-calc="${escapeHtml(calcTarget)}"${tflNameAttr}${idAttr} data-use-target="to" aria-label="Calculate fare to ${escapeHtml(s.name + qualNote)}">To</button>
          </div>`
        : `<span class="strategy-na" title="Outside calculator London Zones 1–6 and corridor coverage">Zone ${escapeHtml(s.zone)}</span>`;
      const badges = `${stepFreeBadgeHtml(s.stepFree)}${s.pinkReader ? '<span class="sp-pink-badge">Pink reader</span>' : ''}`;
      const nt = s.nearestTube && Number.isFinite(Number(s.nearestTube.distM)) && Number(s.nearestTube.distM) > 0
        ? `<div class="strategy-route">Nearest ${escapeHtml(s.nearestTube.mode || 'stop')}: ${escapeHtml(s.nearestTube.name)} (${escapeHtml(String(Math.round(Number(s.nearestTube.distM))))} m)</div>`
        : '';
      const tags = `${s.crs ? `<span class="crs-tag">${escapeHtml(s.crs)}</span> ` : ''}${s.postcode ? `<span class="crs-tag">${escapeHtml(s.postcode)}</span>` : ''}`;

      return `<tr><td><div class="zone-name">${escapeHtml(s.name)}${s.qualifier ? ` <span class="cell-note">(${escapeHtml(s.qualifier)})</span>` : ''}</div>${tags ? `<div class="zone-postcode">${tags}</div>` : ''}<div class="zone-badges">${badges}</div>${nt}</td><td><span class="${pillClass}">${escapeHtml(zoneLabel)}</span></td><td class="zone-lines">${s.linesText ? escapeHtml(s.linesText) : '—'}</td><td class="zone-tariff"><div class="num">${escapeHtml(tariff.summary)}</div><div class="strategy-route num">${escapeHtml(tariff.cap)}</div></td><td class="n">${actionHtml}</td></tr>`;
    })
    .join('');
}

export function buildLazyLoadErrorHtml(label) {
  return errorStateHtml(`${label} Check your connection, then retry.`);
}

export async function loadAndRenderZonesView(
  state,
  { loadZones = ensureTflZonesLoaded, logger = console } = {}
) {
  if (!isTflZonesLoaded()) {
    $('zones-count').textContent = 'Loading stations…';
    $('zones-tbody').innerHTML =
      `<tr><td colspan="5">${skeletonHtml(4, 'Loading London stations')}</td></tr>`;
    try {
      await loadZones();
    } catch (err) {
      logger.error('Failed to load TfL station directory:', err);
      if (state.view === 'zones') {
        $('zones-count').textContent = 'Unavailable';
        $('zones-tbody').innerHTML =
          `<tr><td colspan="5">${buildLazyLoadErrorHtml('Couldn’t load the London station list.')}</td></tr>`;
      }
      return;
    }
  }
  populateZonesControlsOnce();
  if (state.view === 'zones') renderZonesLookup(state);
}

// ---------- Fare anomalies (precomputed by scripts/build-anomalies.mjs, loaded on demand) ----------
export function renderAnomalies(state = null, opts = {}) {
  const corridor = state?.anomaliesCorridor || 'ALL';
  return Promise.all([renderTopAnomalies(corridor, opts), renderMinedAnomalies(corridor, opts)]);
}

async function renderTopAnomalies(
  corridor = 'ALL',
  {
    loadTop = () => Promise.all([import('./anomalies-data.js'), import('./anomalies.js')]),
    logger = console,
  } = {}
) {
  const tbody = $('anomalies-tbody');
  if (!anomaliesData || !buildAnomaliesHtml) {
    try {
      const [dMod, vMod] = await loadTop();
      anomaliesData = dMod.FARE_ANOMALIES;
      buildAnomaliesHtml = vMod.buildAnomaliesTablesHtml;
    } catch (err) {
      logger.error('Failed to load fare anomalies:', err);
      const errRow = (cols, msg) =>
        `<tr><td colspan="${cols}">${buildLazyLoadErrorHtml(msg)}</td></tr>`;
      if (tbody) tbody.innerHTML = errRow(6, 'Couldn’t load the fare anomalies.');
      const zonalBody = $('zonal-payg-tbody');
      if (zonalBody) zonalBody.innerHTML = errRow(6, 'Couldn’t load the Zones 1-2 comparisons.');
      const gapsBody = $('route-gaps-tbody');
      if (gapsBody) gapsBody.innerHTML = errRow(6, 'Couldn’t load the route comparisons.');
      return;
    }
  }
  const { metaText, anomaliesHtml, zonalHtml, gapsHtml } = buildAnomaliesHtml(anomaliesData, {
    escapeHtml,
    formatGBP,
    corridor,
  });
  $('anomalies-meta').textContent = metaText;
  tbody.innerHTML = anomaliesHtml;
  $('zonal-payg-tbody').innerHTML = zonalHtml;
  $('route-gaps-tbody').innerHTML = gapsHtml;
}

// Mined sections (generated from the fares and timetable feeds). Loaded separately, so a failure here leaves the tables above working.
async function renderMinedAnomalies(
  corridor = 'ALL',
  {
    loadMined = () =>
      Promise.all([import('./mined-anomalies-data.js'), import('./mined-anomalies.js')]),
    logger = console,
  } = {}
) {
  if (!minedData || !minedView) {
    try {
      const [dMod, vMod] = await loadMined();
      minedData = dMod.MINED_ANOMALIES;
      minedView = vMod;
    } catch (err) {
      logger.error('Failed to load mined fare anomalies:', err);
      document.querySelectorAll('#view-anomalies .mined-message .empty-state').forEach((el) => {
        el.outerHTML = buildLazyLoadErrorHtml('Couldn’t load this list.');
      });
      return;
    }
  }
  const day = minedView.formatTimetableDay(minedData.meta?.generatedFor);
  if (day) $('mined-day').textContent = day;
  const matchesCorridor = (row) =>
    corridor === 'ALL' ||
    row?.route === corridor ||
    (corridor === 'TL' && (row?.route === 'TL' || row?.routeLabel === 'Thameslink'));
  for (const section of minedView.MINED_SECTIONS) {
    const tbody = $(`${section.id}-tbody`);
    const built = minedView.buildMinedSectionHtml(section, minedData, { escapeHtml, formatGBP });
    tbody.innerHTML = built.html;
    let extra = built.extra;
    if (corridor !== 'ALL') {
      const kept = [];
      tbody.querySelectorAll('tr').forEach((tr) => {
        const btn = tr.querySelector('button[data-mined-idx]');
        if (!btn) {
          tr.remove();
          return;
        }
        const row = minedData[section.key]?.[Number(btn.dataset.minedIdx)];
        if (!matchesCorridor(row)) {
          tr.remove();
          return;
        }
        kept.push(tr);
      });
      if (kept.length === 0) {
        tbody.innerHTML = minedView.buildMinedMessageHtml('No anomalies on this corridor.', { escapeHtml });
        extra = 0;
      } else {
        const visibleLimit = minedView.MINED_VISIBLE_ROWS || 5;
        kept.forEach((tr, i) => {
          const rankEl = tr.querySelector('.anomaly-rank');
          if (rankEl) rankEl.textContent = String(i + 1);
          const isExtra = i >= visibleLimit;
          if (isExtra) {
            tr.setAttribute('data-mined-extra', '');
            tr.hidden = true;
          } else {
            tr.removeAttribute('data-mined-extra');
            tr.hidden = false;
          }
        });
        extra = Math.max(0, kept.length - visibleLimit);
      }
    }
    $(`${section.id}-more-row`).hidden = extra === 0;
    const more = $(`${section.id}-more`);
    more.textContent = minedView.minedMoreLabel(extra, false);
    more.setAttribute('aria-expanded', 'false');
  }
}

function toggleMinedRows(btn) {
  const rows = [...$(btn.getAttribute('aria-controls')).querySelectorAll('tr[data-mined-extra]')];
  const expanded = btn.getAttribute('aria-expanded') !== 'true';
  rows.forEach((row) => {
    row.hidden = !expanded;
  });
  btn.setAttribute('aria-expanded', String(expanded));
  btn.textContent = minedView.minedMoreLabel(rows.length, expanded);
  // Carry on from the first new row, or keep the button in view once the rows above it have gone
  if (expanded) rows[0]?.querySelector('summary, button')?.focus({ preventScroll: true });
  else btn.scrollIntoView({ block: 'nearest' });
}

// TICK-P11-05 (U8): the subtitle says what the open tab shows
export const ANOMALY_TAB_SUBTITLES = {
  'anomaly-tab-savings': 'The five biggest savings over the obvious ticket.',
  'anomaly-tab-zones': 'Where a Zones 1-2 ticket costs less than tapping in and out.',
  'anomaly-tab-routes': 'Where a restricted-route ticket costs less for the same journey.',
  'anomaly-tab-further-out': 'Where starting from a station further out costs less.',
  'anomaly-tab-splits': 'Where splitting the ticket on the same train costs less.',
  'anomaly-tab-operator': 'Where a ticket for one train company costs less than Any Permitted.',
  'anomaly-tab-combination': 'The cheapest mix of split tickets and contactless for each journey.',
  'anomaly-tab-open-return': 'Where one open return covers a trip across two days for less.',
};

function selectAnomalyTab(tab) {
  const sub = $('anomalies-sub');
  if (sub && Object.hasOwn(ANOMALY_TAB_SUBTITLES, tab.id)) sub.textContent = ANOMALY_TAB_SUBTITLES[tab.id];
  const list = $('anomaly-tabs');
  list.querySelectorAll('[role="tab"]').forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  });
  // The timetable and licence note only applies to the mined lists
  $('mined-footnote').hidden = !$(tab.getAttribute('aria-controls')).hasAttribute('data-mined');
  // Bring a half-hidden tab into view on phones, without moving the page
  list.scrollLeft = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
}

function bindAnomalyTabs() {
  const list = $('anomaly-tabs');
  list.addEventListener('click', (e) => {
    const tab = e.target.closest('[role="tab"]');
    if (tab) selectAnomalyTab(tab);
  });
  list.addEventListener('keydown', (e) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const i = tabs.indexOf(e.target);
    const nav = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 };
    const next = Object.hasOwn(nav, e.key) ? nav[e.key] : undefined;
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    selectAnomalyTab(tabs[next]);
    tabs[next].focus({ preventScroll: true });
  });
}

export function bindSecondaryEvents({ state, onOpenInCalculator }) {
  bindAnomalyTabs();

  // Benchmark controls
  $('btn-load-mkc-calc').addEventListener('click', () => {
    onOpenInCalculator({ ...JOURNEY_PRESETS[1].input, fromTflName: null, toTflName: null });
  });

  $('mkc-filter-boj').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-boj]');
    if (!btn) return;
    state.mkcBojFilter = btn.dataset.boj;
    $('mkc-filter-boj')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.boj === state.mkcBojFilter)));
    renderBenchmark(state);
  });
  initSegmentedKeyboard($('mkc-filter-boj'));

  // Fares DB controls (debounced search + paginated rows for snappy rendering)
  let faresSearchTimer = null;
  $('fares-search').addEventListener('input', (e) => {
    state.faresFilter.search = e.target.value;
    state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
    if (faresSearchTimer) clearTimeout(faresSearchTimer);
    faresSearchTimer = setTimeout(() => renderFaresDb(state), 120);
  });
  $('fares-route-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-route]');
    if (!btn) return;
    state.faresFilter.route = btn.dataset.route;
    state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
    $('fares-route-filter')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.route === state.faresFilter.route)));
    renderFaresDb(state);
  });
  initSegmentedKeyboard($('fares-route-filter'));

  const faresTypeSync = $('fares-type-sync');
  if (faresTypeSync) {
    faresTypeSync.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-type]');
      if (!btn || state.input.journeyType === btn.dataset.type) return;
      state.input.journeyType = btn.dataset.type;
      state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
      renderFaresDb(state);
    });
    initSegmentedKeyboard(faresTypeSync);
  }

  $('fares-window-filter').addEventListener('change', (e) => {
    state.faresFilter.window = e.target.value;
    state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
    renderFaresDb(state);
  });
  if ($('fares-format-filter')) {
    $('fares-format-filter').addEventListener('change', (e) => {
      state.faresFilter.format = e.target.value;
      state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
      renderFaresDb(state);
    });
  }
  $('fares-rc-sync').addEventListener('change', (e) => {
    state.input.railcard = e.target.value;
    state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
    renderFaresDb(state);
  });
  const btnFaresMore = $('btn-fares-more');
  if (btnFaresMore) {
    btnFaresMore.addEventListener('click', () => {
      const cur = Number.isFinite(Number(state.faresFilter.limit))
        ? Math.floor(Number(state.faresFilter.limit))
        : DEFAULT_FARES_PAGE_SIZE;
      state.faresFilter.limit = cur + 100;
      renderFaresDb(state);
    });
  }
  $('fares-tbody').addEventListener('click', (e) => {
    const resetBtn = e.target.closest('button[data-fares-reset]');
    if (!resetBtn) return;
    if (faresSearchTimer) clearTimeout(faresSearchTimer);
    state.faresFilter.search = '';
    state.faresFilter.route = 'ALL';
    state.faresFilter.window = 'ALL';
    state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
    $('fares-search').value = '';
    state.faresFilter.format = 'ALL';
    $('fares-window-filter').value = 'ALL';
    if ($('fares-format-filter')) $('fares-format-filter').value = 'ALL';
    $('fares-route-filter')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.route === 'ALL')));
    renderFaresDb(state);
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
      state.faresFilter.limit = DEFAULT_FARES_PAGE_SIZE;
      renderFaresDb(state);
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
    renderStations(state);
  });
  initSegmentedKeyboard($('stations-route-filter'));

  // TfL Zone Lookup controls
  $('zones-search').addEventListener('input', (e) => {
    state.zonesLookup.query = e.target.value;
    state.zonesLookup.limit = 50;
    renderZonesLookup(state);
  });

  $('zones-group-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-zgroup]');
    if (!btn) return;
    state.zonesLookup.zoneGroup = btn.dataset.zgroup;
    state.zonesLookup.limit = 50;
    $('zones-group-filter')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zgroup === state.zonesLookup.zoneGroup)));
    renderZonesLookup(state);
  });
  initSegmentedKeyboard($('zones-group-filter'));

  $('zones-line-filter').addEventListener('change', (e) => {
    state.zonesLookup.line = e.target.value;
    state.zonesLookup.limit = 50;
    renderZonesLookup(state);
  });

  $('btn-zones-more').addEventListener('click', () => {
    state.zonesLookup.limit = clampZonesLimit(Number(state.zonesLookup.limit) + 100, getTflStations().length || MAX_ZONES_LIMIT);
    renderZonesLookup(state);
  });

  const anomaliesCorridorFilter = $('anomalies-corridor-filter');
  if (anomaliesCorridorFilter) {
    anomaliesCorridorFilter.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-corridor]');
      if (!btn) return;
      state.anomaliesCorridor = btn.dataset.corridor;
      anomaliesCorridorFilter
        .querySelectorAll('button')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.corridor === state.anomaliesCorridor)));
      renderAnomalies(state);
      announceStatus(
        state.anomaliesCorridor === 'ALL'
          ? 'Showing fare anomalies for all corridors.'
          : `Filtered fare anomalies to ${btn.textContent.trim()}.`
      );
    });
    initSegmentedKeyboard(anomaliesCorridorFilter);
  }

  $('anomalies-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-anomaly-idx]');
    const a = btn && anomaliesData?.anomalies[Number(btn.dataset.anomalyIdx)];
    if (!a) return;
    onOpenInCalculator({ ...state.input, ...a.input, fromTflName: null, toTflName: null });
  });

  $('zonal-payg-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-zonal-idx]');
    const z = btn && anomaliesData?.zonalBeatsPayg?.[Number(btn.dataset.zonalIdx)];
    if (!z) return;
    onOpenInCalculator({ ...state.input, ...z.input, fromTflName: null, toTflName: null });
  });

  $('route-gaps-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-route-gap-idx]');
    const g = btn && anomaliesData?.routeGaps?.[Number(btn.dataset.routeGapIdx)];
    if (!g) return;
    const winMap = {
      Anytime: 'Weekday Peak',
      'Off-Peak': 'Weekday Off-Peak',
      'Super Off-Peak': 'Weekday Super Off-Peak',
      'Weekend Super Off-Peak': 'Weekend',
    };
    onOpenInCalculator({
      ...state.input,
      from: g.station,
      to: g.cheap?.destination || g.dear?.destination || 'London Waterloo',
      railcard: 'None',
      travelWindow: (Object.hasOwn(winMap, g.travelWindow) ? winMap[g.travelWindow] : null) || 'Weekday Peak',
      journeyType: String(g.ticketType || '').includes('Single') ? 'Single (One-Way)' : 'Return (Same Day)',
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
      fromTflName: null,
      toTflName: null,
    });
  });

  $('view-anomalies').addEventListener('click', (e) => {
    if (e.target.closest('button[data-reload-app]')) return; // handled in app.js
    const more = e.target.closest('.zones-more-row button[aria-controls]');
    if (more) {
      toggleMinedRows(more);
      return;
    }
    const btn = e.target.closest('button[data-mined-key]');
    const row = btn && minedData?.[btn.dataset.minedKey]?.[Number(btn.dataset.minedIdx)];
    if (!row) return;
    onOpenInCalculator({ ...state.input, ...row.input, fromTflName: null, toTflName: null });
  });

  $('zones-tbody').addEventListener('click', (e) => {
    if (e.target.closest('button[data-reload-app]')) return; // handled in app.js
    const btn = e.target.closest('button[data-use-calc]');
    if (!btn) return;
    onOpenInCalculator(buildCalculatorHandoff(state.input, btn.dataset));
  });
}
