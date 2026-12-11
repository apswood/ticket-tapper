/**
 * "Next fastest" expanded view and full-screen live departures dashboard (TICK-P08-01).
 *
 * The pure helpers at the top are unit tested (tests/nf-dashboard.test.mjs). The controller
 * below them owns the overlay: a live London-time clock, per-second countdowns, departed rows
 * fading out, paging, the "Calling at" ticker, the freshness light, Fullscreen and Wake Lock.
 * It never fetches: view-planner.js owns the data and calls update().
 */
import { escapeHtml } from './ui-utils.js';
import { createBoardSound } from './nf-sound.js';

export const PAGE_SECONDS = 12;
export const STALE_AFTER_MS = 3 * 60 * 1000;
export const BOARD_THEME_KEY = 'nfd-board-theme';
export const BOARD_FX_KEY = 'nfd-board-fx';
export const FLAP_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/:&-. ';
const DEPARTED_FADE_SEC = 60; // row fades one minute after its departure time
const DEPARTED_GONE_SEC = 120; // and leaves the board a minute later

/**
 * All six historical UK railway departure board eras, oldest first.
 */
export const BOARD_ERAS = Object.freeze([
  { id: 'slats', label: 'Slats', years: '1830s–1950s', tech: 'Wooden slats & chalkboard' },
  { id: 'lightboxes', label: 'Lightboxes', years: '1920s–1970s', tech: 'Backlit frosted glass panels' },
  { id: 'solari', label: 'Solari', years: '1962–1990s', tech: 'Split-flap' },
  { id: 'crt', label: 'CRT', years: '1980s–2000s', tech: 'NSE CRT & flip-dot clock' },
  { id: 'dotmatrix', label: 'Dot-Matrix', years: '1990s–2010s', tech: 'Amber LED dot-matrix' },
  { id: 'modern', label: 'Modern', years: 'Present', tech: 'Full-colour LCD' },
]);

/** 7-segment bitmasks [a, b, c, d, e, f, g] for digits 0-9 (NSE CRT platform clock). */
const SEG_BITS = [
  [1, 1, 1, 1, 1, 1, 0], // 0
  [0, 1, 1, 0, 0, 0, 0], // 1
  [1, 1, 0, 1, 1, 0, 1], // 2
  [1, 1, 1, 1, 0, 0, 1], // 3
  [0, 1, 1, 0, 0, 1, 1], // 4
  [1, 0, 1, 1, 0, 1, 1], // 5
  [1, 0, 1, 1, 1, 1, 1], // 6
  [1, 1, 1, 0, 0, 0, 0], // 7
  [1, 1, 1, 1, 1, 1, 1], // 8
  [1, 1, 1, 1, 0, 1, 1], // 9
];

const SEG_POLYS = [
  '6,2 24,2 21,6 9,6',       // a (top)
  '25,3 28,6 26,24 23,26 21,23 23,7',  // b (top-right)
  '23,28 26,30 24,48 21,51 19,47 21,31', // c (bottom-right)
  '7,48 19,48 22,52 4,52',   // d (bottom)
  '5,28 7,31 5,47 2,51 0,48 2,30', // e (bottom-left)
  '7,3 9,7 7,23 4,26 1,24 3,6', // f (top-left)
  '6,25 22,25 24,27 21,29 5,29 3,27', // g (middle)
];

function sevenSegDigitSvg(ch, x, y, scale, cls) {
  const n = Number(ch);
  const bits = Number.isInteger(n) && n >= 0 && n <= 9 ? SEG_BITS[n] : [0, 0, 0, 0, 0, 0, 0];
  const polys = SEG_POLYS.map(
    (pts, i) => `<polygon class="nfd-seg${bits[i] ? ' is-on' : ''}" points="${pts}"/>`
  ).join('');
  return `<g class="${cls}" transform="translate(${x} ${y}) scale(${scale}) skewX(-5)">${polys}</g>`;
}

/** Render an 8-position NSE 7-segment LCD/vane clock SVG: yellow HH:MM, dot, red-orange SS. */
export function renderSevenSegClock(hh, mm, ss, colonDim = false) {
  const h = String(hh || '--').padStart(2, '0');
  const m = String(mm || '--').padStart(2, '0');
  const s = String(ss || '--').padStart(2, '0');
  const colonCls = `nfd-seg-dot${colonDim ? ' is-dim' : ''}`;
  return `<svg class="nfd-seg-svg" viewBox="0 0 248 60" role="img" aria-hidden="true">`
    + sevenSegDigitSvg(h[0], 10, 3, 1, 'is-hm')
    + sevenSegDigitSvg(h[1], 46, 3, 1, 'is-hm')
    + `<circle class="${colonCls}" cx="85" cy="19" r="3.4"/><circle class="${colonCls}" cx="83.5" cy="39" r="3.4"/>`
    + sevenSegDigitSvg(m[0], 98, 3, 1, 'is-hm')
    + sevenSegDigitSvg(m[1], 134, 3, 1, 'is-hm')
    + `<circle class="nfd-seg-dot" cx="172" cy="36" r="3.2"/>`
    + sevenSegDigitSvg(s[0], 183, 17, 0.72, 'is-sec')
    + sevenSegDigitSvg(s[1], 210, 17, 0.72, 'is-sec')
    + `</svg>`;
}

const ROMAN_NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

/**
 * Render an inline SVG analogue station dial clock.
 * - 'modernist' (Lightboxes): silver rim, clean baton hour/minute ticks, black bar hands, red second hand.
 * - 'roman' (Slats): mahogany/brass frame, railway minute track, Roman numerals (with IIII), ornate spade hands.
 */
export function renderDialClock(hh, mm, ss, variant = 'modernist') {
  const h = Number(hh) || 0;
  const m = Number(mm) || 0;
  const s = Number(ss) || 0;
  const secDeg = s * 6;
  const minDeg = m * 6 + s * 0.1;
  const hourDeg = (h % 12) * 30 + m * 0.5;

  if (variant === 'roman') {
    const ticks = [];
    for (let i = 0; i < 60; i++) {
      const deg = i * 6;
      const major = i % 5 === 0;
      ticks.push(
        major
          ? `<polygon points="60,11 58.6,15 61.4,15" fill="#1c1917" transform="rotate(${deg} 60 60)"/>`
          : `<line x1="60" y1="11.5" x2="60" y2="14.5" stroke="#1c1917" stroke-width="0.9" transform="rotate(${deg} 60 60)"/>`
      );
    }
    const numerals = ROMAN_NUMERALS.map((txt, idx) => {
      const rad = ((idx * 30 - 90) * Math.PI) / 180;
      const x = (60 + Math.cos(rad) * 36.5).toFixed(1);
      const y = (60 + Math.sin(rad) * 36.5 + 3.2).toFixed(1);
      return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="9.5" font-weight="700" fill="#181512">${txt}</text>`;
    }).join('');

    return `<svg class="nfd-dial-svg is-roman" viewBox="0 0 120 120" role="img" aria-hidden="true">`
      + `<circle cx="60" cy="60" r="58" fill="#3b2013" stroke="#24120a" stroke-width="2"/>`
      + `<circle cx="60" cy="60" r="51.5" fill="#f4efe2" stroke="#a6894b" stroke-width="2.4"/>`
      + `<circle cx="60" cy="60" r="49" fill="none" stroke="#1c1917" stroke-width="0.7"/>`
      + `<circle cx="60" cy="60" r="45.2" fill="none" stroke="#1c1917" stroke-width="0.6"/>`
      + ticks.join('')
      + numerals
      + `<text x="60" y="47" text-anchor="middle" font-family="'Schibsted Grotesk',sans-serif" font-size="5.5" font-weight="700" letter-spacing="0.8" fill="#292524">LONDON</text>`
      + `<circle cx="60" cy="73" r="1.8" fill="#292524"/>`
      // Ornate spade hour hand
      + `<path d="M58.8 66 L59.2 42 C56 39.5 56 34.5 60 30 C64 34.5 64 39.5 60.8 42 L61.2 66 Z" fill="#141210" transform="rotate(${hourDeg.toFixed(1)} 60 60)"/>`
      // Tapered minute hand
      + `<path d="M58.9 68 L59.4 20 L60 15.5 L60.6 20 L61.1 68 Z" fill="#141210" transform="rotate(${minDeg.toFixed(1)} 60 60)"/>`
      + `<circle cx="60" cy="60" r="3.4" fill="#141210"/>`
      + `<circle cx="60" cy="60" r="1.4" fill="#a6894b"/>`
      + `</svg>`;
  }

  // Modernist British Rail / Gents dial clock (Lightboxes)
  const ticks = [];
  for (let i = 0; i < 60; i++) {
    const deg = i * 6;
    const major = i % 5 === 0;
    ticks.push(
      `<line x1="60" y1="${major ? 8 : 8.5}" x2="60" y2="${major ? 22 : 14}" stroke="#1c1e21" stroke-width="${major ? 2.6 : 0.9}" transform="rotate(${deg} 60 60)"/>`
    );
  }
  return `<svg class="nfd-dial-svg is-modernist" viewBox="0 0 120 120" role="img" aria-hidden="true">`
    + `<circle cx="60" cy="60" r="57" fill="#f7f4ec" stroke="#8c8982" stroke-width="4"/>`
    + `<circle cx="60" cy="60" r="54.5" fill="none" stroke="#c8c4bc" stroke-width="1"/>`
    + ticks.join('')
    // Hour hand (straight baton)
    + `<rect x="57.6" y="29" width="4.8" height="39" rx="0.8" fill="#1f2124" transform="rotate(${hourDeg.toFixed(1)} 60 60)"/>`
    // Minute hand (longer slender baton)
    + `<rect x="58.2" y="15" width="3.6" height="54" rx="0.6" fill="#1f2124" transform="rotate(${minDeg.toFixed(1)} 60 60)"/>`
    // Red second hand with counterweight
    + `<g transform="rotate(${secDeg.toFixed(1)} 60 60)">`
    + `<line x1="60" y1="74" x2="60" y2="15" stroke="#d62828" stroke-width="1.3"/>`
    + `<rect x="58.7" y="61" width="2.6" height="15" rx="0.5" fill="#d62828"/>`
    + `</g>`
    + `<circle cx="60" cy="60" r="2.8" fill="#525252"/>`
    + `</svg>`;
}

/**
 * Render a Solari-style mechanical flip clock (`HH : MM  SS`).
 * Cards whose digit changed from `prev` get `.is-flipping` so only changing digits animate.
 */
export function renderFlipClock(hh, mm, ss, prev = null) {
  const h = String(hh || '--').padStart(2, '0');
  const m = String(mm || '--').padStart(2, '0');
  const s = String(ss || '--').padStart(2, '0');
  const ph = prev ? String(prev.hh || '').padStart(2, '0') : '';
  const pm = prev ? String(prev.mm || '').padStart(2, '0') : '';
  const ps = prev ? String(prev.ss || '').padStart(2, '0') : '';

  const card = (ch, oldCh, cls = '') => {
    const flip = prev && oldCh && oldCh !== ch ? ' is-flipping' : '';
    return `<span class="nfd-flip-card${cls}${flip}"><span class="nfd-flip-val">${escapeHtml(ch)}</span></span>`;
  };

  return `<span class="nfd-flip-clock" aria-hidden="true">`
    + `<span class="nfd-flip-group">${card(h[0], ph[0])}${card(h[1], ph[1])}</span>`
    + `<span class="nfd-flip-sep">:</span>`
    + `<span class="nfd-flip-group">${card(m[0], pm[0])}${card(m[1], pm[1])}</span>`
    + `<span class="nfd-flip-group is-sec">${card(s[0], ps[0], ' is-sec')}${card(s[1], ps[1], ' is-sec')}</span>`
    + `</span>`;
}

/** Normalize an era id to one of BOARD_ERAS (default 'modern'). Legacy 'classic' maps to 'solari'. */
export function normalizeBoardTheme(value) {
  if (value === 'classic') return 'solari';
  return BOARD_ERAS.some((e) => e.id === value) ? value : 'modern';
}

/**
 * Render `target` into `el` as Solari split-flap character tiles, or static text when
 * `reducedMotion` is true. Skips work if `el` already displays `target` (cell diffing).
 * Returns true if a flap animation was started.
 */
export function flapCell(el, target, { reducedMotion = false, timers = [], prevText, schedule = null } = {}) {
  if (!el) return false;
  const next = String(target ?? '');
  const prev = prevText !== undefined
    ? String(prevText ?? '')
    : (el.dataset?.flapText ?? el.getAttribute?.('aria-label') ?? el.textContent ?? '');

  if (el.dataset?.flapRendered === '1' && prev === next) return false;

  const isReduced = Boolean(
    reducedMotion ||
    (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );

  if (isReduced || !next.trim()) {
    el.removeAttribute?.('aria-label');
    el.textContent = next;
    if (el.dataset) {
      el.dataset.flapText = next;
      el.dataset.flapRendered = '1';
    }
    return false;
  }

  const upper = next.toUpperCase();
  const prevUpper = prev.toUpperCase();
  el.setAttribute('aria-label', next);
  el.textContent = '';
  if (el.dataset) {
    el.dataset.flapText = next;
    el.dataset.flapRendered = '1';
  }

  const doc = el.ownerDocument || document;
  const wrap = doc.createElement('span');
  wrap.className = 'sf-wrap';
  wrap.setAttribute('aria-hidden', 'true');

  const spans = [];
  for (let i = 0; i < upper.length; i++) {
    const ch = doc.createElement('span');
    ch.className = 'sf-ch' + (upper[i] === ' ' ? ' sf-sp' : '');
    ch.textContent = prevUpper[i] && prevUpper[i] !== ' '
      ? prevUpper[i]
      : (upper[i] === ' ' ? '\u00a0' : FLAP_ALPHABET[(i * 7) % 26]);
    wrap.appendChild(ch);
    spans.push(ch);
  }
  el.appendChild(wrap);

  spans.forEach((sp, idx) => {
    const goal = upper[idx];
    if (goal === ' ') {
      sp.textContent = '\u00a0';
      return;
    }
    if (prevUpper[idx] === goal && prevText !== undefined) {
      sp.textContent = goal;
      return;
    }
    const steps = 3 + (idx % 4);
    const baseDelay = idx * 30;
    for (let k = 1; k <= steps; k++) {
      const isLast = k === steps;
      // TICK-P11-03 (S1): report each flip so the sound can follow the animation
      if (schedule) schedule.push({ at: baseDelay + k * 60, settle: isLast });
      const id = setTimeout(() => {
        // TICK-P11-04 (U5): the old letter's top half folds down over the new one
        if (sp.dataset) sp.dataset.from = sp.textContent;
        sp.textContent = isLast
          ? goal
          : FLAP_ALPHABET[Math.floor(Math.random() * (FLAP_ALPHABET.length - 1))];
        sp.classList.remove('sf-flip');
        void sp.offsetWidth;
        sp.classList.add('sf-flip');
      }, baseDelay + k * 60);
      timers.push(id);
    }
  });
  return true;
}

/** Word-module drums: the words printed on one wide flap unit, in drum order. */
export const WORD_DRUMS = {
  status: ['On time', 'Delayed', 'Cancelled', 'Late', 'Starts here'],
  mins: ['15 min', '30 min', '45 min', '1h 00', '1h 30'],
};

/**
 * The faces a word or number module shows on its way from `prev` to `next`, ending on `next`.
 * Number modules (`size` set, e.g. 24 hours or 60 minutes) step forward round their drum and
 * show at most the last three faces. Word modules show up to two other words from the drum.
 */
export function wordFlapSequence(prev, next, { drum = [], size = 0 } = {}) {
  const to = String(next ?? '');
  const from = String(prev ?? '');
  if (from === to) return [to];
  if (size > 0 && /^\d+$/.test(to)) {
    const target = Number(to);
    const start = /^\d+$/.test(from) ? Number(from) : (target - 3 + size) % size;
    const dist = (target - start + size) % size;
    const faces = [];
    for (let k = Math.max(1, dist - 2); k <= dist; k++) faces.push(String((start + k) % size).padStart(to.length, '0'));
    return faces.length ? faces : [to];
  }
  const pool = drum.filter((w) => w.toUpperCase() !== to.toUpperCase() && w.toUpperCase() !== from.toUpperCase());
  let h = 0;
  for (const c of to) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const mids = [];
  for (let i = 0; i < Math.min(2, pool.length); i++) mids.push(pool[(h + i) % pool.length]);
  return [...mids, to];
}

/**
 * Render `target` into `el` as one wide Solari word or number module (a single flap, like the
 * AM/PM or ON TIME units on real boards), instead of one tile per letter. The whole unit flips
 * in one go, so there are a few DOM writes per cell rather than one per letter.
 * Returns true if a flap animation was started.
 */
export function wordFlapCell(el, target, { reducedMotion = false, timers = [], prevText, schedule = null, kind = 'word', drum = [], size = 0, delay = 0 } = {}) {
  if (!el) return false;
  const next = String(target ?? '');
  const prev = prevText !== undefined ? String(prevText ?? '') : (el.dataset?.flapText ?? '');
  if (el.dataset?.flapRendered === '1' && prev === next && el.querySelector?.('.sf-word')) return false;

  const isReduced = Boolean(
    reducedMotion ||
    (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
  if (el.dataset) {
    el.dataset.flapText = next;
    el.dataset.flapRendered = '1';
  }
  if (!next.trim()) {
    el.removeAttribute?.('aria-label');
    el.textContent = next;
    return false;
  }

  const doc = el.ownerDocument || document;
  el.setAttribute('aria-label', next);
  el.textContent = '';
  const w = doc.createElement('span');
  w.className = `sf-word sf-word-${kind}`;
  w.setAttribute('aria-hidden', 'true');
  el.appendChild(w);

  if (isReduced || prev === next) {
    w.textContent = next;
    return false;
  }
  const faces = wordFlapSequence(prev, next, { drum, size });
  w.textContent = prev.trim() ? prev : '\u00a0';
  faces.forEach((face, k) => {
    const at = delay + (k + 1) * 80;
    const isLast = k === faces.length - 1;
    if (schedule) schedule.push({ at, settle: isLast, word: true });
    timers.push(setTimeout(() => {
      if (w.dataset) w.dataset.from = w.textContent;
      w.textContent = face;
      w.classList.remove('sf-flip');
      void w.offsetWidth;
      w.classList.add('sf-flip');
    }, at));
  });
  return true;
}

/** Arrival time as hour and minute number modules ("19" and "33"), so Solari can flip each as a unit. */
export function arrivalHtml(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return `<span class="nfd-arr-time">${escapeHtml(String(hhmm || ''))}</span>`;
  return `<span class="nfd-arr-time"><span class="nfd-arr-hh">${m[1]}</span>:<span class="nfd-arr-mm">${m[2]}</span></span>`;
}

/** Journey length for the Arrives cell: "48 min", or "2h 33" once it passes an hour. */
export function journeyLabel(minutes) {
  const m = Math.round(Number(minutes));
  if (!Number.isFinite(m) || m < 0) return '';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}`;
}

/** Restore a split-flap cell back to plain static text (for Modern theme). */
export function restoreStaticCell(el) {
  if (!el || el.dataset?.flapRendered !== '1') return;
  const text = el.dataset.flapText ?? el.getAttribute?.('aria-label') ?? el.textContent ?? '';
  el.removeAttribute?.('aria-label');
  el.textContent = text;
  delete el.dataset.flapRendered;
}

// ==================== Pure helpers ====================

const pad2 = (n) => String(n).padStart(2, '0');

/** London wall-clock parts for a Date (the board always shows UK time). */
export function londonClockParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const get = (type) => fmt.formatToParts(date).find((p) => p.type === type)?.value || '';
  const hh = Number(get('hour')) % 24;
  const mm = Number(get('minute'));
  const ss = Number(get('second'));
  return { hh, mm, ss, secOfDay: hh * 3600 + mm * 60 + ss, dateLabel: `${get('weekday')} ${get('day')} ${get('month')}` };
}

/** Clock strings: { hh:'09', mm:'05', ss:'07', dateLabel:'Tue 8 Dec' }. */
export function formatClock(date = new Date()) {
  const p = londonClockParts(date);
  return { hh: pad2(p.hh), mm: pad2(p.mm), ss: pad2(p.ss), dateLabel: p.dateLabel };
}

/**
 * Seconds from "now" until a departure at depMin (minutes since midnight, possibly past
 * 1440 after midnight rollover). Wrapped to +/-12 hours so late-evening boards behave.
 */
export function secondsUntil(depMin, nowSec) {
  let diff = depMin * 60 - nowSec;
  while (diff < -43200) diff += 86400;
  while (diff > 43200) diff -= 86400;
  return diff;
}

/** Board-style countdown: "Due", "6 min", "1h 05". Empty string once the train has gone. */
export function countdownLabel(diffSec) {
  if (!Number.isFinite(diffSec)) return '';
  if (diffSec < -DEPARTED_FADE_SEC) return '';
  if (diffSec < 60) return 'Due';
  const mins = Math.ceil(diffSec / 60);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${pad2(mins % 60)}`;
}

/** "On time", "Exp 18:24" or Darwin's own word ("Delayed"). */
export function statusLabel(row) {
  const etd = String(row?.etd || 'On time').trim();
  if (/^on time$/i.test(etd)) return 'On time';
  if (/^\d{2}:\d{2}$/.test(etd)) return `Exp ${etd}`;
  return etd;
}

/** 'on-time' | 'late' | 'cancelled' for styling the status cell. */
export function statusTone(row) {
  const etd = String(row?.etd || 'On time').trim();
  if (/^cancel/i.test(etd)) return 'cancelled';
  return /^on time$/i.test(etd) ? 'on-time' : 'late';
}

/** Destination filter shared with the Next fastest tab: name contains the query, or the CRS matches. */
export function filterRows(rows, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return rows || [];
  return (rows || []).filter((r) => String(r.destName || '').toLowerCase().includes(q) || String(r.destCrs || '').toLowerCase() === q);
}

/** The soonest departure still to go (including one in its departure minute). */
export function nextToGo(rows, refSec) {
  let best = null;
  let bestDiff = Infinity;
  for (const r of rows || []) {
    const diff = secondsUntil(r.depMin, refSec);
    if (diff < -DEPARTED_FADE_SEC) continue;
    if (diff < bestDiff) {
      best = r;
      bestDiff = diff;
    }
  }
  return best;
}

/** Split rows into pages of perPage (at least 1). */
export function pageRows(rows, perPage) {
  const n = Math.max(1, Math.floor(perPage) || 1);
  const pages = [];
  for (let i = 0; i < rows.length; i += n) pages.push(rows.slice(i, i + n));
  return pages.length ? pages : [[]];
}

/** Freshness light: 'live' | 'stale' | 'offline' | 'timetable'. */
export function freshnessState({ mode, isLive, lastOkMs, nowMs }) {
  if (mode === 'scheduled') return 'timetable';
  if (!isLive) return 'offline';
  if (!lastOkMs || nowMs - lastOkMs > STALE_AFTER_MS) return 'stale';
  return 'live';
}

/** Stops the ticker scrolls: calling points up to the row's arrival stop, or all the way to the train's final stop with toFinal. */
export function callingAtText(row, { toFinal = false } = {}) {
  const pts = Array.isArray(row?.service?.callingPoints) ? row.service.callingPoints : [];
  const names = [];
  for (const p of pts) {
    if (p?.isCancelled) continue;
    names.push(p.name || p.crs);
    if (!toFinal && String(p.crs || '').toUpperCase() === String(row.destCrs || '').toUpperCase()) break;
  }
  return names.length ? names.join(' · ') : row?.destName || '';
}

/**
 * Split a "Calling at: ..." string into compact 2-3 line chunks on station boundaries
 * so Slats (chalkboard) can rub out & rewrite, and Lightboxes (roller blind) can roll
 * to the next set of stops without cutting anything off.
 */
export function paginateCallingAt(text, maxChars = 115) {
  const s = String(text || '').trim();
  if (!s || s.length <= maxChars) return [s];
  const prefixMatch = /^(Calling at:\s*)/i.exec(s);
  const prefix = prefixMatch ? prefixMatch[1] : '';
  const body = prefix ? s.slice(prefix.length) : s;
  const stops = body.split(' · ').filter(Boolean);
  if (stops.length <= 1) return [s];

  const pages = [];
  let current = prefix;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    const sep = current === prefix || current === '(cont.) ' ? '' : ' · ';
    const cand = `${current}${sep}${stop}`;
    if (cand.length > maxChars - 2 && current !== prefix && current !== '(cont.) ') {
      pages.push(`${current} …`);
      current = `(cont.) ${stop}`;
    } else {
      current = cand;
    }
  }
  if (current) pages.push(current);
  return pages;
}

/**
 * Cap a long "Calling at: ..." list for the static 2-3 line chalkboard in Slats mode,
 * breaking cleanly on a station boundary and appending "... (cont.)".
 */
export function formatChalkCallingAt(text, maxChars = 165) {
  const s = String(text || '').trim();
  if (s.length <= maxChars) return s;
  const suffix = '… (cont.)';
  const budget = Math.max(24, maxChars - suffix.length);
  const parts = s.split(' · ');
  if (parts.length > 1) {
    let out = parts[0];
    for (let i = 1; i < parts.length; i++) {
      const cand = `${out} · ${parts[i]}`;
      if (cand.length > budget) break;
      out = cand;
    }
    if (out.length <= budget) return `${out} ${suffix}`;
  }
  return `${s.slice(0, budget).replace(/\s+\S*$/, '').trim()} ${suffix}`;
}

/**
 * The train's final destination. A row's own destName is just the stop it was picked for (the
 * Next fastest board lists every stop A-Z), so for "Next to go" use the end of the route instead.
 */
export function finalDestinationOf(row) {
  const svc = row?.service || {};
  if (svc.finalDestinationName) return svc.finalDestinationName;
  const pts = Array.isArray(svc.callingPoints) ? svc.callingPoints : [];
  for (let i = pts.length - 1; i >= 0; i--) {
    if (!pts[i]?.isCancelled && (pts[i].name || pts[i].crs)) return pts[i].name || pts[i].crs;
  }
  return svc.destinationName || row?.destName || '';
}

// ==================== Controller ====================

/**
 * @param {object} opts
 * @param {HTMLElement} opts.root  the #nf-dashboard overlay
 * @param {() => object} opts.getState  { rows, origins:[name], mode, departTime, isLive, lastOkMs }
 * The dashboard has no source/time controls of its own: it follows the main page's selection via getState().
 * @param {() => void} [opts.onClose]
 */
export function createNfDashboard({ root, getState, onClose }) {
  const $q = (sel) => root.querySelector(sel);
  const el = {
    board: $q('#nfd-board'),
    next: $q('#nfd-next'),
    origins: $q('#nfd-origins'),
    hh: $q('#nfd-hh'),
    mm: $q('#nfd-mm'),
    ss: $q('#nfd-ss'),
    segClock: $q('#nfd-seg-clock'),
    date: $q('#nfd-date'),
    light: $q('#nfd-light'),
    lightText: $q('#nfd-light-text'),
    dots: $q('#nfd-dots'),
    live: $q('#nfd-announce'),
    fx: $q('#nfd-fx'),
    sound: $q('#nfd-sound'),
    fs: $q('#nfd-fullscreen'),
  };

  let open = false;
  let rows = [];
  let multi = false;
  let page = 0;
  let paused = false;
  let manualPause = false;
  let crtSignLit = true;
  const sound = createBoardSound();
  let lastNextKey = '';
  let lastNextDue = '';
  let tickTimer = null;
  let pageTimer = null;
  let hideTimer = null;
  let nextCycleTimer = null;
  let chalkTypeTimer = null;
  let wakeLock = null;
  let lastFocus = null;
  let nextKey = '';
  let lastUpdateStamp = '';
  let lastFlipClock = null;
  let theme = readSavedTheme();
  let fxOn = readSavedFx();
  const flapTimers = [];
  const prevCells = new Map();

  function readSavedTheme() {
    try {
      return normalizeBoardTheme(localStorage.getItem(BOARD_THEME_KEY));
    } catch {
      return 'modern';
    }
  }

  function readSavedFx() {
    try {
      return localStorage.getItem(BOARD_FX_KEY) !== '0';
    } catch {
      return true;
    }
  }

  function toggleFx() {
    fxOn = !fxOn;
    try { localStorage.setItem(BOARD_FX_KEY, fxOn ? '1' : '0'); } catch { /* ignore */ }
    root.classList.toggle('is-fx', fxOn);
    syncToolbar(getState());
  }

  function clearFlapTimers() {
    while (flapTimers.length) clearTimeout(flapTimers.pop());
  }

  function clearNextTimers() {
    clearTimeout(nextCycleTimer);
    clearTimeout(chalkTypeTimer);
    nextCycleTimer = null;
    chalkTypeTimer = null;
  }

  function startCallingAtCycle(fullText) {
    clearNextTimers();
    const span = el.next.querySelector('.nfd-ticker-text');
    if (!span) return;
    const pages = paginateCallingAt(fullText, 115);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let idx = 0;

    if (theme === 'slats') {
      const writePage = () => {
        if (!open || theme !== 'slats') return;
        const text = pages[idx] || '';
        el.next.classList.remove('is-chalk-erase');
        if (reduced) {
          span.textContent = text;
          if (pages.length > 1) {
            nextCycleTimer = setTimeout(() => {
              idx = (idx + 1) % pages.length;
              writePage();
            }, 5000);
          }
          return;
        }
        span.textContent = '';
        let pos = 0;
        const stepChar = () => {
          if (!open || theme !== 'slats') return;
          pos = Math.min(text.length, pos + 2);
          span.textContent = text.slice(0, pos);
          if (pos < text.length) {
            chalkTypeTimer = setTimeout(stepChar, 32);
          } else if (pages.length > 1) {
            nextCycleTimer = setTimeout(() => {
              if (!open || theme !== 'slats') return;
              el.next.classList.add('is-chalk-erase');
              nextCycleTimer = setTimeout(() => {
                idx = (idx + 1) % pages.length;
                writePage();
              }, 550);
            }, 4200);
          }
        };
        stepChar();
      };
      writePage();
      return;
    }

    if (theme === 'lightboxes') {
      const rollPage = () => {
        if (!open || theme !== 'lightboxes') return;
        span.textContent = pages[idx] || '';
        el.next.classList.remove('is-blind-roll');
        void el.next.offsetWidth;
        el.next.classList.add('is-blind-roll');
        if (pages.length > 1) {
          nextCycleTimer = setTimeout(() => {
            idx = (idx + 1) % pages.length;
            rollPage();
          }, 5200);
        }
      };
      rollPage();
    }
  }

  function toggleSound() {
    sound.setOn(!sound.isOn());
    if (sound.isOn()) sound.ping();
    syncToolbar(getState());
  }

  // S6: browsers only start audio after a tap, so a remembered Sound on waits for the first one
  function armSoundUnlock() {
    if (!sound.isOn()) return;
    sound.unlock();
    if (sound.isRunning()) return;
    const go = () => {
      root.removeEventListener('pointerdown', go, true);
      root.removeEventListener('keydown', go, true);
      const wasRunning = sound.isRunning();
      if (open && sound.unlock() && !wasRunning) sound.ping();
    };
    root.addEventListener('pointerdown', go, true);
    root.addEventListener('keydown', go, true);
  }

  function syncGraphicClock(c, colonDim) {
    if (!el.segClock) return;
    if (theme === 'crt') {
      el.segClock.innerHTML = renderSevenSegClock(c.hh, c.mm, c.ss, colonDim);
    } else if (theme === 'lightboxes') {
      el.segClock.innerHTML = renderDialClock(c.hh, c.mm, c.ss, 'modernist');
    } else if (theme === 'slats') {
      el.segClock.innerHTML = renderDialClock(c.hh, c.mm, c.ss, 'roman');
    } else if (theme === 'solari') {
      el.segClock.innerHTML = renderFlipClock(c.hh, c.mm, c.ss, lastFlipClock);
      lastFlipClock = { hh: c.hh, mm: c.mm, ss: c.ss };
    }
  }

  // TICK-P11-04 (U6): TV mode in full screen, or a phone turned on its side
  const tvQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(orientation: landscape) and (max-height: 540px)')
    : null;
  function syncTvMode() {
    root.classList.toggle('is-tv', Boolean(open && (fullscreenEl() === root || tvQuery?.matches)));
  }

  // TICK-P11-04 (D7): keyboard shortcuts panel on "?"
  function keysPanel() {
    return root.querySelector('#nfd-keys');
  }
  function toggleKeys(force) {
    const panel = keysPanel();
    if (!panel) return;
    const show = force ?? panel.hidden;
    panel.hidden = !show;
    root.querySelector('#nfd-keys-btn')?.setAttribute('aria-expanded', String(show));
    if (show) showControls();
  }

  function toggleCrtSign() {
    crtSignLit = !crtSignLit;
    root.classList.toggle('is-crt-unlit', !crtSignLit);
    root.classList.toggle('is-fx', fxOn);
    root.classList.remove('is-crt-flicker');
    if (crtSignLit) {
      void root.offsetWidth;
      root.classList.add('is-crt-flicker');
      sound.tubeOn();
    }
  }

  function applyThemeClasses() {
    root.dataset.nfdTheme = theme;
    for (const era of BOARD_ERAS) {
      root.classList.toggle(`is-${era.id}`, theme === era.id);
    }
    root.classList.toggle('is-crt-unlit', !crtSignLit);
    root.classList.toggle('is-fx', fxOn);
    const head = root.querySelector('.nfd-head');
    if (head) {
      if (theme === 'crt') head.title = 'Click to switch the backlit sign on or off';
      else head.removeAttribute('title');
    }
  }

  // Solari word and number modules: one wide flap per unit (TICK-P11-04 follow-up)
  const WORD_CELLS = [
    ['.nfd-status', { kind: 'status', drum: WORD_DRUMS.status }],
    ['.nfd-arr-hh', { kind: 'num', size: 24 }],
    ['.nfd-arr-mm', { kind: 'num', size: 60 }],
    ['.nfd-arr-mins', { kind: 'mins', drum: WORD_DRUMS.mins }],
    ['.nfd-due', { kind: 'due' }],
  ];

  function flapVisibleRows({ forceAll = false } = {}) {
    if (theme !== 'solari') return;
    const schedule = [];
    const sel = '.nfd-dest, .nfd-time, .nfd-plat';
    el.board.querySelectorAll('.nfd-row[data-dep]:not([hidden])').forEach((row, rowIdx) => {
      const key = row.dataset.key || '';
      row.querySelectorAll(sel).forEach((cell) => {
        const cls = cell.classList[0] || '';
        const mapKey = `${key}|${cls}`;
        const nextText = cell.dataset.flapText ?? cell.textContent ?? '';
        const prevText = forceAll ? '' : prevCells.get(mapKey);
        if (prevText === nextText && cell.dataset.flapRendered === '1') return;
        if (prevText === nextText && !forceAll) {
          // Unchanged across a 60s refresh: render static tiles immediately without re-flapping
          flapCell(cell, nextText, { reducedMotion: true, timers: flapTimers, prevText });
          // Keep static tile appearance in Classic mode without animation
          cell.setAttribute('aria-label', nextText);
          cell.textContent = '';
          const wrap = document.createElement('span');
          wrap.className = 'sf-wrap';
          wrap.setAttribute('aria-hidden', 'true');
          for (const ch of nextText.toUpperCase()) {
            const sp = document.createElement('span');
            sp.className = 'sf-ch' + (ch === ' ' ? ' sf-sp' : '');
            sp.textContent = ch === ' ' ? '\u00a0' : ch;
            wrap.appendChild(sp);
          }
          cell.appendChild(wrap);
          cell.dataset.flapText = nextText;
          cell.dataset.flapRendered = '1';
          return;
        }
        flapCell(cell, nextText, { timers: flapTimers, prevText, schedule });
        prevCells.set(mapKey, nextText);
      });
      for (const [wsel, opts] of WORD_CELLS) {
        const cell = row.querySelector(wsel);
        if (!cell) continue;
        const mapKey = `${key}|${wsel}`;
        const nextText = cell.dataset.flapText ?? cell.textContent ?? '';
        const prevText = forceAll ? '' : (prevCells.get(mapKey) ?? '');
        const unchanged = prevText === nextText && !forceAll;
        if (unchanged && cell.dataset.flapRendered === '1' && cell.querySelector('.sf-word')) continue;
        wordFlapCell(cell, nextText, { ...opts, timers: flapTimers, prevText, schedule, reducedMotion: unchanged, delay: rowIdx * 20 });
        prevCells.set(mapKey, nextText);
      }
    });
    if (schedule.length) sound.flips(schedule);
    return schedule.length;
  }

  /** Countdown cells change once a minute: on Solari they flip as one word module. */
  function setDueText(cell, label, { visible = true, schedule = null } = {}) {
    if (theme === 'solari' && visible) {
      const shown = cell.querySelector('.sf-word');
      if (shown && cell.dataset.flapText === label) return;
      if (!shown && !cell.dataset.flapRendered && cell.closest('.nfd-row')) {
        // Not drawn yet: flapVisibleRows draws it with the rest of the row
        cell.dataset.flapText = label;
        if (cell.textContent !== label) cell.textContent = label;
        return;
      }
      if (!shown && !label && !cell.textContent) return;
      wordFlapCell(cell, label, { kind: 'due', timers: flapTimers, prevText: shown ? (cell.dataset.flapText ?? '') : '', schedule });
      return;
    }
    if (cell.dataset.flapRendered) {
      cell.removeAttribute('aria-label');
      delete cell.dataset.flapRendered;
    }
    cell.dataset.flapText = label;
    if (cell.textContent !== label) cell.textContent = label;
  }

  function restoreAllStaticCells() {
    clearFlapTimers();
    el.board.querySelectorAll('[data-flap-rendered="1"]').forEach(restoreStaticCell);
  }

  function setTheme(next) {
    const normalized = normalizeBoardTheme(next);
    if (normalized === theme) return;
    const prevTheme = theme;
    theme = normalized;
    try { localStorage.setItem(BOARD_THEME_KEY, theme); } catch { /* ignore */ }
    applyThemeClasses();
    syncToolbar(getState());
    if (theme !== 'slats' && theme !== 'lightboxes') clearNextTimers();
    if (prevTheme === 'slats' || theme === 'slats' || prevTheme === 'lightboxes' || theme === 'lightboxes') {
      nextKey = '';
      el.next.dataset.filled = '';
      const st = getState();
      renderNext(st, refSec(st));
    }
    if (theme === 'solari') {
      clearFlapTimers();
      if (!flapVisibleRows({ forceAll: true })) sound.pageTurn('solari');
    } else {
      restoreAllStaticCells();
    }
    if (theme === 'crt' || theme === 'lightboxes' || theme === 'slats' || theme === 'solari') {
      lastFlipClock = null;
      const c = formatClock();
      syncGraphicClock(c, Number(c.ss) % 2 === 1);
    }
  }

  el.board.addEventListener('pointerenter', () => { paused = true; });
  el.board.addEventListener('pointerleave', () => { paused = false; });

  const isOpen = () => open;
  const refSec = (state) => (state.mode === 'scheduled' ? hhmmToSec(state.departTime) : londonClockParts().secOfDay);

  function hhmmToSec(hhmm) {
    const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
    return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 : 0;
  }

  function rowKey(r) {
    return `${r.destCrs}|${r.originCrs}|${r.departure}`;
  }

  // ---- render ----
  function renderRows(state) {
    rows = state.rows || [];
    multi = (state.origins || []).length > 1;
    const head = `
      <div class="nfd-row nfd-colhead" aria-hidden="true">
        <span>Destination</span><span>Time</span>${multi ? '<span>From</span>' : ''}<span>Plat</span><span>Status</span><span>Arrives</span><span class="nfd-due-h">Due</span>
      </div>`;
    const body = rows
      .map((r) => `
      <div class="nfd-row${statusTone(r) === 'cancelled' ? ' is-cancelled' : ''}" data-dep="${escapeHtml(String(r.depMin))}" data-key="${escapeHtml(rowKey(r))}">
        <span class="nfd-dest">${escapeHtml(r.destName)}</span>
        <span class="nfd-time num">${escapeHtml(r.departure)}</span>
        ${multi ? `<span class="nfd-from"><span class="crs-tag">${escapeHtml(r.originCrs)}</span></span>` : ''}
        <span class="nfd-plat num">${escapeHtml(r.platform || '-')}</span>
        <span class="nfd-status is-${statusTone(r)}">${escapeHtml(statusLabel(r))}</span>
        <span class="nfd-arr num">${arrivalHtml(r.arrival)} <small class="nfd-arr-mins">${escapeHtml(journeyLabel(r.journeyMinutes))}</small></span>
        <span class="nfd-due num" data-due></span>
      </div>`)
      .join('');
    el.board.innerHTML = rows.length
      ? `<div class="nfd-board-inner${multi ? ' is-multi' : ''}">${head}<div class="nfd-rows" id="nfd-rows">${body}</div></div>`
      : `<div class="nfd-empty">${state.filter ? `No destinations match "${escapeHtml(state.filter)}".` : 'No departures found from these stations in the next two hours.'}</div>`;
    el.board.dataset.rowCount = String(rows.length);
  }

  function renderNext(state, ref) {
    const r = nextToGo(rows, ref);
    const key = r ? rowKey(r) : '';
    if (key === nextKey && el.next.dataset.filled) return;
    nextKey = key;
    // S4: ding-dong when the next train to go changes (not when the board first fills)
    if (key && lastNextKey && key !== lastNextKey) sound.dingDong();
    if (key) lastNextKey = key;
    el.next.dataset.filled = '1';
    if (!r) {
      clearNextTimers();
      el.next.innerHTML = '';
      el.next.hidden = true;
      return;
    }
    el.next.hidden = false;
    const fullText = `Calling at: ${callingAtText(r, { toFinal: true })}`;
    const pages = (theme === 'slats' || theme === 'lightboxes') ? paginateCallingAt(fullText, 115) : [fullText];
    const displayText = pages[0];
    const dur = Math.max(14, Math.round(fullText.length * 0.22));
    el.next.innerHTML = `
      <div class="nfd-next-main">
        <span class="nfd-next-label">Next to go</span>
        <span class="nfd-next-time num">${escapeHtml(r.departure)}</span>
        <span class="nfd-next-dest">${escapeHtml(finalDestinationOf(r))}</span>
        <span class="nfd-next-meta">${escapeHtml(r.originName || r.originCrs)} · Plat ${escapeHtml(r.platform || '-')} · <span class="nfd-status is-${statusTone(r)}">${escapeHtml(statusLabel(r))}</span></span>
        <span class="nfd-next-due num" data-next-due></span>
      </div>
      <div class="nfd-ticker" aria-label="${escapeHtml(fullText)}"><span class="nfd-ticker-text" style="--nfd-dur:${dur}s" aria-hidden="true">${escapeHtml(displayText)}</span></div>`;
    if (theme === 'slats' || theme === 'lightboxes') {
      startCallingAtCycle(fullText);
    } else {
      clearNextTimers();
      el.next.classList.remove('is-chalk-wipe', 'is-chalk-erase', 'is-blind-roll');
    }
  }

  // ---- per-second work ----
  function applyCountdowns(state, nowSec) {
    const live = state.mode !== 'scheduled';
    const list = el.board.querySelectorAll('.nfd-row[data-dep]');
    let changedVisibility = false;
    const dueFlips = [];
    list.forEach((row) => {
      const diff = secondsUntil(Number(row.dataset.dep), nowSec);
      const due = row.querySelector('[data-due]');
      if (due) setDueText(due, live ? countdownLabel(diff) : '', { visible: !row.hidden, schedule: dueFlips });
      if (!live) {
        row.classList.remove('is-departed');
        if (row.classList.contains('is-gone')) {
          row.classList.remove('is-gone');
          changedVisibility = true;
        }
        return;
      }
      row.classList.toggle('is-departed', diff < -DEPARTED_FADE_SEC);
      const gone = diff < -DEPARTED_GONE_SEC;
      if (gone !== row.classList.contains('is-gone')) {
        row.classList.toggle('is-gone', gone);
        changedVisibility = true;
      }
    });
    const nextDue = el.next.querySelector('[data-next-due]');
    if (nextDue) {
      const r = nextToGo(rows, nowSec);
      const label = live && r ? countdownLabel(secondsUntil(r.depMin, nowSec)) : '';
      setDueText(nextDue, label, { schedule: dueFlips });
      // S4: and when it turns Due
      if (label === 'Due' && lastNextDue && lastNextDue !== 'Due') sound.dingDong();
      lastNextDue = label;
    }
    if (dueFlips.length) sound.flips(dueFlips);
    const head = el.board.querySelector('.nfd-due-h');
    if (head) head.textContent = live ? 'Due' : '';
    return changedVisibility;
  }

  function applyFreshness(state) {
    const s = freshnessState({ mode: state.mode, isLive: state.isLive, lastOkMs: state.lastOkMs, nowMs: Date.now() });
    const hm = state.lastOkMs ? formatClock(new Date(state.lastOkMs)) : null;
    const text = {
      live: `Live · updated ${hm ? `${hm.hh}:${hm.mm}:${hm.ss}` : ''}`,
      stale: `Delayed data · last update ${hm ? `${hm.hh}:${hm.mm}` : 'unknown'}`,
      offline: 'Offline · showing timetable estimate',
      timetable: `Timetable for ${state.departTime || ''}`,
    }[s];
    el.light.className = `nfd-light is-${s}`;
    el.lightText.textContent = text;
  }

  function tick() {
    if (!open) return;
    const state = getState();
    const c = formatClock();
    el.hh.textContent = c.hh;
    el.mm.textContent = c.mm;
    el.ss.textContent = c.ss;
    el.date.textContent = c.dateLabel;
    const colonDim = Number(c.ss) % 2 === 1;
    root.classList.toggle('is-colon-dim', colonDim);
    syncGraphicClock(c, colonDim);
    const ref = refSec(state);
    renderNext(state, ref);
    const changed = applyCountdowns(state, state.mode === 'scheduled' ? ref : londonClockParts().secOfDay);
    applyFreshness(state);
    if (changed) applyPage(false);
    scheduleTick();
  }

  function scheduleTick() {
    clearTimeout(tickTimer);
    tickTimer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  }

  // ---- paging ----
  function visibleRowEls() {
    return [...el.board.querySelectorAll('.nfd-row[data-dep]')].filter((r) => !r.classList.contains('is-gone'));
  }

  function perPage() {
    const box = el.board;
    const first = box.querySelector('.nfd-row[data-dep]:not(.is-gone)');
    if (!first || !box.clientHeight) return 8;
    const wasHidden = first.hidden;
    first.hidden = false;
    const rowH = first.offsetHeight || 48;
    const headH = box.querySelector('.nfd-colhead')?.offsetHeight || 0;
    first.hidden = wasHidden;
    return Math.max(4, Math.floor((box.clientHeight - headH) / rowH));
  }

  function applyPage(advance, dir = 1) {
    const els = visibleRowEls();
    const pages = pageRows(els, perPage());
    const didTurn = Boolean(advance && !paused && !manualPause && pages.length > 1) || (advance === 'force' && pages.length > 1);
    if (didTurn) page = (page + dir + pages.length) % pages.length;
    if (page >= pages.length) page = 0;
    el.board.querySelectorAll('.nfd-row[data-dep]').forEach((r) => { r.hidden = true; });
    for (const r of pages[page] || []) r.hidden = false;
    if (theme === 'solari') {
      clearFlapTimers();
      const flipped = flapVisibleRows({ forceAll: didTurn });
      if (didTurn && !flipped) sound.pageTurn('solari');
    } else if (didTurn) {
      sound.pageTurn(theme);
    }
    const pauseNote = manualPause ? ' · Paused' : '';
    el.dots.innerHTML = pages.length > 1
      ? pages.map((_, i) => `<span class="nfd-dot${i === page ? ' is-on' : ''}"></span>`).join('') + `<span class="nfd-page-text">Page ${page + 1} of ${pages.length}${pauseNote}</span>`
      : (manualPause ? '<span class="nfd-page-text">Paused</span>' : '');
  }

  function schedulePaging() {
    clearInterval(pageTimer);
    pageTimer = setInterval(() => applyPage(true), PAGE_SECONDS * 1000);
  }

  // ---- toolbar ----
  function syncToolbar(state) {
    root.querySelectorAll('button[data-nfd-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.nfdTheme === theme)));
    el.origins.textContent = [(state.origins || []).join(' · '), state.filter ? `Filtered: "${state.filter}"` : ''].filter(Boolean).join('  |  ');
    // TICK-P11-06 (D2): buttons carry an icon, so only their label text changes
    const setLabel = (btn, text) => {
      const label = btn.querySelector('.nfd-tool-label');
      if (label) label.textContent = text;
      else btn.textContent = text;
    };
    if (el.fx) {
      el.fx.setAttribute('aria-pressed', String(fxOn));
      setLabel(el.fx, fxOn ? 'Effects on' : 'Effects off');
    }
    if (el.sound) {
      el.sound.setAttribute('aria-pressed', String(sound.isOn()));
      setLabel(el.sound, sound.isOn() ? 'Sound on' : 'Sound off');
      el.sound.classList.toggle('is-muted', !sound.isOn());
    }
    const supportsFs = typeof (root.requestFullscreen || root.webkitRequestFullscreen) === 'function';
    el.fs.hidden = !supportsFs;
    setLabel(el.fs, fullscreenEl() ? 'Exit full screen' : 'Full screen');
  }

  function showControls() {
    root.classList.remove('is-idle');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const toolbar = root.querySelector('#nfd-toolbar');
      const active = document.activeElement;
      // Release pointer-clicked toolbar focus back to the dialog root so the toolbar can fade out,
      // while leaving keyboard (:focus-visible) focus untouched.
      if (toolbar && active && toolbar.contains(active) && !active.matches?.(':focus-visible')) {
        root.focus?.({ preventScroll: true });
      }
      root.classList.add('is-idle');
    }, 3000);
  }

  // ---- wake lock / fullscreen ----
  async function acquireWake() {
    try {
      if (open && navigator.wakeLock && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      wakeLock = null; // not allowed (battery saver etc): the board simply may dim
    }
  }

  function releaseWake() {
    try { wakeLock?.release?.(); } catch { /* already released */ }
    wakeLock = null;
  }

  function onVisibility() {
    if (!open) return;
    if (document.visibilityState === 'visible') {
      acquireWake();
      tick();
    }
  }

  function fullscreenEl() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function exitFs() {
    const fn = document.exitFullscreen || document.webkitExitFullscreen;
    if (!fn) return;
    try {
      const p = fn.call(document);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* ignore */ }
  }

  function requestFs() {
    const fn = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!fn) return Promise.resolve(false);
    try {
      return Promise.resolve(fn.call(root)).then(() => true, () => false);
    } catch {
      return Promise.resolve(false);
    }
  }

  function onFullscreenChange() {
    if (!open) return;
    if (!fullscreenEl() && root.dataset.fsRequested === '1') {
      // The browser's own Esc / swipe exits full screen: leave the dashboard with it.
      close();
      return;
    }
    syncTvMode();
    syncToolbar(getState());
  }

  async function toggleFullscreen() {
    if (fullscreenEl()) {
      root.dataset.fsRequested = '0';
      exitFs();
    } else {
      const ok = await requestFs();
      if (ok) root.dataset.fsRequested = '1';
    }
    syncToolbar(getState());
  }

  // ---- focus trap & keys ----
  function focusables() {
    return [...root.querySelectorAll('button:not([hidden]), input:not([hidden])')].filter((n) => !n.disabled && n.offsetParent !== null);
  }

  function onKey(e) {
    if (!open) return;
    showControls();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (keysPanel() && !keysPanel().hidden) { toggleKeys(false); return; }
      close();
      return;
    }
    const typing = ['input', 'select', 'textarea'].includes(String(e.target?.tagName || '').toLowerCase());
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === '?') { e.preventDefault(); toggleKeys(); return; }
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); toggleSound(); return; }
      if (k === 'f') { e.preventDefault(); toggleFullscreen(); return; }
      if (k === 'e') { e.preventDefault(); toggleFx(); return; }
      if (k === 'l' && theme === 'crt') { e.preventDefault(); toggleCrtSign(); return; }
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      applyPage('force', 1);
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      applyPage('force', -1);
      return;
    }
    if (e.key === ' ' && e.target === root) {
      e.preventDefault();
      manualPause = !manualPause;
      applyPage(false);
      return;
    }
    if (/^[1-6]$/.test(e.key) && !['input', 'select', 'textarea'].includes(String(e.target?.tagName || '').toLowerCase())) {
      const targetEra = BOARD_ERAS[Number(e.key) - 1];
      if (targetEra) {
        e.preventDefault();
        setTheme(targetEra.id);
        return;
      }
    }
    if (e.key === 'Tab') {
      const f = focusables();
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  function onClick(e) {
    const target = e.target instanceof Element ? e.target : e.target?.parentElement;
    if (!target) return;
    if (target.closest('#nfd-close')) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    showControls();
    const themeBtn = target.closest('button[data-nfd-theme]');
    if (themeBtn) { setTheme(themeBtn.dataset.nfdTheme); return; }
    if (target.closest('#nfd-fx')) { toggleFx(); return; }
    if (target.closest('#nfd-sound')) { toggleSound(); return; }
    if (target.closest('#nfd-fullscreen')) { toggleFullscreen(); return; }
    if (target.closest('#nfd-keys-btn')) { toggleKeys(); return; }
    if (target.closest('#nfd-keys-close')) { toggleKeys(false); return; }
    if (theme === 'crt' && target.closest('.nfd-head')) {
      toggleCrtSign();
    }
  }

  // ---- public ----
  function update() {
    if (!open) return;
    const state = getState();
    renderRows(state);
    nextKey = '';
    el.next.dataset.filled = '';
    syncToolbar(state);
    tick();
    applyPage(false);
    const stamp = `${state.rows?.length || 0}`;
    if (stamp !== lastUpdateStamp) {
      lastUpdateStamp = stamp;
      el.live.textContent = `Board updated, ${stamp} destinations`;
    } else {
      el.live.textContent = `Board updated`;
    }
  }

  function openDashboard({ fullscreen = true } = {}) {
    if (open) return;
    open = true;
    lastFocus = document.activeElement;
    root.hidden = false;
    document.body.classList.add('nfd-open');
    root.addEventListener('click', onClick);
    root.addEventListener('pointermove', showControls);
    root.addEventListener('pointerdown', showControls);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    page = 0;
    prevCells.clear();
    lastNextKey = '';
    lastNextDue = '';
    applyThemeClasses();
    tvQuery?.addEventListener?.('change', syncTvMode);
    syncTvMode();
    update();
    schedulePaging();
    showControls();
    acquireWake();
    armSoundUnlock();
    if (sound.isRunning()) sound.ping();
    root.focus?.({ preventScroll: true });
    if (fullscreen) {
      requestFs().then((ok) => {
        if (ok && open) {
          root.dataset.fsRequested = '1';
          syncToolbar(getState());
        }
      });
    }
  }

  function close() {
    if (!open) return;
    open = false;
    root.dataset.fsRequested = '0';
    clearTimeout(tickTimer);
    clearTimeout(hideTimer);
    clearInterval(pageTimer);
    clearFlapTimers();
    clearNextTimers();
    releaseWake();
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointermove', showControls);
    root.removeEventListener('pointerdown', showControls);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    if (fullscreenEl()) exitFs();
    tvQuery?.removeEventListener?.('change', syncTvMode);
    toggleKeys(false);
    root.classList.remove('is-tv');
    root.hidden = true;
    root.classList.remove('is-idle');
    document.body.classList.remove('nfd-open');
    try { lastFocus?.focus?.(); } catch { /* element gone */ }
    onClose?.();
  }

  return { open: openDashboard, close, update, isOpen };
}
