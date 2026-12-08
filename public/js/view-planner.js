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
  PLANNER_LINE_GROUPS,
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
import { buildServiceRoute, locateTrain, stationNameFor, allPatternStations } from './line-patterns.js';

const MAX_ORIGINS = 6;
const GROUP_ORDER = PLANNER_LINE_GROUPS;
const FALLBACK_ORIGINS = ['PAD', 'EAL', 'KGX', 'STP', 'VIC', 'WAT', 'LST', 'EUS'];

const plannerState = {
  initialized: false,
  destination: 'WGC',
  selectedOrigins: [...(MULTI_TERMINUS_GROUPS.WGC.defaultOrigins || MULTI_TERMINUS_GROUPS.WGC.origins)],
  customOrigins: [],
  mode: 'live', // 'live' | 'scheduled'
  departTime: '09:00',
  dayType: 'weekday', // 'weekday' | 'weekend'
  splitCrs: '',
  fetchSeq: 0,
  expandedRoutes: new Set(), // serviceIds whose calling-point diagram is open
};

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
};

const byId = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function normalizedSplitCrs() {
  const cleaned = String(plannerState.splitCrs || '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(cleaned) ? cleaned : null;
}

function suggestedOriginsFor(destCrs) {
  const dest = String(destCrs || '').toUpperCase();
  const preset = MULTI_TERMINUS_GROUPS[dest];
  if (preset) return preset.origins;
  if (['SLO', 'MAI', 'HAY'].includes(dest)) {
    return ['PAD', 'EAL', 'ZFD', 'LST'].filter((c) => c !== dest);
  }
  return ['KGX', 'STP', 'PAD', 'VIC', 'WAT', 'LST'].filter((c) => c !== dest).slice(0, 4);
}

function defaultSelectedOriginsFor(destCrs) {
  const dest = String(destCrs || '').toUpperCase();
  const preset = MULTI_TERMINUS_GROUPS[dest];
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

function populateDestinationSelect() {
  const destEl = byId('planner-destination');
  if (!destEl || destEl.options.length > 0) return;

  const grouped = GROUP_ORDER.map((groupName) => {
    const items = Object.values(MULTI_TERMINUS_GROUPS).filter((g) => g.corridorGroup === groupName);
    // Within a line: the destination order follows distance from London (journey time from the first origin).
    items.sort((a, b) => {
      const ja = a.typicalJourneyMins?.[a.origins[0]] ?? 0;
      const jb = b.typicalJourneyMins?.[b.origins[0]] ?? 0;
      return ja - jb || a.label.localeCompare(b.label, 'en-GB');
    });
    if (!items.length) return '';
    return `
      <optgroup label="${escapeHtml(groupName)}">
        ${items
          .map((g) => `<option value="${escapeHtml(g.destination)}">${escapeHtml(g.label)} (${escapeHtml(g.destination)}) · ${escapeHtml(g.lineSummary)}</option>`)
          .join('')}
      </optgroup>
    `;
  }).join('');

  const presetSet = new Set(Object.keys(MULTI_TERMINUS_GROUPS));
  const otherStations = Object.values(RDM_STATIONS)
    .filter((s) => !presetSet.has(s.crs))
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

  const otherHtml = otherStations.length
    ? `
      <optgroup label="Other RDM stations">
        ${otherStations
          .map((s) => `<option value="${escapeHtml(s.crs)}">${escapeHtml(s.name)} (${escapeHtml(s.crs)})</option>`)
          .join('')}
      </optgroup>
    `
    : '';

  destEl.innerHTML = grouped + otherHtml;
  destEl.value = plannerState.destination;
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
    const preset = MULTI_TERMINUS_GROUPS[dest];
    const lineNote = preset?.lineSummary ? `${preset.lineSummary} · ` : '';
    metaEl.textContent = `${lineNote}${plannerState.selectedOrigins.length} of ${MAX_ORIGINS} origins selected`;
  }
}

function syncControlsFromState() {
  const destEl = byId('planner-destination');
  if (destEl) destEl.value = plannerState.destination;

  renderOriginSelector();

  const modeToggle = byId('planner-mode-toggle');
  if (modeToggle) {
    modeToggle.querySelectorAll('button[data-planner-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.plannerMode === plannerState.mode));
    });
  }

  const timeField = byId('planner-time-field');
  const timeInput = byId('planner-depart-time');
  if (timeField) timeField.hidden = plannerState.mode !== 'scheduled';
  if (timeInput) {
    timeInput.disabled = plannerState.mode !== 'scheduled';
    if (timeInput.value !== plannerState.departTime) timeInput.value = plannerState.departTime;
  }

  const dayToggle = byId('planner-day-type');
  if (dayToggle) {
    dayToggle.querySelectorAll('button[data-day-type]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.dayType === plannerState.dayType));
    });
  }

  const splitInput = byId('planner-split-crs');
  if (splitInput && splitInput.value.toUpperCase() !== plannerState.splitCrs) {
    splitInput.value = plannerState.splitCrs;
  }
  const splitHint = byId('planner-split-hint');
  if (splitHint) {
    const raw = String(plannerState.splitCrs || '').trim().toUpperCase();
    splitHint.textContent = raw.length > 0 && !/^[A-Z]{3}$/.test(raw) ? 'Enter 3-letter CRS (e.g. FPK)' : '';
  }
}

function londonNowMinutes() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((x) => x.type === 'hour')?.value) % 24;
    const m = Number(parts.find((x) => x.type === 'minute')?.value);
    if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
  } catch {
    // fall through
  }
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

const TRAIN_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 1.5h8A2.5 2.5 0 0 1 14.5 4v6.5a2 2 0 0 1-1.6 2l1.3 1.8h-1.6l-1.2-1.7H4.6l-1.2 1.7H1.8l1.3-1.8a2 2 0 0 1-1.6-2V4A2.5 2.5 0 0 1 4 1.5Zm-.5 3V8h9V4.5h-9ZM4.5 10a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>';

function stopNames(list, max) {
  const names = list.map((s) => s.name);
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} +${names.length - max} more`;
}

/**
 * Expandable "Called at / Calling at" row with a vertical line diagram of the
 * whole service and a marker for where the train is now.
 */
function routeDiagram(svc, { isLive, alsoBoard = [] } = {}) {
  const stops = buildServiceRoute(svc);
  const prev = stops.filter((s) => s.role === 'previous');
  const destIdx = stops.findIndex((s) => s.role === 'destination');
  const toDest = stops.filter((s, i) => s.role !== 'previous' && s.role !== 'origin' && (destIdx < 0 || i <= destIdx));
  if (!prev.length && toDest.length <= 1 && stops.length <= 2) {
    // Only the destination is known: nothing worth expanding.
    return null;
  }

  const position = svc.isCancelled ? { state: 'unknown', index: -1, fraction: 0, label: '' } : locateTrain(stops, londonNowMinutes());
  const sourceNote = isLive && !svc.isTimetableEstimate ? 'Live Darwin calling points' : 'Timetable estimate (typical stopping pattern)';
  const finalName = svc.finalDestinationName || stops[stops.length - 1]?.name || '';
  const startName = svc.originOfService || stops[0]?.name || '';

  const summaryParts = [];
  if (toDest.length) {
    summaryParts.push(`<span class="planner-route-key">Calling at</span> ${escapeHtml(stopNames(toDest, 4))}`);
  }
  if (prev.length) {
    summaryParts.push(`<span class="planner-route-key">Called at</span> ${escapeHtml(stopNames(prev.slice(-3).reverse(), 3))}${prev.length > 3 ? ' …' : ''}`);
  }
  const posPill = position.label && !['unknown', 'not-started'].includes(position.state)
    ? `<span class="pill ${position.state === 'finished' ? 'neutral' : 'accent'} planner-route-pos">${escapeHtml(position.label)}</span>`
    : '';

  const items = stops
    .map((s, i) => {
      const passed = position.state !== 'unknown' && position.state !== 'not-started' && i <= position.index && !(position.state === 'at' && i === position.index);
      const afterDest = destIdx >= 0 && i > destIdx;
      const classes = [
        'route-stop',
        `is-${s.role}`,
        passed ? 'is-passed' : '',
        afterDest ? 'is-beyond' : '',
        s.isCancelled ? 'is-cancelled' : '',
        alsoBoard.includes(String(s.crs || '').toUpperCase()) ? 'is-alt-board' : '',
      ].filter(Boolean).join(' ');

      let tag = '';
      if (s.role === 'origin') tag = 'Board here';
      else if (alsoBoard.includes(String(s.crs || '').toUpperCase())) tag = 'Or board here';
      else if (s.role === 'destination') tag = 'Alight';
      else if (s.role === 'previous') tag = s.hasActual ? 'Called' : '';
      if (s.isCancelled) tag = 'Cancelled';

      const timeDiff = s.st && s.displayTime && s.displayTime !== s.st
        ? `<span class="route-time-was">${escapeHtml(s.st)}</span>`
        : '';

      let marker = '';
      if (position.index === i && position.state !== 'unknown') {
        const frac = position.state === 'between' ? position.fraction : 0;
        const where = position.state === 'between' ? 'is-moving' : 'is-stopped';
        marker = `<span class="route-train ${where}" style="--route-frac:${frac.toFixed(2)}" title="${escapeHtml(position.label)}">${TRAIN_ICON}</span>`;
      }

      return `
        <li class="${classes}">
          <span class="route-time num">${escapeHtml(s.displayTime || '')}${timeDiff}</span>
          <span class="route-node" aria-hidden="true"></span>
          <span class="route-name">${escapeHtml(s.name)}${s.crs ? ` <span class="route-crs">${escapeHtml(s.crs)}</span>` : ''}</span>
          ${tag ? `<span class="route-tag">${escapeHtml(tag)}</span>` : ''}
          ${marker}
        </li>
      `;
    })
    .join('');

  return {
    summaryHtml: summaryParts.join(' <span class="planner-route-sep">·</span> '),
    posPill,
    bodyHtml: `
      <div class="planner-route-body">
        <p class="planner-route-meta">
          ${svc.routeLabel ? `<strong>${escapeHtml(svc.routeLabel)}</strong> · ` : ''}${escapeHtml(startName)} to ${escapeHtml(finalName)} · ${escapeHtml(sourceNote)}
        </p>
        <ol class="route-line" aria-label="Stops for the ${escapeHtml(svc.std || '')} from ${escapeHtml(svc.originName || svc.originCrs)}">
          ${items}
        </ol>
      </div>
    `,
  };
}

function renderRouteRow(svc, { isLive, alsoBoard = [], colspan = 7 }) {
  const diagram = routeDiagram(svc, { isLive, alsoBoard });
  if (!diagram) return '';
  const open = plannerState.expandedRoutes.has(svc.serviceId);
  return `
    <tr class="planner-route-row${svc.isCancelled ? ' is-cancelled' : ''}">
      <td colspan="${colspan}">
        <details class="planner-route" data-route-service="${escapeHtml(svc.serviceId)}"${open ? ' open' : ''}>
          <summary>
            <span class="planner-route-summary">${diagram.summaryHtml}</span>
            ${diagram.posPill}
          </summary>
          ${diagram.bodyHtml}
        </details>
      </td>
    </tr>
  `;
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
    tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state">Fetching multi-terminus departures...</div></td></tr>';
  }
}

function renderMultiTerminusResults(ranked, { isLive, fallbackReason, boards, generatedAt, licence }) {
  const quickestEl = byId('planner-card-quickest');
  const cheapestEl = byId('planner-card-cheapest');
  const tradeoffEl = byId('planner-tradeoff-banner');
  const tbody = byId('planner-departures-tbody');
  const noticesEl = byId('planner-notices');
  const footerEl = byId('planner-meta-footer');

  const splitCrs = normalizedSplitCrs();

  if (isLive) {
    renderStatusBadge('pos', 'Live Darwin LDBWS');
  } else if (fallbackReason) {
    renderStatusBadge('warn', `Scheduled fallback (${fallbackReason})`);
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
      const walkNote = q.walkMinutes > 0 ? ` (+${q.walkMinutes} min walk)` : '';
      const etdNote = q.etd && !/^on time$/i.test(q.etd) ? ` · Exp ${q.etd}` : '';
      quickestEl.innerHTML = `
        <div class="planner-card-head">
          <span class="pill accent">Quickest Arrival</span>
          <span class="crs-tag">${escapeHtml(q.originCrs)}</span>
        </div>
        <div class="planner-card-main num">Arr ${escapeHtml(q.estimatedArrival)} <small>(${escapeHtml(String(q.totalDoorToDoorMins))} min door-to-door)</small></div>
        <div class="planner-card-sub">
          Dep <strong>${escapeHtml(q.std)}</strong>${escapeHtml(etdNote)} from ${escapeHtml(q.originName)}${escapeHtml(walkNote)}
        </div>
        <div class="planner-card-fare">
          ${tier
            ? `<strong class="num">${escapeHtml(formatGbp(tier.price))}</strong> · ${escapeHtml(tier.label)} <span class="pill pos">${escapeHtml(tier.restrictionCode)}</span>`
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
          <span class="pill neutral">${escapeHtml(tier.restrictionCode)}</span>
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
      const note = !isLive && splitCrs
        ? `No services call at ${escapeHtml(splitCrs)} in representative offline timetable mode. Switch to Live now or clear the split CRS filter.`
        : 'No departures match the current destination, origin selection, or split-stop filter.';
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">${note}</div></td></tr>`;
    } else {
      tbody.innerHTML = groupSameTrain(ranked.candidates)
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
                    return `<li><span class="planner-also-label">also from</span> <span class="crs-tag">${escapeHtml(o.originCrs)}</span> <strong class="num">${escapeHtml(o.std)}</strong> <span class="planner-also-meta num">${escapeHtml(String(o.journeyMinutes))} min${fare}</span></li>`;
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
          const walkHtml = svc.walkMinutes > 0
            ? `<div class="planner-sub-cell">+${svc.walkMinutes} min walk</div>`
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
                <span class="pill pos">${escapeHtml(t.restrictionCode)}</span>
              </div>
              <div class="planner-sub-cell">${escapeHtml(t.label)}</div>
              ${barNote}
            `;
          }

          let splitCellHtml = '<span class="pill neutral">Direct / any</span>';
          if (splitCrs) {
            splitCellHtml = svc.callsAtSplit
              ? `<span class="pill pos">Calls at ${escapeHtml(splitCrs)}</span>`
              : `<span class="pill warn">Skips ${escapeHtml(splitCrs)}</span>`;
          }

          const d2dText = svc.totalDoorToDoorMins !== svc.journeyMinutes
            ? `<div class="planner-sub-cell num">${svc.totalDoorToDoorMins} min total</div>`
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
              <td>
                <strong class="num">${escapeHtml(svc.std)}</strong>
                <div>${depStatusBadge}</div>
              </td>
              <td class="num"><strong>${svc.isCancelled ? '-' : escapeHtml(svc.estimatedArrival)}</strong></td>
              <td class="n num">
                <strong>${svc.isCancelled ? '-' : `${svc.journeyMinutes} min`}</strong>
                ${d2dText}
              </td>
              <td>
                <div>${escapeHtml(svc.operator)}</div>
                <div class="planner-sub-cell">${platText}</div>
              </td>
              <td>${fareCellHtml}</td>
              <td>${splitCellHtml}</td>
            </tr>
            ${renderRouteRow(svc, { isLive, alsoBoard: others.map((o) => o.originCrs) })}
          `;
        })
        .join('');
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

async function renderMultiTerminusPanel() {
  const dest = plannerState.destination;
  const origins = plannerState.selectedOrigins.length
    ? plannerState.selectedOrigins
    : defaultSelectedOriginsFor(dest);
  const splitCrs = normalizedSplitCrs();
  const seq = ++plannerState.fetchSeq;

  if (plannerState.mode === 'live') {
    renderMultiTerminusLoading();
    const liveRes = await fetchLiveMultiTerminus({ origins, destination: dest, rows: 8 });
    if (seq !== plannerState.fetchSeq) return;

    if (liveRes.ok && Array.isArray(liveRes.boards) && liveRes.boards.length > 0) {
      const ranked = rankMultiTerminusDepartures({
        origins,
        destination: dest,
        boards: liveRes.boards,
        departTime: null,
        dayType: plannerState.dayType,
        requiredSplitCrs: splitCrs,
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
      requiredSplitCrs: splitCrs,
    });
    if (!ranked.quickest && !splitCrs) {
      ranked = rankMultiTerminusDepartures({
        origins,
        destination: dest,
        boards: schedBoards,
        departTime: null,
        dayType: plannerState.dayType,
        requiredSplitCrs: splitCrs,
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
    requiredSplitCrs: splitCrs,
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
  const destEl = byId('planner-destination');
  if (destEl) {
    destEl.addEventListener('change', (e) => {
      const nextDest = String(e.target.value || '').toUpperCase();
      if (!nextDest) return;
      plannerState.destination = nextDest;
      plannerState.expandedRoutes.clear();
      resetOriginsForDestination(nextDest);
      syncControlsFromState();
      renderMultiTerminusPanel();
    });
  }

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

  const modeToggle = byId('planner-mode-toggle');
  if (modeToggle) {
    modeToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-planner-mode]');
      if (!btn || plannerState.mode === btn.dataset.plannerMode) return;
      plannerState.mode = btn.dataset.plannerMode;
      syncControlsFromState();
      renderMultiTerminusPanel();
      renderNextFastestPanel();
    });
  }

  const timeInput = byId('planner-depart-time');
  if (timeInput) {
    timeInput.addEventListener('change', (e) => {
      plannerState.departTime = e.target.value || '09:00';
      if (plannerState.mode === 'scheduled') {
        renderMultiTerminusPanel();
        renderNextFastestPanel();
      }
    });
  }

  const dayToggle = byId('planner-day-type');
  if (dayToggle) {
    dayToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-day-type]');
      if (!btn || plannerState.dayType === btn.dataset.dayType) return;
      plannerState.dayType = btn.dataset.dayType;
      syncControlsFromState();
      renderMultiTerminusPanel();
      renderNextFastestPanel();
    });
  }

  const splitInput = byId('planner-split-crs');
  if (splitInput) {
    splitInput.addEventListener('input', (e) => {
      const val = String(e.target.value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
      plannerState.splitCrs = val;
      if (e.target.value !== val) e.target.value = val;
      syncControlsFromState();
      if (val.length === 0 || val.length === 3) renderMultiTerminusPanel();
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
}

export function applyPlannerParams(rawParams) {
  if (!rawParams) return;
  const get = (k) => (typeof rawParams.get === 'function' ? rawParams.get(k) : rawParams[k]);
  const toCrs = String(get('to') || '').trim().toUpperCase();
  if (toCrs && (MULTI_TERMINUS_GROUPS[toCrs] || RDM_STATIONS[toCrs])) {
    plannerState.destination = toCrs;
    resetOriginsForDestination(toCrs);
  }
  const originsRaw = String(get('origins') || '').trim();
  if (originsRaw) {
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
  if (/^\d{2}:\d{2}$/.test(time)) plannerState.departTime = time;
  const day = String(get('dayType') || get('day') || '').trim().toLowerCase();
  if (day === 'weekday' || day === 'weekend') plannerState.dayType = day;

  if (plannerState.initialized) {
    syncControlsFromState();
    renderMultiTerminusPanel();
  }
}

export function initPlannerView() {
  if (plannerState.initialized) return;
  const root = byId('view-planner');
  if (!root) return;
  populateDestinationSelect();
  syncControlsFromState();
  bindEvents();
  plannerState.initialized = true;
}

export function renderPlannerView() {
  initPlannerView();
  syncControlsFromState();
  return Promise.all([renderMultiTerminusPanel(), renderNextFastestPanel()]);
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
  const rows = result.rows.filter((r) => !q || r.destName.toLowerCase().includes(q) || r.destCrs.toLowerCase() === q);
  if (!rows.length) {
    boardEl.innerHTML = `<div class="empty-state">${result.rows.length ? 'No destinations match that search.' : 'No departures found from these stations in the next two hours.'}</div>`;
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
        <span class="nf-arr num">${escapeHtml(r.arrival)} <small>${escapeHtml(String(r.journeyMinutes))} min</small></span>`;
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

async function renderNextFastestPanel() {
  if (!byId('nf-board')) return;
  renderNextFastestControls();
  const seq = ++nfState.fetchSeq;
  const badge = byId('nf-status-badge');
  const foot = byId('nf-foot');
  const origins = nfState.origins;
  if (!origins.length) {
    byId('nf-board').innerHTML = '<div class="empty-state">Add at least one station to build the board.</div>';
    return;
  }

  let result;
  let isLive = false;
  let note = '';
  if (plannerState.mode === 'live') {
    if (badge) { badge.className = 'pill neutral'; badge.textContent = 'Checking live boards...'; }
    const live = await fetchLiveStationBoards({ origins, rows: 20 });
    if (seq !== nfState.fetchSeq) return;
    if (live.ok && live.boards?.length) {
      result = buildNextFastestBoard({ boards: live.boards });
      isLive = true;
      note = 'Live Darwin departures (next 20 trains per station).';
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
  nfState.lastResult = { result, isLive };
  if (badge) {
    badge.className = `pill ${isLive ? 'pos' : 'neutral'}`;
    badge.textContent = isLive ? 'Live Darwin LDBWS' : 'Timetable estimate';
  }
  if (foot) {
    foot.textContent = `${note} ${result.rows.length} destinations. Earliest arrival wins; on a tie, the later departure. Tap a row for its calling points.`;
  }
  renderNextFastestBoardHtml(result, { isLive });
}

function bindNextFastestEvents() {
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
      if (nfState.lastResult) renderNextFastestBoardHtml(nfState.lastResult.result, { isLive: nfState.lastResult.isLive });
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
