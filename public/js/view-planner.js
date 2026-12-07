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
  PLANNER_LICENCE,
  buildScheduledBoards,
  rankMultiTerminusDepartures,
  fetchLiveMultiTerminus,
} from './journey-planner.js';
import { RDM_STATIONS, getRdmStationInfo, RDM_STATIONS_META } from './rdm-stations.js';

const MAX_ORIGINS = 6;
const GROUP_ORDER = [
  'ECML & Great Northern',
  'Elizabeth line, GWML & GEML',
  'Brighton & Thameslink',
  'WCML & South Western',
];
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
        const shortName = info ? info.name.replace(/^London\s+/i, '') : crs;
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
      tbody.innerHTML = ranked.candidates
        .map((svc) => {
          const isQuickest = ranked.quickest && ranked.quickest.serviceId === svc.serviceId;
          const isCheapest = ranked.cheapestValid && ranked.cheapestValid.serviceId === svc.serviceId;
          const rowClasses = [
            svc.isCancelled ? 'is-cancelled' : '',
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
    });
  }

  const timeInput = byId('planner-depart-time');
  if (timeInput) {
    timeInput.addEventListener('change', (e) => {
      plannerState.departTime = e.target.value || '09:00';
      if (plannerState.mode === 'scheduled') renderMultiTerminusPanel();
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

  const refreshBtn = byId('planner-refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      renderMultiTerminusPanel();
    });
  }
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
  return renderMultiTerminusPanel();
}
