/**
 * Dedicated Cross-London Dijkstra Pathfinder UI Controller (#cross-london).
 *
 * Compares Shortest Time vs Cheapest Zone 1-avoiding Overground orbital routes
 * using public/js/pathfinder.js and March 2026 TfL PAYG fares.
 * Zero external dependencies, native browser ESM, strict CSP-compliant.
 */
import { findCrossLondonRoutes } from './pathfinder.js';
import { LONDON_NODES } from './london-graph.js';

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

function renderRouteCardHtml(title, badgeCls, route) {
  if (!route) {
    return '<div class="empty-state">No route available.</div>';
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

function renderCrossRoutes() {
  const tradeoffEl = byId('pathfinder-tradeoff');
  const fastestEl = byId('pathfinder-card-fastest');
  const cheapestEl = byId('pathfinder-card-cheapest');
  if (!tradeoffEl || !fastestEl || !cheapestEl) return;

  if (crossState.from === crossState.to) {
    tradeoffEl.className = 'notice-banner pathfinder-tradeoff';
    tradeoffEl.innerHTML = '<strong>Same station selected:</strong> <p>Pick two different London stations to compare fastest vs Zone 1-avoiding routes.</p>';
    fastestEl.innerHTML = '<div class="empty-state">Select a different destination station.</div>';
    cheapestEl.innerHTML = '<div class="empty-state">Select a different destination station.</div>';
    return;
  }

  const res = findCrossLondonRoutes(crossState.from, crossState.to, {
    window: crossState.window,
    railcard: crossState.railcard,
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

function bindCrossEvents() {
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
    });
  }

  const fromEl = byId('pathfinder-from');
  if (fromEl) {
    fromEl.addEventListener('change', (e) => {
      crossState.from = e.target.value;
      syncCrossControls();
      renderCrossRoutes();
    });
  }

  const toEl = byId('pathfinder-to');
  if (toEl) {
    toEl.addEventListener('change', (e) => {
      crossState.to = e.target.value;
      syncCrossControls();
      renderCrossRoutes();
    });
  }

  const swapEl = byId('pathfinder-swap');
  if (swapEl) {
    swapEl.addEventListener('click', () => {
      [crossState.from, crossState.to] = [crossState.to, crossState.from];
      syncCrossControls();
      renderCrossRoutes();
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
