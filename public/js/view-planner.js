/**
 * M6 UI Controller: Multi-Terminus "Next Valid Train" Planner & Cross-London Dijkstra Pathfinder.
 *
 * Strictly zero-dependency native browser ESM, CSP-compliant (zero inline handlers/styles),
 * and RDM Open Licence compliant (strips & escapes Darwin nrccMessages HTML, attributes
 * National Rail / Rail Delivery Group with non-endorsement & "as is" notice).
 */
import {
  MULTI_TERMINUS_GROUPS,
  PLANNER_LICENCE,
  buildScheduledBoards,
  rankMultiTerminusDepartures,
  fetchLiveMultiTerminus,
} from './journey-planner.js';
import { findCrossLondonRoutes } from './pathfinder.js';
import { LONDON_NODES } from './london-graph.js';
import { getRdmStationInfo, RDM_STATIONS_META } from './rdm-stations.js';

const CROSS_LONDON_PRESETS = [
  { id: 'put-eus', from: 'PUT', to: 'EUS', label: 'Putney -> Euston' },
  { id: 'rmd-sra', from: 'RMD', to: 'SRA', label: 'Richmond -> Stratford' },
  { id: 'wim-hhy', from: 'WIM', to: 'HHY', label: 'Wimbledon -> Highbury & Islington' },
];

const PATHFINDER_RAILCARDS = [
  { id: 'None', label: 'No Railcard' },
  { id: '16-25', label: '16-25 Railcard' },
  { id: '26-30', label: '26-30 Railcard' },
  { id: 'Senior', label: 'Senior Railcard' },
  { id: 'Disabled Persons', label: 'Disabled Persons Railcard' },
];

const MODE_BADGES = {
  NR: { label: 'NR', cls: 'mode-nr' },
  LU: { label: 'Tube', cls: 'mode-lu' },
  LO: { label: 'Overground', cls: 'mode-lo' },
  EL: { label: 'Elizabeth', cls: 'mode-el' },
  WALK: { label: 'Walk', cls: 'mode-walk' },
};

const plannerState = {
  initialized: false,
  destination: 'WGC',
  mode: 'live', // 'live' | 'scheduled'
  departTime: '09:00',
  dayType: 'weekday', // 'weekday' | 'weekend'
  splitCrs: '',
  fetchSeq: 0,
  crossFrom: 'PUT',
  crossTo: 'EUS',
  crossWindow: 'offpeak',
  crossRailcard: 'None',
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

function ensureViewMarkup() {
  const root = byId('view-planner');
  if (!root || byId('planner-corridor')) return;
  root.innerHTML = `
    <div class="title-row">
      <div>
        <p class="eyebrow">Live &amp; orbital routing</p>
        <h1>Journey planner &amp; cross-London routes</h1>
        <p class="sub">Compare multi-terminus National Rail departures and Zone 1-avoiding cross-London routes.</p>
      </div>
    </div>

    <section class="panel planner-panel" id="planner-termini-panel" aria-label="Multi-terminus departure planner">
      <header>
        <div>
          <h2>Multi-terminus next valid train</h2>
          <p class="meta">Compare London termini simultaneously for quickest arrival vs cheapest valid walk-up ticket.</p>
        </div>
        <span class="pill neutral" id="planner-status-badge">Ready</span>
      </header>

      <div class="planner-controls">
        <div class="field planner-field-corridor">
          <label for="planner-corridor">Destination corridor</label>
          <select id="planner-corridor" class="input"></select>
        </div>

        <div class="field">
          <label id="planner-mode-label">Departure source</label>
          <div class="segmented" id="planner-mode-toggle" role="group" aria-labelledby="planner-mode-label">
            <button type="button" data-planner-mode="live" aria-pressed="true">Live now</button>
            <button type="button" data-planner-mode="scheduled" aria-pressed="false">Choose time</button>
          </div>
        </div>

        <div class="field" id="planner-time-field" hidden>
          <label for="planner-depart-time">Depart from</label>
          <input type="time" id="planner-depart-time" class="input" value="09:00">
        </div>

        <div class="field">
          <label id="planner-day-label">Day type</label>
          <div class="segmented" id="planner-day-type" role="group" aria-labelledby="planner-day-label">
            <button type="button" data-day-type="weekday" aria-pressed="true">Weekday</button>
            <button type="button" data-day-type="weekend" aria-pressed="false">Weekend</button>
          </div>
        </div>

        <div class="field planner-field-split">
          <label for="planner-split-crs">Split stop (optional)</label>
          <input type="text" id="planner-split-crs" class="input planner-crs-input" maxlength="3" placeholder="e.g. FPK, HAT, PBR" autocomplete="off">
          <span class="hint" id="planner-split-hint"></span>
        </div>

        <div class="planner-refresh-wrap">
          <button type="button" class="btn primary" id="planner-refresh-btn">Refresh</button>
        </div>
      </div>

      <div class="notice-banner positive planner-tradeoff-banner" id="planner-tradeoff-banner" hidden></div>

      <div class="planner-summary-grid" id="planner-summary-cards">
        <article class="planner-summary-card is-quickest" id="planner-card-quickest"></article>
        <article class="planner-summary-card is-cheapest" id="planner-card-cheapest"></article>
      </div>

      <div class="table-wrap">
        <table class="planner-table">
          <thead>
            <tr>
              <th>Origin</th>
              <th>Dep</th>
              <th>Est. Arrival</th>
              <th class="n">Journey</th>
              <th>Operator / Platform</th>
              <th>Cheapest Valid Fare</th>
              <th>Split-stop</th>
            </tr>
          </thead>
          <tbody id="planner-departures-tbody"></tbody>
        </table>
      </div>

      <section class="planner-notices" id="planner-notices" aria-label="National Rail service notices" hidden></section>
      <footer class="planner-meta-footer" id="planner-meta-footer"></footer>
    </section>

    <section class="panel pathfinder-panel" id="planner-cross-london-panel" aria-label="Cross-London shortest vs cheapest pathfinder">
      <header>
        <div>
          <h2>Cross-London shortest time vs cheapest path</h2>
          <p class="meta">Multi-objective Dijkstra comparing Zone 1 direct routes vs Zone 1-avoiding Overground orbital links.</p>
        </div>
        <span class="pill accent">March 2026 PAYG</span>
      </header>

      <div class="pathfinder-presets" id="pathfinder-presets" role="group" aria-label="Quick-pick cross-London routes">
        <button type="button" class="btn compact pathfinder-preset-btn" data-from="PUT" data-to="EUS" aria-pressed="true">Putney -&gt; Euston</button>
        <button type="button" class="btn compact pathfinder-preset-btn" data-from="RMD" data-to="SRA" aria-pressed="false">Richmond -&gt; Stratford</button>
        <button type="button" class="btn compact pathfinder-preset-btn" data-from="WIM" data-to="HHY" aria-pressed="false">Wimbledon -&gt; Highbury &amp; Islington</button>
      </div>

      <div class="pathfinder-controls">
        <div class="field">
          <label for="pathfinder-from">From station</label>
          <select id="pathfinder-from" class="input"></select>
        </div>
        <div class="field">
          <label for="pathfinder-to">To station</label>
          <select id="pathfinder-to" class="input"></select>
        </div>
        <div class="field">
          <label for="pathfinder-window">Travel window</label>
          <select id="pathfinder-window" class="input">
            <option value="offpeak">Off-Peak</option>
            <option value="peak">Peak</option>
          </select>
        </div>
        <div class="field">
          <label for="pathfinder-railcard">Railcard</label>
          <select id="pathfinder-railcard" class="input"></select>
        </div>
      </div>

      <div class="notice-banner positive pathfinder-tradeoff" id="pathfinder-tradeoff"></div>

      <div class="pathfinder-cards-grid" id="pathfinder-cards-grid">
        <article class="pathfinder-route-card is-fastest" id="pathfinder-card-fastest"></article>
        <article class="pathfinder-route-card is-cheapest" id="pathfinder-card-cheapest"></article>
      </div>
    </section>
  `;
}

function populateStaticSelects() {
  const corridorEl = byId('planner-corridor');
  if (corridorEl && corridorEl.options.length === 0) {
    corridorEl.innerHTML = Object.values(MULTI_TERMINUS_GROUPS)
      .map((g) => {
        const label = `(${g.origins.join(' | ')}) -> ${g.destination} · ${g.label}`;
        return `<option value="${escapeHtml(g.destination)}">${escapeHtml(label)}</option>`;
      })
      .join('');
    corridorEl.value = plannerState.destination;
  }

  const nodeOptions = Object.values(LONDON_NODES)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
    .map((n) => {
      const zLabel = n.zones.length > 1 ? `Z${n.zones.join('/')}` : `Z${n.zones[0]}`;
      return `<option value="${escapeHtml(n.id)}">${escapeHtml(n.name)} (${escapeHtml(n.id)} · ${escapeHtml(zLabel)})</option>`;
    })
    .join('');

  const fromEl = byId('pathfinder-from');
  if (fromEl && fromEl.options.length === 0) {
    fromEl.innerHTML = nodeOptions;
    fromEl.value = plannerState.crossFrom;
  }

  const toEl = byId('pathfinder-to');
  if (toEl && toEl.options.length === 0) {
    toEl.innerHTML = nodeOptions;
    toEl.value = plannerState.crossTo;
  }

  const rcEl = byId('pathfinder-railcard');
  if (rcEl && rcEl.options.length === 0) {
    rcEl.innerHTML = PATHFINDER_RAILCARDS
      .map((rc) => `<option value="${escapeHtml(rc.id)}">${escapeHtml(rc.label)}</option>`)
      .join('');
    rcEl.value = plannerState.crossRailcard;
  }

  const winEl = byId('pathfinder-window');
  if (winEl) winEl.value = plannerState.crossWindow;
}

function syncControlsFromState() {
  const corridorEl = byId('planner-corridor');
  if (corridorEl) corridorEl.value = plannerState.destination;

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
    if (raw.length > 0 && !/^[A-Z]{3}$/.test(raw)) {
      splitHint.textContent = 'Enter 3-letter CRS (e.g. FPK)';
    } else {
      splitHint.textContent = '';
    }
  }

  const fromEl = byId('pathfinder-from');
  const toEl = byId('pathfinder-to');
  const winEl = byId('pathfinder-window');
  const rcEl = byId('pathfinder-railcard');
  if (fromEl) fromEl.value = plannerState.crossFrom;
  if (toEl) toEl.value = plannerState.crossTo;
  if (winEl) winEl.value = plannerState.crossWindow;
  if (rcEl) rcEl.value = plannerState.crossRailcard;

  const presetsEl = byId('pathfinder-presets');
  if (presetsEl) {
    presetsEl.querySelectorAll('button[data-from][data-to]').forEach((btn) => {
      const match = btn.dataset.from === plannerState.crossFrom && btn.dataset.to === plannerState.crossTo;
      btn.setAttribute('aria-pressed', String(match));
    });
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

  // Tradeoff banner
  if (tradeoffEl) {
    if (ranked.tradeoff && ranked.tradeoff.saveGbp > 0) {
      tradeoffEl.hidden = false;
      tradeoffEl.innerHTML = `<strong>Cheapest crossover available:</strong> <p>${escapeHtml(ranked.tradeoff.summary)}</p>`;
    } else {
      tradeoffEl.hidden = true;
      tradeoffEl.innerHTML = '';
    }
  }

  // Highlight Card 1: Quickest Arrival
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
        <div class="planner-card-sub">No matching departures found for this filter.</div>
      `;
    }
  }

  // Highlight Card 2: Cheapest Valid Ticket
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

  // Ranked departures table
  if (tbody) {
    if (!ranked.candidates || ranked.candidates.length === 0) {
      const note = !isLive && splitCrs
        ? `No services call at ${escapeHtml(splitCrs)} in representative offline timetable mode. Switch to Live now or clear the split CRS filter.`
        : 'No departures match the current corridor, time, or split-stop filter.';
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

  // Darwin NRCC service notices (HTML stripped + escaped)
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

  // Timestamp + Mandatory RDM Open Licence Attribution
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
  const preset = MULTI_TERMINUS_GROUPS[dest] || MULTI_TERMINUS_GROUPS.WGC;
  const origins = preset.origins;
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

function renderRouteCardHtml(title, badgeCls, route) {
  if (!route) {
    return `<div class="empty-state">No route available.</div>`;
  }
  const z1Badge = route.avoidsZone1
    ? '<span class="pill pos">Avoids Zone 1</span>'
    : '<span class="pill neutral">Via Zone 1</span>';
  const mixBadge = `<span class="pill accent">${escapeHtml(route.modeMix)}</span>`;

  const pinkHtml = route.pinkCardReaderStations && route.pinkCardReaderStations.length > 0
    ? `
      <div class="pink-reader-callout" role="note">
        <strong>Pink Card Reader tap required:</strong>
        <span>Touch a pink reader at ${escapeHtml(route.pinkCardReaderStations.join(', '))} to prove Zone 1 avoidance.</span>
      </div>
    `
    : '';

  const legsHtml = (route.legs || []).length === 0
    ? '<li class="route-leg-empty">Origin and destination are the same station.</li>'
    : route.legs
        .map((leg) => {
          const mb = MODE_BADGES[leg.mode] || { label: leg.mode, cls: 'mode-nr' };
          const stopsText = leg.mode !== 'WALK' && leg.stops > 1 ? ` · ${leg.stops} stops` : '';
          return `
            <li class="route-leg-item">
              <div class="route-leg-top">
                <span class="route-leg-stations">${escapeHtml(leg.fromName)} -&gt; ${escapeHtml(leg.toName)}</span>
                <span class="route-leg-mins num">${escapeHtml(String(leg.mins))} min</span>
              </div>
              <div class="route-leg-meta">
                <span class="mode-badge ${mb.cls}">${escapeHtml(mb.label)}</span>
                <span class="route-leg-line">${escapeHtml(leg.line)}${escapeHtml(stopsText)}</span>
              </div>
            </li>
          `;
        })
        .join('');

  return `
    <div class="pathfinder-card-head">
      <h3>${escapeHtml(title)}</h3>
      <div class="pathfinder-card-badges">
        ${z1Badge}
        ${mixBadge}
      </div>
    </div>
    <div class="pathfinder-metrics">
      <div class="pathfinder-metric">
        <span class="pathfinder-metric-label">Total time</span>
        <strong class="pathfinder-metric-val num">${escapeHtml(String(route.totalMins))} min</strong>
      </div>
      <div class="pathfinder-metric">
        <span class="pathfinder-metric-label">PAYG fare</span>
        <strong class="pathfinder-metric-val num ${badgeCls}">${escapeHtml(formatGbp(route.fareGbp))}</strong>
      </div>
    </div>
    ${pinkHtml}
    <ol class="route-legs">${legsHtml}</ol>
  `;
}

function renderCrossLondonPanel() {
  const tradeoffEl = byId('pathfinder-tradeoff');
  const fastestEl = byId('pathfinder-card-fastest');
  const cheapestEl = byId('pathfinder-card-cheapest');
  if (!tradeoffEl || !fastestEl || !cheapestEl) return;

  if (plannerState.crossFrom === plannerState.crossTo) {
    tradeoffEl.className = 'notice-banner pathfinder-tradeoff';
    tradeoffEl.innerHTML = '<strong>Same station selected:</strong> <p>Pick two different London stations to compare fastest vs Zone 1-avoiding routes.</p>';
    fastestEl.innerHTML = '<div class="empty-state">Select a different destination station.</div>';
    cheapestEl.innerHTML = '<div class="empty-state">Select a different destination station.</div>';
    return;
  }

  const res = findCrossLondonRoutes(plannerState.crossFrom, plannerState.crossTo, {
    window: plannerState.crossWindow,
    railcard: plannerState.crossRailcard,
  });

  if (!res.ok) {
    tradeoffEl.className = 'notice-banner pathfinder-tradeoff';
    tradeoffEl.innerHTML = `<strong>Route unavailable:</strong> <p>${escapeHtml(res.error || 'Could not compute route.')}</p>`;
    fastestEl.innerHTML = '';
    cheapestEl.innerHTML = '';
    return;
  }

  const { fastest, cheapest, tradeoff } = res;
  if (tradeoff.costSavingGbp > 0) {
    tradeoffEl.className = 'notice-banner positive pathfinder-tradeoff';
    const rateNote = tradeoff.valuePerHourGbp
      ? ` (${formatGbp(tradeoff.valuePerHourGbp)}/hr time tradeoff)`
      : '';
    tradeoffEl.innerHTML = `
      <strong>Save ${escapeHtml(formatGbp(tradeoff.costSavingGbp))} for +${escapeHtml(String(tradeoff.timeDiffMins))} mins</strong>
      <p>${escapeHtml(tradeoff.summary)}${escapeHtml(rateNote)}</p>
    `;
  } else {
    tradeoffEl.className = 'notice-banner positive pathfinder-tradeoff';
    tradeoffEl.innerHTML = `
      <strong>Fastest is also cheapest (${escapeHtml(formatGbp(fastest.fareGbp))}, ${escapeHtml(String(fastest.totalMins))} mins)</strong>
      <p>${escapeHtml(tradeoff.summary)}</p>
    `;
  }

  fastestEl.innerHTML = renderRouteCardHtml('Fastest Path', 'is-accent-price', fastest);
  cheapestEl.innerHTML = renderRouteCardHtml('Cheapest Path', 'is-positive-price', cheapest);
}

function bindEvents() {
  const corridorEl = byId('planner-corridor');
  if (corridorEl) {
    corridorEl.addEventListener('change', (e) => {
      plannerState.destination = e.target.value;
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

  const presetsEl = byId('pathfinder-presets');
  if (presetsEl) {
    presetsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-from][data-to]');
      if (!btn) return;
      const from = btn.dataset.from;
      const to = btn.dataset.to;
      if (!LONDON_NODES[from] || !LONDON_NODES[to]) return;
      plannerState.crossFrom = from;
      plannerState.crossTo = to;
      syncControlsFromState();
      renderCrossLondonPanel();
    });
  }

  const fromEl = byId('pathfinder-from');
  if (fromEl) {
    fromEl.addEventListener('change', (e) => {
      plannerState.crossFrom = e.target.value;
      syncControlsFromState();
      renderCrossLondonPanel();
    });
  }

  const toEl = byId('pathfinder-to');
  if (toEl) {
    toEl.addEventListener('change', (e) => {
      plannerState.crossTo = e.target.value;
      syncControlsFromState();
      renderCrossLondonPanel();
    });
  }

  const winEl = byId('pathfinder-window');
  if (winEl) {
    winEl.addEventListener('change', (e) => {
      plannerState.crossWindow = e.target.value;
      renderCrossLondonPanel();
    });
  }

  const rcEl = byId('pathfinder-railcard');
  if (rcEl) {
    rcEl.addEventListener('change', (e) => {
      plannerState.crossRailcard = e.target.value;
      renderCrossLondonPanel();
    });
  }
}

export function initPlannerView() {
  if (plannerState.initialized) return;
  const root = byId('view-planner');
  if (!root) return;
  ensureViewMarkup();
  populateStaticSelects();
  syncControlsFromState();
  bindEvents();
  plannerState.initialized = true;
  renderCrossLondonPanel();
}

export function renderPlannerView() {
  initPlannerView();
  syncControlsFromState();
  renderCrossLondonPanel();
  return renderMultiTerminusPanel();
}
