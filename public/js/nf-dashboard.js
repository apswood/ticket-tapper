/**
 * "Next fastest" expanded view and full-screen live departures dashboard (TICK-P08-01).
 *
 * The pure helpers at the top are unit tested (tests/nf-dashboard.test.mjs). The controller
 * below them owns the overlay: a live London-time clock, per-second countdowns, departed rows
 * fading out, paging, the "Calling at" ticker, the freshness light, Fullscreen and Wake Lock.
 * It never fetches: view-planner.js owns the data and calls update().
 */
import { escapeHtml } from './ui-utils.js';

export const PAGE_SECONDS = 12;
export const STALE_AFTER_MS = 3 * 60 * 1000;
export const BOARD_THEME_KEY = 'nfd-board-theme';
export const FLAP_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/:&-. ';
const DEPARTED_FADE_SEC = 60; // row fades one minute after its departure time
const DEPARTED_GONE_SEC = 120; // and leaves the board a minute later

/** Normalize a board theme value to 'modern' (default) or 'classic'. */
export function normalizeBoardTheme(value) {
  return value === 'classic' ? 'classic' : 'modern';
}

/**
 * Render `target` into `el` as Solari split-flap character tiles, or static text when
 * `reducedMotion` is true. Skips work if `el` already displays `target` (cell diffing).
 * Returns true if a flap animation was started.
 */
export function flapCell(el, target, { reducedMotion = false, timers = [], prevText } = {}) {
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
      const id = setTimeout(() => {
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

/** 'on-time' | 'late' for styling the status cell. */
export function statusTone(row) {
  return /^on time$/i.test(String(row?.etd || 'On time').trim()) ? 'on-time' : 'late';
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

/** Stops the ticker scrolls for the next train: calling points up to its arrival stop. */
export function callingAtText(row) {
  const pts = Array.isArray(row?.service?.callingPoints) ? row.service.callingPoints : [];
  const names = [];
  for (const p of pts) {
    if (p?.isCancelled) continue;
    names.push(p.name || p.crs);
    if (String(p.crs || '').toUpperCase() === String(row.destCrs || '').toUpperCase()) break;
  }
  return names.length ? names.join(' · ') : row?.destName || '';
}

// ==================== Controller ====================

/**
 * @param {object} opts
 * @param {HTMLElement} opts.root  the #nf-dashboard overlay
 * @param {() => object} opts.getState  { rows, origins:[name], mode, departTime, isLive, lastOkMs }
 * @param {(src:{mode?:string,time?:string}) => void} opts.onSource  switch Live / Choose time
 * @param {() => void} [opts.onClose]
 */
export function createNfDashboard({ root, getState, onSource, onClose }) {
  const $q = (sel) => root.querySelector(sel);
  const el = {
    board: $q('#nfd-board'),
    next: $q('#nfd-next'),
    origins: $q('#nfd-origins'),
    hh: $q('#nfd-hh'),
    mm: $q('#nfd-mm'),
    ss: $q('#nfd-ss'),
    date: $q('#nfd-date'),
    light: $q('#nfd-light'),
    lightText: $q('#nfd-light-text'),
    dots: $q('#nfd-dots'),
    live: $q('#nfd-announce'),
    time: $q('#nfd-time'),
    fs: $q('#nfd-fullscreen'),
  };

  let open = false;
  let rows = [];
  let multi = false;
  let page = 0;
  let paused = false;
  let tickTimer = null;
  let pageTimer = null;
  let hideTimer = null;
  let wakeLock = null;
  let lastFocus = null;
  let nextKey = '';
  let lastUpdateStamp = '';
  let theme = readSavedTheme();
  const flapTimers = [];
  const prevCells = new Map();

  function readSavedTheme() {
    try {
      return normalizeBoardTheme(localStorage.getItem(BOARD_THEME_KEY));
    } catch {
      return 'modern';
    }
  }

  function clearFlapTimers() {
    while (flapTimers.length) clearTimeout(flapTimers.pop());
  }

  function applyThemeClasses() {
    root.dataset.nfdTheme = theme;
    root.classList.toggle('is-classic', theme === 'classic');
    root.classList.toggle('is-modern', theme === 'modern');
  }

  function flapVisibleRows({ forceAll = false } = {}) {
    if (theme !== 'classic') return;
    const sel = '.nfd-dest, .nfd-time, .nfd-plat, .nfd-status';
    el.board.querySelectorAll('.nfd-row[data-dep]:not([hidden])').forEach((row) => {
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
        flapCell(cell, nextText, { timers: flapTimers, prevText });
        prevCells.set(mapKey, nextText);
      });
    });
  }

  function restoreAllStaticCells() {
    clearFlapTimers();
    el.board.querySelectorAll('[data-flap-rendered="1"]').forEach(restoreStaticCell);
  }

  function setTheme(next) {
    const normalized = normalizeBoardTheme(next);
    if (normalized === theme) return;
    theme = normalized;
    try { localStorage.setItem(BOARD_THEME_KEY, theme); } catch { /* ignore */ }
    applyThemeClasses();
    syncToolbar(getState());
    if (theme === 'classic') {
      clearFlapTimers();
      flapVisibleRows({ forceAll: true });
    } else {
      restoreAllStaticCells();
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
      <div class="nfd-row" data-dep="${escapeHtml(String(r.depMin))}" data-key="${escapeHtml(rowKey(r))}">
        <span class="nfd-dest">${escapeHtml(r.destName)}</span>
        <span class="nfd-time num">${escapeHtml(r.departure)}</span>
        ${multi ? `<span class="nfd-from"><span class="crs-tag">${escapeHtml(r.originCrs)}</span></span>` : ''}
        <span class="nfd-plat num">${escapeHtml(r.platform || '-')}</span>
        <span class="nfd-status is-${statusTone(r)}">${escapeHtml(statusLabel(r))}</span>
        <span class="nfd-arr num">${escapeHtml(r.arrival)} <small>${escapeHtml(String(r.journeyMinutes))} min</small></span>
        <span class="nfd-due num" data-due></span>
      </div>`)
      .join('');
    el.board.innerHTML = rows.length
      ? `<div class="nfd-board-inner${multi ? ' is-multi' : ''}">${head}<div class="nfd-rows" id="nfd-rows">${body}</div></div>`
      : '<div class="nfd-empty">No departures found from these stations in the next two hours.</div>';
    el.board.dataset.rowCount = String(rows.length);
  }

  function renderNext(state, ref) {
    const r = nextToGo(rows, ref);
    const key = r ? rowKey(r) : '';
    if (key === nextKey && el.next.dataset.filled) return;
    nextKey = key;
    el.next.dataset.filled = '1';
    if (!r) {
      el.next.innerHTML = '';
      el.next.hidden = true;
      return;
    }
    el.next.hidden = false;
    const text = `Calling at: ${callingAtText(r)}`;
    const dur = Math.max(14, Math.round(text.length * 0.22));
    el.next.innerHTML = `
      <div class="nfd-next-main">
        <span class="nfd-next-label">Next to go</span>
        <span class="nfd-next-time num">${escapeHtml(r.departure)}</span>
        <span class="nfd-next-dest">${escapeHtml(r.destName)}</span>
        <span class="nfd-next-meta">${escapeHtml(r.originName || r.originCrs)} · Plat ${escapeHtml(r.platform || '-')} · <span class="nfd-status is-${statusTone(r)}">${escapeHtml(statusLabel(r))}</span></span>
        <span class="nfd-next-due num" data-next-due></span>
      </div>
      <div class="nfd-ticker" aria-label="${escapeHtml(text)}"><span class="nfd-ticker-text" style="--nfd-dur:${dur}s" aria-hidden="true">${escapeHtml(text)}</span></div>`;
  }

  // ---- per-second work ----
  function applyCountdowns(state, nowSec) {
    const live = state.mode !== 'scheduled';
    const list = el.board.querySelectorAll('.nfd-row[data-dep]');
    let changedVisibility = false;
    list.forEach((row) => {
      const diff = secondsUntil(Number(row.dataset.dep), nowSec);
      const due = row.querySelector('[data-due]');
      if (due) due.textContent = live ? countdownLabel(diff) : '';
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
      nextDue.textContent = live && r ? countdownLabel(secondsUntil(r.depMin, nowSec)) : '';
    }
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
    root.classList.toggle('is-colon-dim', Number(c.ss) % 2 === 1);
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

  function applyPage(advance) {
    const els = visibleRowEls();
    const pages = pageRows(els, perPage());
    if (advance && !paused) page = (page + 1) % pages.length;
    if (page >= pages.length) page = 0;
    el.board.querySelectorAll('.nfd-row[data-dep]').forEach((r) => { r.hidden = true; });
    for (const r of pages[page] || []) r.hidden = false;
    if (theme === 'classic') {
      clearFlapTimers();
      flapVisibleRows({ forceAll: Boolean(advance) });
    }
    el.dots.innerHTML = pages.length > 1
      ? pages.map((_, i) => `<span class="nfd-dot${i === page ? ' is-on' : ''}"></span>`).join('') + `<span class="nfd-page-text">Page ${page + 1} of ${pages.length}</span>`
      : '';
  }

  function schedulePaging() {
    clearInterval(pageTimer);
    pageTimer = setInterval(() => applyPage(true), PAGE_SECONDS * 1000);
  }

  // ---- toolbar ----
  function syncToolbar(state) {
    root.querySelectorAll('[data-nfd-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.nfdMode === state.mode)));
    root.querySelectorAll('[data-nfd-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.nfdTheme === theme)));
    if (el.time) {
      el.time.hidden = state.mode !== 'scheduled';
      if (el.time.value !== state.departTime) el.time.value = state.departTime || '09:00';
    }
    el.origins.textContent = (state.origins || []).join(' · ');
    const supportsFs = typeof root.requestFullscreen === 'function';
    el.fs.hidden = !supportsFs;
    el.fs.textContent = document.fullscreenElement === root ? 'Exit full screen' : 'Full screen';
  }

  function showControls() {
    root.classList.remove('is-idle');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => root.classList.add('is-idle'), 3000);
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

  function onFullscreenChange() {
    if (!open) return;
    if (!document.fullscreenElement && root.dataset.fsRequested === '1') {
      // The browser's own Esc / swipe exits full screen: leave the dashboard with it.
      close();
      return;
    }
    syncToolbar(getState());
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === root) {
        root.dataset.fsRequested = '0';
        await document.exitFullscreen();
      } else if (typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen();
        root.dataset.fsRequested = '1';
      }
    } catch {
      /* refused: the in-page overlay still works */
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
      close();
      return;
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
    const modeBtn = e.target.closest('[data-nfd-mode]');
    if (modeBtn) { onSource({ mode: modeBtn.dataset.nfdMode }); return; }
    const themeBtn = e.target.closest('[data-nfd-theme]');
    if (themeBtn) { setTheme(themeBtn.dataset.nfdTheme); return; }
    if (e.target.closest('#nfd-fullscreen')) { toggleFullscreen(); return; }
    if (e.target.closest('#nfd-close')) close();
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
    if (el.time) el.time.addEventListener('change', onTimeChange);
    page = 0;
    prevCells.clear();
    applyThemeClasses();
    update();
    schedulePaging();
    showControls();
    acquireWake();
    (root.querySelector('#nfd-close') || root).focus();
    if (fullscreen && typeof root.requestFullscreen === 'function') {
      root.requestFullscreen().then(() => { root.dataset.fsRequested = '1'; syncToolbar(getState()); }).catch(() => {});
    }
  }

  function onTimeChange(e) {
    onSource({ time: e.target.value || '09:00' });
  }

  function close() {
    if (!open) return;
    open = false;
    root.dataset.fsRequested = '0';
    clearTimeout(tickTimer);
    clearTimeout(hideTimer);
    clearInterval(pageTimer);
    clearFlapTimers();
    releaseWake();
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointermove', showControls);
    root.removeEventListener('pointerdown', showControls);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    if (el.time) el.time.removeEventListener('change', onTimeChange);
    if (document.fullscreenElement === root) document.exitFullscreen?.().catch(() => {});
    root.hidden = true;
    document.body.classList.remove('nfd-open');
    try { lastFocus?.focus?.(); } catch { /* element gone */ }
    onClose?.();
  }

  return { open: openDashboard, close, update, isOpen };
}
