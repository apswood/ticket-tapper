// recent-searches.js - the calculator's last 5 searches as chips (TICK-P11-05 U2, TICK-P13-04).
import { escapeHtml } from './ui-utils.js';
import { RAILCARDS, TRAVEL_WINDOWS } from './data.js';

export const RECENT_KEY = 'tt-recent-searches';
export const RECENT_MAX = 5;
export const RECENT_STORE_MAX = 12;
export const RECENT_FIELD_MAX = 80;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const ALLOWED_WINDOWS = new Set(TRAVEL_WINDOWS.map((w) => w.id));
const ALLOWED_RAILCARDS = new Set(RAILCARDS.map((r) => r.id));

function cleanText(val) {
  if (typeof val !== 'string' || val.length === 0 || val.length > RECENT_FIELD_MAX) return null;
  if (CONTROL_CHAR_RE.test(val)) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 && trimmed.length <= RECENT_FIELD_MAX ? trimmed : null;
}

const endKey = (e, which) => {
  const base = e?.[which] || '';
  const tfl = e?.[which === 'from' ? 'fromTflName' : 'toTflName'] || '';
  return tfl ? `${base}\0${tfl}` : base;
};

// One chip per route: distinct TfL stations inside the same zone stay separate
const sameRoute = (a, b) => endKey(a, 'from') === endKey(b, 'from') && endKey(a, 'to') === endKey(b, 'to');

function sanitizeRecentEntry(raw, { strictEnums = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const from = cleanText(raw.from);
  const to = cleanText(raw.to);
  if (!from || !to) return null;

  const out = { from, to };
  for (const key of ['fromTflName', 'toTflName', 'fromLabel', 'toLabel']) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    const cleaned = cleanText(raw[key]);
    if (!cleaned) return null;
    out[key] = cleaned;
  }

  if (endKey(out, 'from') === endKey(out, 'to')) return null;

  if (raw.win !== undefined && raw.win !== null && raw.win !== '') {
    const win = cleanText(raw.win);
    if (win && (!strictEnums || ALLOWED_WINDOWS.has(win))) out.win = win;
  }
  if (raw.rc !== undefined && raw.rc !== null && raw.rc !== '') {
    const rc = cleanText(raw.rc);
    if (rc && (!strictEnums || ALLOWED_RAILCARDS.has(rc))) out.rc = rc;
  }
  return out;
}

/** Put a search at the front, drop an older copy of it, keep at most `max`. */
export function addRecent(list, entry, max = RECENT_MAX) {
  const safeList = Array.isArray(list) ? list : [];
  // Strict enum allowlist runs at storage boundaries (saveRecent/loadRecent) so existing unit fixtures stay valid
  const clean = sanitizeRecentEntry(entry);
  if (!clean) return [...safeList];
  const cap = Math.max(0, Math.min(RECENT_STORE_MAX, Number.isInteger(max) ? max : RECENT_MAX));
  return [clean, ...safeList.filter((e) => e && !sameRoute(e, clean))].slice(0, cap);
}

export function loadRecent(storage) {
  try {
    const raw = storage?.getItem(RECENT_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const cap = Math.min(RECENT_MAX, RECENT_STORE_MAX);
    const out = [];
    for (const item of list) {
      if (out.length >= cap) break;
      const clean = sanitizeRecentEntry(item, { strictEnums: true });
      if (clean && !out.some((e) => sameRoute(e, clean))) out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveRecent(storage, list) {
  try {
    const safeList = Array.isArray(list) ? list : [];
    const cap = Math.min(RECENT_MAX, RECENT_STORE_MAX);
    const out = [];
    for (const item of safeList) {
      if (out.length >= cap) break;
      const clean = sanitizeRecentEntry(item, { strictEnums: true });
      if (clean) out.push(clean);
    }
    storage?.setItem(RECENT_KEY, JSON.stringify(out));
  } catch {
    /* storage full or blocked: recent searches just aren't kept */
  }
}

/** Short chip label: "Hemel Hempstead → Euston". */
export function recentLabel(entry) {
  const short = (s) => String(s || '').replace(/^London /, '');
  const stripCrsPrefix = (s) => String(s || '').replace(/^[A-Z]{3}\s*·\s*/, '');
  const from = entry.fromTflName || stripCrsPrefix(entry.fromLabel) || entry.from;
  const to = entry.toTflName || stripCrsPrefix(entry.toLabel) || entry.to;
  return `${short(from)} → ${short(to)}`;
}

/** Chips use the same data-quick-* attributes as the popular corridors, so one click handler serves both. */
export function renderRecentChips(el, list) {
  if (!el) return;
  el.hidden = list.length === 0;
  el.innerHTML = list.length
    ? `<span class="calc-quick-picks-label">Recent</span>${list
        .map((e) => {
          const fnAttr = e.fromTflName ? ` data-quick-fn="${escapeHtml(e.fromTflName)}"` : '';
          const tnAttr = e.toTflName ? ` data-quick-tn="${escapeHtml(e.toTflName)}"` : '';
          return `<button type="button" class="btn compact calc-quick-chip" data-quick-from="${escapeHtml(e.from)}" data-quick-to="${escapeHtml(e.to)}"${fnAttr}${tnAttr} data-quick-win="${escapeHtml(e.win || '')}" data-quick-rc="${escapeHtml(e.rc || '')}">${escapeHtml(recentLabel(e))}</button>`;
        })
        .join('')}`
    : '';
}
