// station-picker.js - one type-ahead station search for every station dropdown (TICK-P11-07 D1).
//
// Progressive enhancement: the <select> stays the source of truth. A search button beside it
// opens a combobox that filters the select's own options; picking one sets select.value and fires
// a bubbling "change", so existing handlers keep working. The calculator's From and To use the
// same look and keys with a wider search (Tube stations and postcodes) in view-calculator.js.

import { escapeHtml } from './ui-utils.js';

const MAX_RESULTS = 8;
let seq = 0;

const fold = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Rank `options` ({value, label, group}) against `query`. Exact CRS code first, then labels that
 * start with the query, then labels with a word starting with it, then anywhere. Empty values
 * (placeholders like "Add a station") never match.
 */
export function rankStationOptions(options, query, limit = MAX_RESULTS) {
  const q = fold(query);
  if (!q) return [];
  const scored = [];
  options.forEach((o, i) => {
    if (!o || !o.value || o.disabled) return;
    const label = fold(o.label);
    const code = /^[a-z]{3}$/.test(q) && (fold(o.value) === q || label.startsWith(`${q} `) || label.endsWith(` ${q}`));
    let score;
    if (code) score = 0;
    else if (label.startsWith(q)) score = 1;
    else if (` ${label}`.includes(` ${q}`)) score = 2;
    else if (label.includes(q)) score = 3;
    else return;
    scored.push({ o, score, i });
  });
  scored.sort((a, b) => a.score - b.score || a.i - b.i);
  return scored.slice(0, limit).map((s) => s.o);
}

function readOptions(select) {
  return [...select.options].map((opt) => ({
    value: opt.value,
    label: opt.textContent.trim(),
    group: opt.parentElement?.tagName === 'OPTGROUP' ? opt.parentElement.label : '',
    disabled: opt.disabled,
  }));
}

const SEARCH_ICON =
  '<svg class="ico-search" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L13.5 13.5"/></svg>';
const CLOSE_ICON =
  '<svg class="ico-close" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" hidden><path d="M4 4l8 8M12 4l-8 8"/></svg>';

/** Add type-ahead search to one station <select>. Safe to call twice. */
export function enhanceStationSelect(select) {
  if (!select || select.dataset.pickerReady === '1') return null;
  select.dataset.pickerReady = '1';
  const doc = select.ownerDocument;
  const id = `sp-${++seq}`;
  const name = select.getAttribute('aria-label') || doc.querySelector(`label[for="${select.id}"]`)?.textContent.trim() || 'station';

  const wrap = doc.createElement('div');
  wrap.className = 'station-picker';
  for (const cls of [...select.classList].filter((c) => c !== 'input')) wrap.classList.add(cls);
  select.classList.remove(...[...select.classList].filter((c) => c !== 'input'));
  select.before(wrap);

  const row = doc.createElement('div');
  row.className = 'station-picker-row';
  wrap.append(row);
  row.append(select);

  const input = doc.createElement('input');
  Object.assign(input, { id: `${id}-q`, type: 'search', className: 'input', placeholder: 'Type a station name or code…', autocomplete: 'off', hidden: true });
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-label', `Search: ${name}`);
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', `${id}-list`);
  select.after(input);

  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'btn icon-btn';
  btn.setAttribute('aria-label', `Search: ${name}`);
  btn.setAttribute('aria-pressed', 'false');
  btn.title = 'Search stations';
  btn.innerHTML = SEARCH_ICON + CLOSE_ICON;
  row.append(btn);

  const box = doc.createElement('div');
  box.className = 'quick-zone-box';
  box.hidden = true;
  box.innerHTML = `<div class="quick-zone-results" id="${id}-list" role="listbox" aria-label="${escapeHtml(name)} results"></div>`;
  wrap.append(box);
  const list = box.firstElementChild;

  const items = () => [...list.querySelectorAll('[role="option"]')];

  function render() {
    const q = input.value.trim();
    if (!q) {
      input.removeAttribute('aria-activedescendant');
      list.innerHTML = '<div class="quick-zone-empty">Type a station name or its 3-letter code.</div>';
      return;
    }
    const matches = rankStationOptions(readOptions(select), q);
    if (!matches.length) {
      input.removeAttribute('aria-activedescendant');
      list.innerHTML = `<div class="quick-zone-empty">No station matches "${escapeHtml(q)}".</div>`;
      return;
    }
    list.innerHTML = matches
      .map(
        (m, i) =>
          `<button type="button" id="${id}-o${i}" role="option" aria-selected="${i === 0}" class="quick-zone-item${i === 0 ? ' is-active' : ''}" data-value="${escapeHtml(m.value)}"><span><span class="quick-zone-name">${escapeHtml(m.label)}</span>${m.group ? `<span class="quick-zone-meta">${escapeHtml(m.group)}</span>` : ''}</span></button>`
      )
      .join('');
    input.setAttribute('aria-activedescendant', `${id}-o0`);
  }

  function setOpen(open, returnFocus = false) {
    select.hidden = open;
    input.hidden = !open;
    box.hidden = !open;
    btn.querySelector('.ico-search').hidden = open;
    btn.querySelector('.ico-close').hidden = !open;
    btn.setAttribute('aria-pressed', String(open));
    btn.setAttribute('aria-label', open ? `Close search: ${name}` : `Search: ${name}`);
    input.setAttribute('aria-expanded', String(open));
    const label = select.id ? doc.querySelector(`label[for="${select.id}"], label[data-picker-for="${select.id}"]`) : null;
    if (label) {
      label.dataset.pickerFor = select.id;
      label.htmlFor = open ? input.id : select.id;
    }
    if (open) {
      input.value = '';
      render();
      input.focus();
    } else {
      input.removeAttribute('aria-activedescendant');
      if (returnFocus) select.focus();
    }
  }

  function pick(value) {
    if (value == null) return;
    setOpen(false, true);
    if (select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  btn.addEventListener('click', () => {
    if (select.disabled) return;
    setOpen(btn.getAttribute('aria-pressed') !== 'true', true);
  });
  // A select that gets disabled (e.g. the origin limit is reached) disables its search too
  const syncDisabled = () => {
    btn.disabled = select.disabled;
    if (select.disabled && btn.getAttribute('aria-pressed') === 'true') setOpen(false);
  };
  syncDisabled();
  if (typeof MutationObserver !== 'undefined') new MutationObserver(syncDisabled).observe(select, { attributes: true, attributeFilter: ['disabled'] });
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    const all = items();
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false, true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!all.length) return;
      e.preventDefault();
      const cur = all.findIndex((el) => el.classList.contains('is-active'));
      const next = (cur + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
      all.forEach((el, i) => {
        el.classList.toggle('is-active', i === next);
        el.setAttribute('aria-selected', String(i === next));
      });
      input.setAttribute('aria-activedescendant', all[next].id);
      all[next].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const active = all.find((el) => el.classList.contains('is-active')) || all[0];
      if (active) pick(active.dataset.value);
    }
  });
  list.addEventListener('click', (e) => {
    const opt = e.target.closest('[role="option"]');
    if (opt) pick(opt.dataset.value);
  });
  doc.addEventListener('click', (e) => {
    if (btn.getAttribute('aria-pressed') === 'true' && !wrap.contains(e.target)) setOpen(false);
  });
  return { wrap, input, button: btn, open: () => setOpen(true), close: () => setOpen(false) };
}

/** Enhance every `select[data-station-picker]` under `root`. */
export function initStationPickers(root = document) {
  root.querySelectorAll('select[data-station-picker]').forEach((s) => enhanceStationSelect(s));
}
