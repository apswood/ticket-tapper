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
    .replace(/"/g, '&quot;');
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

  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const buttons = getButtons();
    const cur = buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    if (cur < 0) return;
    e.preventDefault();
    const next =
      e.key === 'ArrowRight'
        ? (cur + 1) % buttons.length
        : (cur - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
    onSelect(buttons[next]);
  });

  requestAnimationFrame(() => syncSegmentedThumb(container));
}

export function initSegmentedKeyboard(container) {
  if (!container) return;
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
    buttons[next].click();
  });
}
