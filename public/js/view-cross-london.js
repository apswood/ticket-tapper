/**
 * Dedicated Cross-London Dijkstra Pathfinder UI Controller (#cross-london).
 *
 * Compares Shortest Time vs Cheapest Zone 1-avoiding Overground orbital routes
 * using public/js/pathfinder.js and March 2026 TfL PAYG fares.
 * Zero external dependencies, native browser ESM, strict CSP-compliant.
 */
import { findCrossLondonRoutes } from './pathfinder.js';
import { emptyStateHtml } from './ui-utils.js';
import { lineKeysFor, stripWidth } from './line-colours.js';
import { LONDON_NODES } from './london-graph.js';
import { OSI_RULES, OSI_META, expandOsiRule } from './osi-data.js';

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

const RECENT_STORAGE_KEY = 'ticket-tapper-pathfinder-recent:v1';
const SAVED_ROUTES_KEY = 'ticket-tapper-saved-routes:v1';
const MAX_QUICK_PICKS = 4;

const crossState = {
  initialized: false,
  from: 'PUT',
  to: 'EUS',
  window: 'offpeak', // 'offpeak' | 'peak'
  railcard: 'None',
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

function normalizeRailcardParam(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  const exact = PATHFINDER_RAILCARDS.find((r) => r.id.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact.id;
  const stripped = trimmed.replace(/\s*Railcard$/i, '').trim();
  const match = PATHFINDER_RAILCARDS.find((r) => r.id.toLowerCase() === stripped.toLowerCase());
  return match ? match.id : null;
}

function readStorageArray(key) {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Quick picks come from the user's own history: recent cross-London searches
 * first, then saved calculator routes whose two ends are both on the London
 * graph. Unknown stations, same-station pairs and duplicates are dropped.
 */
export function buildQuickPicks({ recent = [], saved = [], nodes = LONDON_NODES, limit = MAX_QUICK_PICKS } = {}) {
  const picks = [];
  const seen = new Set();
  const add = (from, to) => {
    const f = String(from || '').toUpperCase();
    const t = String(to || '').toUpperCase();
    if (!nodes[f] || !nodes[t] || f === t) return;
    const key = `${f}|${t}`;
    if (seen.has(key)) return;
    seen.add(key);
    picks.push({ from: f, to: t, label: `${nodes[f].name} \u2192 ${nodes[t].name}` });
  };
  for (const r of recent) add(r?.from, r?.to);
  for (const r of saved) add(r?.input?.from, r?.input?.to);
  return picks.slice(0, limit);
}

export function pushRecentSearch(list, from, to, limit = MAX_QUICK_PICKS) {
  const next = [{ from, to }, ...list.filter((r) => !(r?.from === from && r?.to === to))];
  return next.slice(0, limit);
}

function recordRecentSearch() {
  if (crossState.from === crossState.to) return;
  try {
    const next = pushRecentSearch(readStorageArray(RECENT_STORAGE_KEY), crossState.from, crossState.to);
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable (private mode / quota): quick picks are optional */
  }
  renderQuickPicks();
}

function renderQuickPicks() {
  const el = byId('pathfinder-presets');
  if (!el) return;
  const picks = buildQuickPicks({
    recent: readStorageArray(RECENT_STORAGE_KEY),
    saved: readStorageArray(SAVED_ROUTES_KEY),
  });
  el.hidden = picks.length === 0;
  el.innerHTML = picks
    .map(
      (p) =>
        `<button type="button" class="btn compact pathfinder-preset-btn" data-from="${escapeHtml(p.from)}" data-to="${escapeHtml(p.to)}" aria-pressed="${String(
          p.from === crossState.from && p.to === crossState.to,
        )}">${escapeHtml(p.label)}</button>`,
    )
    .join('');
}

function populateCrossSelects() {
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
    fromEl.value = crossState.from;
  }

  const toEl = byId('pathfinder-to');
  if (toEl && toEl.options.length === 0) {
    toEl.innerHTML = nodeOptions;
    toEl.value = crossState.to;
  }

  const rcEl = byId('pathfinder-railcard');
  if (rcEl && rcEl.options.length === 0) {
    rcEl.innerHTML = PATHFINDER_RAILCARDS
      .map((rc) => `<option value="${escapeHtml(rc.id)}">${escapeHtml(rc.label)}</option>`)
      .join('');
    rcEl.value = crossState.railcard;
  }

  const winEl = byId('pathfinder-window');
  if (winEl) winEl.value = crossState.window;
}

function syncCrossControls() {
  const fromEl = byId('pathfinder-from');
  const toEl = byId('pathfinder-to');
  const winEl = byId('pathfinder-window');
  const rcEl = byId('pathfinder-railcard');
  if (fromEl) fromEl.value = crossState.from;
  if (toEl) toEl.value = crossState.to;
  if (winEl) winEl.value = crossState.window;
  if (rcEl) rcEl.value = crossState.railcard;

  const presetsEl = byId('pathfinder-presets');
  if (presetsEl) {
    presetsEl.querySelectorAll('button[data-from][data-to]').forEach((btn) => {
      const match = btn.dataset.from === crossState.from && btn.dataset.to === crossState.to;
      btn.setAttribute('aria-pressed', String(match));
    });
  }
}

// U7: line colour classes for a leg; a second line on a shared section adds ln2-*
function lineClasses(leg) {
  const [a, b] = lineKeysFor(leg.line, leg.mode);
  return `ln-${a}${b ? ` ln2-${b} is-dual` : ''}`;
}

// U7: the route as a small line strip, a coloured segment per leg with a stop at each change.
// Decorative: the leg list below carries the same information as text.
function routeStripHtml(route) {
  const legs = route?.legs || [];
  if (!legs.length) return '';
  const segs = legs
    .map((leg) => {
      const title = `${leg.fromName} to ${leg.toName}: ${leg.line}`;
      return `<span class="rs-seg rs-w${stripWidth(leg.mins)} ${lineClasses(leg)}" title="${escapeHtml(title)}"><i class="rs-stop"></i></span>`;
    })
    .join('');
  const first = legs[0].fromName;
  const last = legs[legs.length - 1].toName;
  return `
    <div class="route-strip" aria-hidden="true">
      <div class="rs-track">${segs}<i class="rs-stop rs-end"></i></div>
      <div class="rs-ends"><span>${escapeHtml(first)}</span><span>${escapeHtml(last)}</span></div>
    </div>`;
}

function renderRouteCardHtml(title, badgeCls, route) {
  if (!route) {
    return emptyStateHtml('No route found between these stations.');
  }
  const z1Badge = route.avoidsZone1
    ? '<span class="pill pos">Avoids Zone 1</span>'
    : '<span class="pill neutral">Via Zone 1</span>';
  const mixBadge = `<span class="pill accent">${escapeHtml(route.modeMix)}</span>`;
  const osiBadge = route.osiInterchanges && route.osiInterchanges.length > 0
    ? '<span class="pill osi">OSI</span>'
    : '';

  const osiHtml = (route.osiInterchanges || [])
    .map((osi) => {
      const pairLabel = osi.kind === 'station-osi'
        ? `${osi.ruleNameA} <-> ${osi.ruleNameB}`
        : `${osi.fromName} <-> ${osi.toName}`;
      const limitText = `${osi.maxMins} min limit`;
      const savingText = osi.savedVsSplitGbp > 0
        ? `Charged as 1 journey instead of 2 (saves ${formatGbp(osi.savedVsSplitGbp)})`
        : 'Single through-journey across gatelines';
      const paperNote = osi.paperAllowed ? 'Paper + PAYG eligible' : osi.type;
      return `
        <div class="osi-callout" role="note">
          <strong>Out-of-Station Interchange: ${escapeHtml(pairLabel)} (${escapeHtml(limitText)})</strong>
          <span>${escapeHtml(savingText)} · ${escapeHtml(paperNote)}${osi.notes ? ` (${escapeHtml(osi.notes)})` : ''}</span>
        </div>
      `;
    })
    .join('');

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
            <li class="route-leg-item ${lineClasses(leg)}">
              <div class="route-leg-top">
                <span class="route-leg-stations">${escapeHtml(leg.fromName)} → ${escapeHtml(leg.toName)}</span>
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
        ${osiBadge}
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
    ${routeStripHtml(route)}
    ${osiHtml}
    ${pinkHtml}
    <ol class="route-legs">${legsHtml}</ol>
  `;
}

function routeSignature(route) {
  if (!route) return '';
  return (route.legs || []).map((l) => `${l.fromName}|${l.toName}|${l.mode}|${l.line}`).join('>') + `#${route.totalMins}#${route.fareGbp}`;
}

function renderCrossRoutes() {
  const tradeoffEl = byId('pathfinder-tradeoff');
  const fastestEl = byId('pathfinder-card-fastest');
  const cheapestEl = byId('pathfinder-card-cheapest');
  if (!tradeoffEl || !fastestEl || !cheapestEl) return;

  if (crossState.from === crossState.to) {
    tradeoffEl.hidden = false;
    cheapestEl.hidden = false;
    byId('pathfinder-cards-grid')?.classList.remove('is-single');
    tradeoffEl.className = 'notice-banner pathfinder-tradeoff';
    tradeoffEl.innerHTML = '<strong>Same station selected:</strong> <p>Pick two different London stations to compare fastest vs Zone 1-avoiding routes.</p>';
    fastestEl.innerHTML = emptyStateHtml('Pick a different To station.');
    cheapestEl.innerHTML = emptyStateHtml('Pick a different To station.');
    return;
  }

  const res = findCrossLondonRoutes(crossState.from, crossState.to, {
    window: crossState.window,
    railcard: crossState.railcard,
  });

  if (!res.ok) {
    tradeoffEl.hidden = false;
    tradeoffEl.className = 'notice-banner pathfinder-tradeoff';
    tradeoffEl.innerHTML = `<strong>Route unavailable:</strong> <p>${escapeHtml(res.error || 'Could not compute route.')}</p>`;
    fastestEl.innerHTML = '';
    cheapestEl.innerHTML = '';
    return;
  }

  const { fastest, cheapest, tradeoff } = res;
  const gridEl = byId('pathfinder-cards-grid');
  const sameRoute = routeSignature(fastest) === routeSignature(cheapest);
  if (gridEl) gridEl.classList.toggle('is-single', sameRoute);
  cheapestEl.hidden = sameRoute;
  fastestEl.classList.toggle('is-both', sameRoute);

  if (sameRoute) {
    // One route wins on both counts: a single card says it all, no banner needed.
    tradeoffEl.hidden = true;
    tradeoffEl.innerHTML = '';
    fastestEl.innerHTML = renderRouteCardHtml('Fastest and cheapest', 'is-positive-price', fastest);
    cheapestEl.innerHTML = '';
    return;
  }
  tradeoffEl.hidden = false;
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

function renderOsiDirectory() {
  const detailsEl = byId('osi-directory-details');
  const tbody = byId('osi-directory-tbody');
  const countEl = byId('osi-count');
  if (!tbody || (detailsEl && !detailsEl.open && tbody.childElementCount === 0)) return;

  const q = String(byId('osi-search')?.value || '').trim().toLowerCase();
  const typeFilter = byId('osi-type-filter')?.value || 'ALL';

  const rows = OSI_RULES.map(expandOsiRule).filter((r) => {
    if (typeFilter === 'Same NLC' && !r.isSameNlc) return false;
    else if (typeFilter !== 'ALL' && typeFilter !== 'Same NLC' && r.type !== typeFilter) return false;
    if (!q) return true;
    const hay = `${r.nameA} ${r.nameB} ${r.notes} ${r.nlcA} ${r.nlcB}`.toLowerCase();
    return hay.includes(q);
  });

  if (countEl) {
    countEl.textContent = `${rows.length} of ${OSI_META.count} rules`;
  }

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4">${emptyStateHtml('No interchange rules match this search.')}</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((r) => {
      const targetCell = r.isSameNlc
        ? `<strong>Same-station OSI</strong>${r.notes ? `<div class="planner-sub-cell">${escapeHtml(r.notes)}</div>` : ''}`
        : escapeHtml(r.nameB);
      const timeCell = r.minsAB === r.minsBA ? `${r.minsAB} min` : `${r.minsAB} / ${r.minsBA} min`;
      const magNote = r.magMins > 0 ? ` (Mag ${r.magMins}m)` : '';
      const pillCls = r.paperAllowed ? 'pos' : r.contactlessOnly ? 'warn' : 'neutral';
      return `
        <tr>
          <td><strong>${escapeHtml(r.nameA)}</strong> <span class="meta num">(${r.nlcA})</span></td>
          <td>${targetCell}</td>
          <td class="n num">${escapeHtml(timeCell + magNote)}</td>
          <td><span class="pill ${pillCls}">${escapeHtml(r.type)}</span></td>
        </tr>
      `;
    })
    .join('');
}

function bindCrossEvents() {
  const detailsEl = byId('osi-directory-details');
  if (detailsEl) {
    detailsEl.addEventListener('toggle', () => {
      if (detailsEl.open) renderOsiDirectory();
    });
  }
  const osiSearch = byId('osi-search');
  if (osiSearch) {
    osiSearch.addEventListener('input', () => renderOsiDirectory());
  }
  const osiType = byId('osi-type-filter');
  if (osiType) {
    osiType.addEventListener('change', () => renderOsiDirectory());
  }

  const presetsEl = byId('pathfinder-presets');
  if (presetsEl) {
    presetsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-from][data-to]');
      if (!btn) return;
      const { from, to } = btn.dataset;
      if (!LONDON_NODES[from] || !LONDON_NODES[to]) return;
      crossState.from = from;
      crossState.to = to;
      syncCrossControls();
      renderCrossRoutes();
      recordRecentSearch();
    });
  }

  const fromEl = byId('pathfinder-from');
  if (fromEl) {
    fromEl.addEventListener('change', (e) => {
      crossState.from = e.target.value;
      syncCrossControls();
      renderCrossRoutes();
      recordRecentSearch();
    });
  }

  const toEl = byId('pathfinder-to');
  if (toEl) {
    toEl.addEventListener('change', (e) => {
      crossState.to = e.target.value;
      syncCrossControls();
      renderCrossRoutes();
      recordRecentSearch();
    });
  }

  const swapEl = byId('pathfinder-swap');
  if (swapEl) {
    swapEl.addEventListener('click', () => {
      [crossState.from, crossState.to] = [crossState.to, crossState.from];
      syncCrossControls();
      renderCrossRoutes();
      recordRecentSearch();
    });
  }

  const winEl = byId('pathfinder-window');
  if (winEl) {
    winEl.addEventListener('change', (e) => {
      crossState.window = e.target.value;
      renderCrossRoutes();
    });
  }

  const rcEl = byId('pathfinder-railcard');
  if (rcEl) {
    rcEl.addEventListener('change', (e) => {
      crossState.railcard = e.target.value;
      renderCrossRoutes();
    });
  }
}

export function applyCrossLondonParams(rawParams) {
  if (!rawParams) return;
  const get = (k) => (typeof rawParams.get === 'function' ? rawParams.get(k) : rawParams[k]);
  const from = String(get('from') || '').trim().toUpperCase();
  const to = String(get('to') || '').trim().toUpperCase();
  const win = String(get('window') || get('win') || '').trim().toLowerCase();
  const rc = normalizeRailcardParam(get('rc'));

  if (LONDON_NODES[from]) crossState.from = from;
  if (LONDON_NODES[to]) crossState.to = to;
  if (win === 'peak' || win === 'offpeak') crossState.window = win;
  if (rc) crossState.railcard = rc;

  if (crossState.initialized) {
    syncCrossControls();
    renderCrossRoutes();
  }
}

export function initCrossLondonView() {
  if (crossState.initialized) return;
  const root = byId('view-cross-london');
  if (!root) return;
  populateCrossSelects();
  renderQuickPicks();
  syncCrossControls();
  bindCrossEvents();
  crossState.initialized = true;
  renderCrossRoutes();
}

export function renderCrossLondonView() {
  initCrossLondonView();
  syncCrossControls();
  renderCrossRoutes();
}
