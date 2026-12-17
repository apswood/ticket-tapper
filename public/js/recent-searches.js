// recent-searches.js - the calculator's last 5 searches as chips (TICK-P11-05 U2).
import { escapeHtml } from './ui-utils.js';

export const RECENT_KEY = 'tt-recent-searches';
export const RECENT_MAX = 5;

// One chip per route: a new ticket type or railcard on the same route replaces the older chip
const sameRoute = (a, b) => a.from === b.from && a.to === b.to;

/** Put a search at the front, drop an older copy of it, keep at most `max`. */
export function addRecent(list, entry, max = RECENT_MAX) {
  if (!entry?.from || !entry?.to || entry.from === entry.to) return [...(list || [])];
  return [entry, ...(list || []).filter((e) => e && !sameRoute(e, entry))].slice(0, max);
}

export function loadRecent(storage) {
  try {
    const list = JSON.parse(storage?.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((e) => e && e.from && e.to).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function saveRecent(storage, list) {
  try {
    storage?.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
  } catch {
    /* storage full or blocked: recent searches just aren't kept */
  }
}

/** Short chip label: "Hemel Hempstead → Euston". */
export function recentLabel(entry) {
  const short = (s) => String(s || '').replace(/^London /, '');
  return `${short(entry.fromLabel || entry.from)} → ${short(entry.toLabel || entry.to)}`;
}

/** Chips use the same data-quick-* attributes as the popular corridors, so one click handler serves both. */
export function renderRecentChips(el, list) {
  if (!el) return;
  el.hidden = list.length === 0;
  el.innerHTML = list.length
    ? `<span class="calc-quick-picks-label">Recent</span>${list
        .map(
          (e) =>
            `<button type="button" class="btn compact calc-quick-chip" data-quick-from="${escapeHtml(e.from)}" data-quick-to="${escapeHtml(e.to)}" data-quick-win="${escapeHtml(e.win || '')}" data-quick-rc="${escapeHtml(e.rc || '')}">${escapeHtml(recentLabel(e))}</button>`
        )
        .join('')}`
    : '';
}
