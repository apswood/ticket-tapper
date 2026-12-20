export const $ = (id) => document.getElementById(id);

// Colours come from the stylesheet tokens so charts and diagrams follow the design system.
export const tok = (name, fallback) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

// Restart a CSS entrance animation (used when figures change after a recalculation).
export function replay(el, cls = 'is-updated') {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CONTROL_OR_BACKSLASH_RE = /[\u0000-\u001f\u007f\\]/;

/** Return a normalised https URL when its exact hostname is allowlisted, else null. */
export function safeExternalUrl(url, allowedHosts = []) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || CONTROL_OR_BACKSLASH_RE.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
    const allowed = new Set([...allowedHosts].map((h) => String(h).toLowerCase()));
    if (!allowed.has(parsed.hostname.toLowerCase())) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/** Clamp max walk time to an integer in 0..30; reject NaN/Infinity/negatives/floats to fallback. */
export function clampWalkMinutes(val, fallback = 10) {
  const fb = Number.isInteger(fallback) && fallback >= 0 && fallback <= 30 ? fallback : 10;
  let n;
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || !Number.isInteger(val) || val < 0) return fb;
    n = val;
  } else if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!/^\d+$/.test(trimmed)) return fb;
    n = Number(trimmed);
    if (!Number.isFinite(n)) return fb;
  } else {
    return fb;
  }
  return Math.min(30, n);
}

export function announceStatus(msg) {
  const el = $('sr-status');
  if (!el) return;
  el.textContent = '';
  requestAnimationFrame(() => {
    el.textContent = msg;
  });
}

// ---------- Draggable Sliding Segmented Controls ----------
export function syncSegmentedThumb(container) {
  if (!container) return;
  // A recalculation triggered mid-drag queues a sync; applying it would snap the thumb back to the
  // pressed button and then the next pointermove would pull it away again (visible flicker).
  if (container.classList.contains('is-dragging')) return;
  const thumb = container.querySelector('.seg-thumb');
  const active = container.querySelector('button[aria-pressed="true"]');
  if (!thumb || !active) return;
  const w = active.offsetWidth;
  if (w <= 0) return;
  thumb.style.width = `${w}px`;
  thumb.style.transform = `translateX(${active.offsetLeft}px)`;
}

export function initDraggableSegmented(container, onSelect) {
  if (!container) return;
  let thumb = container.querySelector('.seg-thumb');
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = 'seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    container.prepend(thumb);
  }
  container.classList.add('has-thumb');

  let dragging = false;
  let activePointerId = null;
  let lastPickedBtn = null;
  let suppressNextClick = false;

  const getButtons = () => [...container.querySelectorAll('button')];

  const buttonAtClientX = (clientX) => {
    const buttons = getButtons();
    if (buttons.length === 0) return null;
    let best = buttons[0];
    let bestDist = Infinity;
    for (const btn of buttons) {
      const rect = btn.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) return btn;
      const center = rect.left + rect.width / 2;
      const dist = Math.abs(clientX - center);
      if (dist < bestDist) {
        bestDist = dist;
        best = btn;
      }
    }
    return best;
  };

  const moveThumbToPointer = (clientX, targetBtn) => {
    const containerRect = container.getBoundingClientRect();
    const w = targetBtn.offsetWidth;
    const minX = 3;
    const maxX = Math.max(minX, containerRect.width - w - 3);
    const rawX = clientX - containerRect.left - w / 2;
    const clampedX = Math.min(maxX, Math.max(minX, rawX));
    thumb.style.width = `${w}px`;
    thumb.style.transform = `translateX(${clampedX}px)`;
  };

  container.addEventListener(
    'click',
    (e) => {
      if (!suppressNextClick) return;
      suppressNextClick = false;
      e.stopImmediatePropagation();
    },
    true
  );

  container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const btn = e.target.closest('button') || buttonAtClientX(e.clientX);
    if (!btn) return;
    dragging = true;
    activePointerId = e.pointerId;
    lastPickedBtn = btn;
    suppressNextClick = true;
    container.classList.add('is-dragging');
    try {
      container.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    if (btn.getAttribute('aria-pressed') !== 'true') {
      onSelect(btn);
    }
    moveThumbToPointer(e.clientX, btn);
  });

  container.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const btn = buttonAtClientX(e.clientX);
    if (!btn) return;
    moveThumbToPointer(e.clientX, btn);
    if (btn !== lastPickedBtn) {
      lastPickedBtn = btn;
      if (btn.getAttribute('aria-pressed') !== 'true') {
        onSelect(btn);
      }
    }
  });

  const endDrag = (e) => {
    if (!dragging || (e && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    lastPickedBtn = null;
    container.classList.remove('is-dragging');
    syncSegmentedThumb(container);
    setTimeout(() => {
      suppressNextClick = false;
    }, 0);
  };

  container.addEventListener('pointerup', endDrag);
  container.addEventListener('pointercancel', endDrag);

  bindSegmentedKeys(container, onSelect);

  requestAnimationFrame(() => syncSegmentedThumb(container));
}

function bindSegmentedKeys(container, onPick) {
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    const buttons = [...container.querySelectorAll('button:not([disabled])')];
    if (buttons.length === 0) return;
    const focusedIdx = buttons.indexOf(document.activeElement);
    const pressedIdx = buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    const cur = focusedIdx >= 0 ? focusedIdx : pressedIdx >= 0 ? pressedIdx : 0;
    e.preventDefault();
    let next = cur;
    if (e.key === 'ArrowRight') next = (cur + 1) % buttons.length;
    else if (e.key === 'ArrowLeft') next = (cur - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    buttons[next].focus();
    onPick(buttons[next]);
  });
}

export function initSegmentedKeyboard(container) {
  if (!container) return;
  bindSegmentedKeys(container, (btn) => btn.click());
}

// ---------- Horizontal scrollers (docs/design-rules.md §6) ----------
// Long pill rows and tab rows stay on one line and scroll sideways. This marks the cut edge
// (data-fade="start|end|both", faded in CSS) and keeps the chosen option in view.
export const SCROLLER_SELECTOR = '.segmented:not(.full-row), .anomaly-tabs, .planner-tabs, .nf-presets, .calc-jump, .chip-scroller, .calc-quick-picks, .pathfinder-presets, .origin-chips';
const FADE_PAD = 36;

export function scrollFadeState(scrollLeft, scrollWidth, clientWidth) {
  const max = scrollWidth - clientWidth;
  if (max <= 1) return null;
  if (scrollLeft <= 1) return 'end';
  if (scrollLeft >= max - 1) return 'start';
  return 'both';
}

export function revealInScroller(scroller, child, smooth = true) {
  if (!scroller || !child) return;
  const box = scroller.getBoundingClientRect();
  const item = child.getBoundingClientRect();
  let delta = 0;
  if (item.left < box.left + FADE_PAD) delta = item.left - box.left - FADE_PAD;
  else if (item.right > box.right - FADE_PAD) delta = item.right - box.right + FADE_PAD;
  if (Math.abs(delta) < 1) return;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  scroller.scrollBy({ left: delta, behavior: smooth && !reduce ? 'smooth' : 'auto' });
}

export function initScrollFades(root = document) {
  const seen = new WeakSet();
  const update = (el) => {
    const state = scrollFadeState(el.scrollLeft, el.scrollWidth, el.clientWidth);
    if (state) el.dataset.fade = state;
    else delete el.dataset.fade;
  };
  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => entries.forEach((e) => update(e.target)))
    : null;
  const mo = typeof MutationObserver === 'function'
    ? new MutationObserver((records) => records.forEach((r) => update(r.target)))
    : null;
  const attach = (el) => {
    if (seen.has(el)) return;
    seen.add(el);
    el.addEventListener('scroll', () => update(el), { passive: true });
    ro?.observe(el);
    mo?.observe(el, { childList: true });
    update(el);
    const chosen = el.querySelector('[aria-pressed="true"], [aria-selected="true"]');
    if (chosen) requestAnimationFrame(() => revealInScroller(el, chosen, false));
  };
  root.querySelectorAll(SCROLLER_SELECTOR).forEach(attach);
  root.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('button');
    const el = btn?.closest(SCROLLER_SELECTOR);
    if (!el) return;
    attach(el);
    requestAnimationFrame(() => revealInScroller(el, btn));
  });
}

// ---------- Responsive tables ----------
// Copies each column's heading onto its cells (data-label) so CSS can lay rows out as cards on
// small screens (docs/design-rules.md §6, Tables). Re-labels whenever a tbody is re-rendered.
export function labelTableCells(table) {
  const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.replace(/\s+/g, ' ').trim());
  table.querySelectorAll('tbody tr').forEach((tr) => {
    [...tr.children].forEach((td, i) => {
      if (td.hasAttribute('colspan')) return;
      if (heads[i]) td.dataset.label = heads[i];
    });
  });
}

export function initResponsiveTables(root = document, selector = '.anomalies-table') {
  const tables = [...root.querySelectorAll(selector)];
  const mo = typeof MutationObserver === 'function'
    ? new MutationObserver((records) => {
      const seen = new Set(records.map((r) => r.target.closest('table')).filter(Boolean));
      seen.forEach(labelTableCells);
    })
    : null;
  tables.forEach((t) => {
    labelTableCells(t);
    t.querySelectorAll('tbody').forEach((tb) => mo?.observe(tb, { childList: true }));
  });
}

// TICK-P11-02 (P4): charts.js is a classic script that defines window.Charts.
// It is loaded on first use instead of on every page load. The path is relative
// to the document; build-dist rewrites the literal to the hashed file name.
let chartsPromise = null;
export function loadCharts() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.Charts) return Promise.resolve(window.Charts);
  if (!chartsPromise) {
    chartsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './js/charts.js';
      s.async = true;
      s.onload = () => (window.Charts ? resolve(window.Charts) : reject(new Error('Charts missing')));
      s.onerror = () => {
        chartsPromise = null;
        reject(new Error('Could not load charts'));
      };
      document.head.appendChild(s);
    });
  }
  return chartsPromise;
}

// Draw with the chart library once it is ready. Draws straight away when loaded.
export function withCharts(draw) {
  if (typeof window !== 'undefined' && window.Charts) {
    draw(window.Charts);
    return Promise.resolve();
  }
  return loadCharts().then(draw, (err) => console.warn(err.message));
}

// ---------- Shimmer placeholders (TICK-P11-06 D4) ----------
// Grey bars that stand in for content while it loads. Screen readers hear the label only.
export function skeletonHtml(lines = 3, label = 'Loading') {
  const n = Math.max(1, Math.min(12, lines | 0));
  const bars = '<span class="skel-line"></span>'.repeat(n);
  return `<div class="skel" role="status"><span class="sr-only">${escapeHtml(label)}…</span><span class="skel-lines" aria-hidden="true">${bars}</span></div>`;
}

// ---------- Saving bars (TICK-P11-05 U9) ----------
// A short bar under a saving, its length the % saved, in steps of 10 (classes, no inline styles).
export function savingBarHtml(pct) {
  if (!Number.isFinite(pct)) return '';
  const step = Math.max(1, Math.min(10, Math.round(pct / 10)));
  return `<span class="saving-bar" aria-hidden="true"><span class="saving-bar-fill sb-${step}"></span></span>`;
}

const DATA_ATTR_RE = /^data-[a-z0-9-]+$/;

/**
 * TICK-P11-07 (D6): one look for every empty state. `text` is one short line; `action` adds a
 * button, e.g. { label: 'Reset filters', attr: 'data-fares-reset' }. Attribute names only, no values.
 */
export function emptyStateHtml(text, { action = null, tone = 'empty' } = {}) {
  const safeTone = tone === 'error' ? 'error' : 'empty';
  const role = safeTone === 'error' ? 'alert' : 'status';
  let btn = '';
  if (action) {
    if (typeof action.attr !== 'string' || !DATA_ATTR_RE.test(action.attr)) {
      throw new TypeError(`Invalid emptyStateHtml action attribute: ${String(action.attr)}`);
    }
    btn = `<button type="button" class="btn compact empty-state-action" ${action.attr}>${escapeHtml(action.label)}</button>`;
  }
  return `<div class="empty-state is-${safeTone}" role="${role}"><span class="empty-state-icon" aria-hidden="true"></span><p class="empty-state-text">${escapeHtml(text)}</p>${btn}</div>`;
}

/** D6: a load failure, with a Retry button (reloads the app, which also picks up a newer version). */
export function errorStateHtml(text, { action = { label: 'Retry', attr: 'data-reload-app' } } = {}) {
  return emptyStateHtml(text, { action, tone: 'error' });
}

// ---- Mobile navigation drawer, shared by every page (TICK-P11-07 U13) ----

/** Open or close the sidebar drawer on small screens, moving focus in and back out. */
export function toggleMobileNav(open) {
  const sb = document.getElementById('app-sidebar');
  const bd = document.getElementById('sidebar-backdrop');
  const btn = document.getElementById('menu-open');
  const canvas = document.querySelector('.canvas');
  const mobileBar = document.querySelector('header.mobile-bar');
  const wasOpen = sb ? sb.classList.contains('open') : false;
  if (sb) sb.classList.toggle('open', open);
  if (bd) bd.classList.toggle('open', open);
  if (btn) btn.setAttribute('aria-expanded', String(open));
  if (canvas) canvas.inert = Boolean(open);
  if (mobileBar) mobileBar.inert = Boolean(open);
  if (open && !wasOpen) {
    const target = document.getElementById('menu-close') || sb?.querySelector('.nav-item');
    if (target && typeof target.focus === 'function') target.focus();
  } else if (!open && wasOpen) {
    if (btn && typeof btn.focus === 'function') btn.focus();
  }
}

/** Wire the menu button, Close, the backdrop and Esc. */
export function bindMobileNav() {
  const sb = document.getElementById('app-sidebar');
  if (!sb) return;
  document.getElementById('menu-open')?.addEventListener('click', () => toggleMobileNav(!sb.classList.contains('open')));
  document.getElementById('menu-close')?.addEventListener('click', () => toggleMobileNav(false));
  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => toggleMobileNav(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sb.classList.contains('open')) toggleMobileNav(false);
  });
}
