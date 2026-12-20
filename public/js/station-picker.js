// station-picker.js - shared accessible search-first station combobox (TICK-P11-07 D1, TICK-P13-09).
// Lazy-loads tfl-lookup.js & line-colours.js only in unified mode (keeps why-this-price.html lean).
import { escapeHtml, skeletonHtml } from './ui-utils.js';

export const DEFAULT_LIMIT = 12;
export const MAX_QUERY_LENGTH = 80;
export const MAX_RECENT_ITEMS = 3;
export const POPULAR_HUBS_COUNT = 4;

const MAX_DOTS = 3;
const RECENT_KEY = 'tt-recent-searches';
const CTRL_RE = /[\u0000-\u001f\u007f]/g;
const NR_RE = /^(?:WCML|ECML|MML|BML|SWML|PDL|WRL|GWML|GEML|SEML|HS1|National Rail|Thameslink)$/i;
const LO_RE = /^(?:Lioness|Mildmay|Windrush|Weaver|Suffragette|Liberty)$/i;
const SEARCH_ICO = '<svg class="ico-search" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L13.5 13.5"/></svg>';
const CLOSE_ICO = '<svg class="ico-close" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" hidden><path d="M4 4l8 8M12 4l-8 8"/></svg>';
const SF_LABELS = { full: 'Step-free', partial: 'Partial step-free', none: 'Not step-free' };

let seq = 0, tflProm = null, tflMod = null, lcProm = null, cachedDot = null;

// Matches tfl-lookup.js foldStationQuery() when tfl-lookup.js isn't loaded (why-this-price.html).
const foldLocal = (s) => (typeof s === 'string' ? s.slice(0, MAX_QUERY_LENGTH) : '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[\u2018\u2019'`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const cleanRaw = (s) => (typeof s === 'string' ? s.replace(CTRL_RE, '').slice(0, MAX_QUERY_LENGTH) : '');
const fold = (s) => (tflMod?.foldStationQuery ? tflMod.foldStationQuery(cleanRaw(s)) : foldLocal(s));
export const normalizePickerQuery = (s) => cleanRaw(s).trim();

const loadTfl = () => tflMod || (tflProm ||= import('./tfl-lookup.js').then((m) => (tflMod = m)).catch((e) => { tflProm = null; throw e; }));
const loadDots = () => cachedDot || (lcProm ||= import('./line-colours.js').then((m) => (cachedDot = m.lineDotHtml || null)).catch(() => (lcProm = null)));

export function rankStationOptions(options, query, limit = DEFAULT_LIMIT) {
  const q = fold(query);
  if (!q || !Array.isArray(options)) return [];
  const cap = Number.isFinite(limit) && limit >= 0 ? Math.trunc(limit) : DEFAULT_LIMIT;
  const out = [];
  options.forEach((o, i) => {
    if (!o?.value || o.disabled) return;
    const lbl = fold(o.label);
    const code = /^[a-z]{3}$/.test(q) && (fold(o.value) === q || lbl.startsWith(`${q} `) || lbl.endsWith(` ${q}`));
    const score = code ? 0 : lbl.startsWith(q) ? 1 : ` ${lbl}`.includes(` ${q}`) ? 2 : lbl.includes(q) ? 3 : -1;
    if (score >= 0) out.push({ o, score, i });
  });
  return out.sort((a, b) => a.score - b.score || a.i - b.i).slice(0, cap).map((s) => s.o);
}

export const formatStepFreeStatus = (sf) => (Object.hasOwn(SF_LABELS, sf) ? SF_LABELS[sf] : 'Step-free not confirmed');

export function formatZonePill(item) {
  const z = typeof item?.zone === 'string' ? item.zone.trim() : '';
  if (!z) return typeof item?.badge === 'string' ? item.badge.trim() : '';
  if (/outside/i.test(z)) return 'Outside';
  const m = /^(\d+)\/Trams\s+fare\s+zone$/i.exec(z);
  return m ? `Z${m[1]} · Tram` : /tram/i.test(z) ? 'Tram' : `Z${z}`;
}

const lineMode = (l) => (/^dlr$/i.test(l) ? 'DLR' : /elizabeth/i.test(l) ? 'EL' : LO_RE.test(l) ? 'LO' : NR_RE.test(l) ? 'NR' : 'LU');

export function renderLineDotsHtml(lines, { lineDotHtmlFn = cachedDot } = {}) {
  if (typeof lineDotHtmlFn !== 'function' || !Array.isArray(lines)) return '';
  const uniq = [...new Set(lines.map((l) => String(l || '').trim()).filter(Boolean))].slice(0, MAX_DOTS);
  return uniq.length ? `<span class="sp-dots" aria-hidden="true">${uniq.map((l) => lineDotHtmlFn(l, lineMode(l), { label: l, escapeHtml })).join('')}</span>` : '';
}

const isSel = (it) => Boolean(it && !it.disabled && ('calcStation' in it ? it.calcStation : it.value));
const optVal = (it) => ('calcStation' in it ? it.calcStation || '' : it.value || '');
const optTfl = (it) => it?.tflName || (it?.calcStation && it.name && it.calcStation !== it.name) || (it?.id && !/^(?:MAIN|ZONE):/.test(it.id) && it.name) ? String(it.tflName || it.name) : '';

function metaText(it, qual) {
  const p = [], lines = Array.isArray(it?.lines) ? it.lines.filter(Boolean) : [];
  const isNr = Boolean(it?.calcStation && String(it.calcStation).startsWith('NR:'));
  if (qual) {
    const extra = lines.filter((l) => !qual.toLowerCase().includes(l.toLowerCase()));
    if (extra.length) p.push(extra.join(' · '));
    if (isNr && !/national rail/i.test(`${qual} ${extra.join(' ')}`)) p.push('National Rail');
  } else if (lines.length) p.push(lines.slice(0, MAX_DOTS).join(' · '));
  else if (it?.group) p.push(String(it.group).trim());
  if ('calcStation' in it && !it.calcStation) p.push('Outside Z1–6');
  return p.join(' · ');
}

export function renderPickerOptionHtml(it, { idPrefix = 'sp', index = 0, active = false, lineDotHtmlFn = cachedDot } = {}) {
  const ok = isSel(it), act = active && ok, qual = String(it?.qualifier || '').trim(), crs = String(it?.crs || '').trim();
  const id = String(it?.id || '').trim(), tfl = ok ? optTfl(it) : '', pill = formatZonePill(it);
  const dots = renderLineDotsHtml(it?.lines, { lineDotHtmlFn }), meta = metaText(it, qual);
  const sf = it?.stepFree ? formatStepFreeStatus(it.stepFree) : '';
  const metaHtml = (!qual && dots) || meta || sf
    ? `<span class="sp-option-meta">${qual ? '' : dots}${meta ? `<span class="sp-meta-text">${escapeHtml(meta)}</span>` : ''}${sf ? `<span class="sp-stepfree">${escapeHtml(sf)}</span>` : ''}</span>` : '';
  const badges = `${it?.pinkReader === true ? '<span class="sp-pink-badge">Pink reader</span>' : ''}${pill ? `<span class="pill neutral sp-zone-pill">${escapeHtml(pill)}</span>` : ''}`;
  const data = ok ? ` data-value="${escapeHtml(optVal(it))}"${id ? ` data-station-id="${escapeHtml(id)}"` : ''}${tfl ? ` data-tfl-name="${escapeHtml(tfl)}"` : ''}` : ' disabled aria-disabled="true"';
  return `<button type="button" id="${escapeHtml(`${idPrefix}-o${index}`)}" role="option" aria-selected="${act}" class="quick-zone-item sp-option${act ? ' is-active' : ''}"${data}><span class="sp-option-main"><span class="sp-option-title"><span class="quick-zone-name">${escapeHtml(it?.name || it?.label || '')}</span>${qual ? `<span class="sp-qual">${dots}${escapeHtml(qual)}</span>` : ''}${crs ? `<span class="crs-tag sp-crs">${escapeHtml(crs)}</span>` : ''}</span>${metaHtml}</span>${badges ? `<span class="sp-option-badges">${badges}</span>` : ''}</button>`;
}

export function renderPickerFooterHtml({ shown = 0, total = 0, hasMore = false } = {}) {
  const s = Math.max(0, Math.trunc(+shown || 0)), t = Math.max(s, Math.trunc(+total || 0));
  return !hasMore && s >= t ? '' : `<div class="sp-footer"><span class="sp-count">Showing ${s} of ${t} — keep typing to narrow</span><button type="button" class="btn compact sp-more" data-sp-more="1">Show more</button></div>`;
}

export function renderZeroQueryGroupsHtml({ recents = [], popular = [], idPrefix = 'sp', activeIndex = 0, lineDotHtmlFn = cachedDot } = {}) {
  const secs = [], items = [];
  for (const [label, key, list, cap] of [['Recent stations', 'recent', recents, MAX_RECENT_ITEMS], ['Popular hubs', 'popular', popular, POPULAR_HUBS_COUNT]]) {
    if (!Array.isArray(list) || !list.length) continue;
    const lid = `${idPrefix}-g-${key}`;
    const rows = list.slice(0, cap).map((it) => {
      const h = renderPickerOptionHtml(it, { idPrefix, index: items.length, active: items.length === activeIndex, lineDotHtmlFn });
      items.push(it); return h;
    }).join('');
    secs.push(`<div role="group" aria-labelledby="${escapeHtml(lid)}"><div class="sp-group-label" id="${escapeHtml(lid)}">${label}</div>${rows}</div>`);
  }
  return { html: secs.join(''), items };
}

export function stepOptionIndex(items, cur, key) {
  const ok = [];
  if (Array.isArray(items)) items.forEach((el, i) => { if (!el?.disabled && el?.getAttribute?.('aria-disabled') !== 'true') ok.push(i); });
  if (!ok.length) return -1;
  if (key === 'Home') return ok[0];
  if (key === 'End') return ok.at(-1);
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return cur;
  const p = ok.indexOf(cur);
  return p < 0 ? (key === 'ArrowDown' ? ok[0] : ok.at(-1)) : ok[(p + (key === 'ArrowDown' ? 1 : -1) + ok.length) % ok.length];
}

export function buildLiveAnnouncement({ loading, zeroQuery, recentsCount = 0, popularCount = 0, total = 0, shown = 0, hasMore } = {}) {
  if (loading) return 'Loading stations.';
  if (zeroQuery) {
    const p = [recentsCount > 0 && `${recentsCount} recent`, popularCount > 0 && `${popularCount} popular`].filter(Boolean);
    return p.length ? `Showing ${p.join(' and ')} stations.` : 'Type a station name, code, or postcode.';
  }
  return total === 0 ? 'No matching station found.' : hasMore ? `Showing ${shown} of ${total} stations. Keep typing to narrow.` : `${total} station${total === 1 ? '' : 's'} found.`;
}

const cleanStored = (v) => (typeof v === 'string' && v.length <= MAX_QUERY_LENGTH && !CTRL_RE.test(v) ? v.trim() || null : null);

export function readRecentStationItems({ storage = null, tflLookup = null, max = MAX_RECENT_ITEMS } = {}) {
  let list;
  try { list = JSON.parse((storage ?? (typeof localStorage !== 'undefined' ? localStorage : null))?.getItem?.(RECENT_KEY) || 'null'); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const lu = tflLookup || tflMod, loaded = Boolean(lu?.isTflZonesLoaded?.()), seen = new Set(), out = [];
  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    for (const [bK, tK, lK] of [['from', 'fromTflName', 'fromLabel'], ['to', 'toTflName', 'toLabel']]) {
      if (out.length >= max) return out;
      const base = cleanStored(e[bK]), tfl = cleanStored(e[tK]), lbl = cleanStored(e[lK]);
      if (!base) continue;
      let it = null;
      if (loaded && tfl && lu.validateTflName) {
        const vn = lu.validateTflName(tfl); if (!vn) continue;
        const hits = lu.getTflStationsByName?.(vn) || [], h = hits[0];
        if (h) it = { id: h.id || '', name: h.name, qualifier: hits.length === 1 ? (h.qualifier || '') : '', zone: h.zone || '', crs: h.crs || '', lines: h.lines || [], stepFree: h.stepFree || 'unknown', pinkReader: Boolean(h.pinkReader), calcStation: base, tflName: h.name };
      }
      if (!it) {
        const term = tfl || String(lbl || base).replace(/^[A-Z]{3}\s*·\s*/, '');
        if (loaded && lu.searchUnifiedStations) {
          it = lu.searchUnifiedStations(term, { limit: 3 }).find((m) => m.calcStation === base && (!tfl || m.name.toLowerCase() === tfl.toLowerCase()));
          if (!it) continue;
        } else it = { id: base, name: term, calcStation: base, tflName: tfl || '' };
      }
      const key = `${it.calcStation}\0${it.tflName || it.name}`.toLowerCase();
      if (!seen.has(key)) { seen.add(key); out.push(it); }
    }
  }
  return out;
}

const readOpts = (sel) => [...sel.options].map((o) => ({ value: o.value, label: o.textContent.trim(), group: o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement.label : '', disabled: o.disabled }));
const enabledVals = (sel) => new Set([...sel.options].filter((o) => !o.disabled && o.value).map((o) => o.value));
const dedupePop = (pop, rec, n) => {
  const names = new Set(rec.map((r) => String(r.name || r.label || '').toLowerCase()).filter(Boolean));
  return pop.filter((it) => !names.has(String(it.name || it.label || '').toLowerCase())).slice(0, n);
};

function bindController(els, opts = {}) {
  const { doc, id, name, wrap, select, input, btn, box, list, footer, live } = els;
  const unified = Boolean(opts.unified), openOnFocus = opts.openOnFocus ?? (unified && !select);
  const pageSize = Number.isFinite(opts.limit) && opts.limit > 0 ? Math.trunc(opts.limit) : DEFAULT_LIMIT;
  const retFocus = opts.returnFocusTarget || select || btn || input;
  let open = false, loading = false, failed = false, offset = 0, query = '', items = [], total = 0, hasMore = false, activeIdx = -1, map = new Map(), prefProm = null, dead = false, skipFocus = false;

  const optEls = () => [...list.querySelectorAll('[role="option"]')];
  const say = (m) => { if (live) live.textContent = m; };
  const setFoot = (h) => { footer.innerHTML = h; footer.hidden = !h; };
  const api = () => {
    const lu = opts.tflLookup || tflMod;
    return { lu, search: opts.search || lu?.searchUnifiedStations, getPopular: opts.getPopular || lu?.getPopularStationSuggestions, ensureLoaded: opts.ensureLoaded || lu?.ensureTflZonesLoaded, isLoaded: opts.isLoaded || lu?.isTflZonesLoaded, validateTflName: opts.validateTflName || lu?.validateTflName, dot: opts.lineDotHtml !== undefined ? opts.lineDotHtml : cachedDot };
  };
  const zReady = (a) => (typeof a.isLoaded === 'function' ? Boolean(a.isLoaded()) : typeof opts.search === 'function');
  const clearList = (html, msg) => { items = []; total = 0; hasMore = false; map = new Map(); activeIdx = -1; setFoot(''); input.removeAttribute('aria-activedescendant'); list.innerHTML = html; say(msg); };
  const showSkel = () => clearList(`<div class="sp-loading">${skeletonHtml(4, 'Loading stations')}</div>`, 'Loading stations.');

  function setActive(idx, scroll = false) {
    const all = optEls(); activeIdx = idx;
    all.forEach((el, i) => {
      const act = i === idx && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
      el.classList.toggle('is-active', act); el.setAttribute('aria-selected', String(act));
    });
    const el = all[idx];
    if (el && !el.disabled && el.getAttribute('aria-disabled') !== 'true') { input.setAttribute('aria-activedescendant', el.id); if (scroll) el.scrollIntoView?.({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  }

  function ensureReady() {
    if (!unified || dead) return Promise.resolve(false);
    const a = api(), needMod = !a.search && !opts.search, needDot = !a.dot && !('lineDotHtml' in opts), zOk = zReady(a);
    if (!needMod && zOk && !needDot) return (loading = false, Promise.resolve(true));
    if (prefProm) return prefProm;
    loading = !zOk || needMod;
    return (prefProm = (async () => {
      try {
        await Promise.all([needMod && loadTfl(), needDot && loadDots()].filter(Boolean));
        const a2 = api();
        if (a2.ensureLoaded && !zReady(a2)) await a2.ensureLoaded();
        failed = false; return true;
      } catch { failed = true; return false; }
      finally { loading = false; prefProm = null; if (open && !dead) render(false); }
    })());
  }

  function drawRows(rows, act, dot, tail = '') {
    map = new Map();
    list.innerHTML = rows.map((it, i) => (map.set(`${id}-o${i}`, it), renderPickerOptionHtml(it, { idPrefix: id, index: i, active: i === act, lineDotHtmlFn: dot }))).join('') + tail;
    setActive(act);
  }

  function render(reset = true, append = false) {
    if (dead) return;
    const raw = input.value, bounded = cleanRaw(raw);
    if (raw !== bounded) input.value = bounded;
    const q = bounded.trim();
    if (q !== query) { query = q; reset = true; append = false; }
    if (reset) offset = 0;

    if (!unified) {
      setFoot(''); hasMore = false;
      const rows = q ? rankStationOptions(readOpts(select), q, pageSize) : readOpts(select).filter((o) => o.value && !o.disabled).slice(0, POPULAR_HUBS_COUNT);
      if (!rows.length) return clearList(`<div class="quick-zone-empty">${q ? `No station matches "${escapeHtml(q)}".` : 'Type a station name or its 3-letter code.'}</div>`, q ? 'No matching station found.' : 'Type a station name or its 3-letter code.');
      items = rows; total = rows.length; drawRows(rows, 0, null);
      return say(buildLiveAnnouncement(q ? { shown: rows.length, total: rows.length } : { zeroQuery: true, popularCount: rows.length }));
    }

    const a = api(), hasS = typeof a.search === 'function', wait = loading || (!hasS && !failed) || (!zReady(a) && !failed);
    const tail = wait ? `<div class="sp-loading-more">${skeletonHtml(2, 'Loading more London stations')}</div>` : '';
    if (!q) {
      setFoot(''); hasMore = false;
      const rec = (typeof opts.recents === 'function' ? opts.recents({ tflLookup: a.lu, storage: opts.storage }) : Array.isArray(opts.recents) ? opts.recents : hasS ? readRecentStationItems({ storage: opts.storage, tflLookup: a.lu }) : []).slice(0, MAX_RECENT_ITEMS);
      const pop = a.getPopular ? dedupePop(a.getPopular(POPULAR_HUBS_COUNT + rec.length), rec, POPULAR_HUBS_COUNT) : [];
      if (!rec.length && !pop.length) return wait ? showSkel() : clearList('<div class="quick-zone-empty">Type a station name, code, or postcode.</div>', 'Type a station name, code, or postcode.');
      const zq = renderZeroQueryGroupsHtml({ recents: rec, popular: pop, idPrefix: id, activeIndex: 0, lineDotHtmlFn: a.dot });
      items = zq.items; total = items.length; map = new Map(); items.forEach((it, i) => map.set(`${id}-o${i}`, it));
      list.innerHTML = zq.html + tail; setActive(items.findIndex(isSel));
      return say(buildLiveAnnouncement({ zeroQuery: true, recentsCount: rec.length, popularCount: pop.length }));
    }
    if (!hasS) return wait ? showSkel() : clearList('<div class="quick-zone-empty">Station search is unavailable right now.</div>', 'Station search is unavailable right now.');
    const off = append ? offset : 0, r = a.search(q, { limit: pageSize, offset: off });
    const rows = Array.isArray(r) ? r : r?.results || [], tot = Number.isFinite(r?.total) ? r.total : rows.length;
    if (!rows.length && !append) return wait ? showSkel() : clearList(`<div class="quick-zone-empty">No matching station found for "${escapeHtml(q)}".</div>`, 'No matching station found.');
    items = append ? [...items, ...rows] : rows; total = tot; offset = off + rows.length; hasMore = offset < total;
    drawRows(items, append && activeIdx >= 0 ? activeIdx : items.findIndex(isSel), a.dot, tail);
    setFoot(renderPickerFooterHtml({ shown: items.length, total, hasMore }));
    say(buildLiveAnnouncement({ shown: items.length, total, hasMore }));
  }

  function setOpen(next, focusBack = false, clear = true) {
    if (dead) return;
    open = Boolean(next);
    if (select) select.hidden = open;
    input.hidden = openOnFocus ? false : !open; box.hidden = !open;
    if (btn) {
      const icoS = btn.querySelector?.('.ico-search'), icoC = btn.querySelector?.('.ico-close');
      if (icoS) icoS.hidden = open; if (icoC) icoC.hidden = !open;
      btn.setAttribute('aria-pressed', String(open)); btn.setAttribute('aria-label', `${open ? 'Close search' : 'Search'}: ${name}`);
    }
    input.setAttribute('aria-expanded', String(open));
    const lbl = select?.id && doc?.querySelector?.(`label[for="${select.id}"], label[data-picker-for="${select.id}"]`);
    if (lbl) { lbl.dataset.pickerFor = select.id; lbl.htmlFor = open ? input.id : select.id; }
    if (open) {
      if (typeof window !== 'undefined' && wrap.getBoundingClientRect) {
        const rect = wrap.getBoundingClientRect();
        box.classList?.toggle?.('is-align-right', rect.left + 340 > window.innerWidth - 12);
      }
      if (clear) { input.value = ''; query = ''; } offset = 0; if (unified) void ensureReady(); render(true); if (clear) input.focus?.();
    }
    else { input.removeAttribute('aria-activedescendant'); if (focusBack && retFocus?.focus && doc?.activeElement !== retFocus) { if (retFocus === input) skipFocus = true; retFocus.focus(); } }
  }

  function pickEl(el) {
    const it = el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' ? map.get(el.id) : null;
    if (!it || !isSel(it)) return;
    const val = optVal(it), tfl = unified ? optTfl(it) : '';
    if (unified) {
      const a = api();
      if (tfl && a.isLoaded?.() && a.validateTflName && !/^(?:MAIN|ZONE):/.test(it.id || '') && !a.validateTflName(tfl)) return;
      setOpen(false, true, false);
      if (openOnFocus) { input.value = it.name || it.label || ''; query = input.value.trim(); }
      if (select) {
        if (it.id) select.dataset.stationId = it.id; else delete select.dataset.stationId;
        if (tfl) select.dataset.tflName = tfl; else delete select.dataset.tflName;
      }
    } else {
      if (!val || !select || !enabledVals(select).has(val)) return;
      setOpen(false, true);
    }
    if (select && val && enabledVals(select).has(val) && select.value !== val) { select.value = val; select.dispatchEvent(new Event('change', { bubbles: true })); }
    opts.onSelect?.(unified ? { ...it, tflName: tfl || null, value: val } : it);
  }

  const loadMore = () => { if (unified && hasMore && !loading) { render(false, true); input.focus?.(); } };
  const onBtn = () => !select?.disabled && setOpen(!open, true);
  const onIn = () => (openOnFocus && !open ? setOpen(true, false, false) : render(true));
  const onWarm = () => unified && void ensureReady();
  const onFocus = () => {
    onWarm();
    if (skipFocus) { skipFocus = false; return; }
    if (openOnFocus && input.value) input.select?.();
    if (openOnFocus && !open) setOpen(true, false, false);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { if (open) { e.preventDefault(); setOpen(false, true); } }
    else if (/^(?:ArrowDown|ArrowUp|Home|End)$/.test(e.key)) {
      if (openOnFocus && !open) { e.preventDefault(); return setOpen(true, false, false); }
      const all = optEls(); if (!all.length) return;
      e.preventDefault();
      const next = stepOptionIndex(all, all.findIndex((el) => el.classList.contains('is-active')), e.key);
      if (next >= 0) setActive(next, true);
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      const all = optEls();
      pickEl(all.find((el) => el.classList.contains('is-active')) || all.find((el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true'));
    }
  };
  const onList = (e) => pickEl(e.target?.closest?.('[role="option"]'));
  const onFoot = (e) => e.target?.closest?.('[data-sp-more]') && loadMore();
  const onDoc = (e) => open && !wrap.contains(e.target) && setOpen(false);

  if (btn) { btn.addEventListener('click', onBtn); if (unified) { btn.addEventListener('pointerenter', onWarm, { once: true }); btn.addEventListener('focus', onWarm, { once: true }); } }
  if (unified) wrap.addEventListener('pointerenter', onWarm, { once: true });
  let obs = null;
  if (select) {
    const sync = () => { if (btn) btn.disabled = select.disabled; if (select.disabled && open) setOpen(false); };
    sync(); if (typeof MutationObserver !== 'undefined') (obs = new MutationObserver(sync)).observe(select, { attributes: true, attributeFilter: ['disabled'] });
  }
  input.addEventListener('focus', onFocus); input.addEventListener('input', onIn); input.addEventListener('keydown', onKey);
  list.addEventListener('click', onList); footer.addEventListener('click', onFoot); doc.addEventListener('click', onDoc);
  if (unified && opts.prefetchOnIdle) (typeof requestIdleCallback === 'function' ? requestIdleCallback(onWarm, { timeout: 2500 }) : setTimeout(onWarm, 400));

  return {
    wrap, input, button: btn, box, list, loadMore,
    open: () => setOpen(true), close: (f = false) => setOpen(false, f),
    prefetch: () => (unified ? ensureReady() : Promise.resolve(true)), render: () => render(false),
    setQuery: (q) => { input.value = cleanRaw(q); render(true); },
    getState: () => ({ open, loading, loadFailed: failed, query, activeIndex: activeIdx, shown: items.length, total, hasMore }),
    destroy: () => {
      dead = true; obs?.disconnect();
      btn?.removeEventListener('click', onBtn); btn?.removeEventListener('pointerenter', onWarm); btn?.removeEventListener('focus', onWarm);
      wrap.removeEventListener('pointerenter', onWarm); input.removeEventListener('focus', onFocus); input.removeEventListener('input', onIn);
      input.removeEventListener('keydown', onKey); list.removeEventListener('click', onList); footer.removeEventListener('click', onFoot); doc.removeEventListener('click', onDoc);
    },
  };
}

function makeShell(doc, id, name, unified, placeholder) {
  const wrap = doc.createElement('div'); wrap.className = unified ? 'station-picker station-picker-unified' : 'station-picker';
  const row = doc.createElement('div'); row.className = 'station-picker-row'; wrap.append(row);
  const box = doc.createElement('div'); box.className = 'quick-zone-box sp-box'; box.hidden = true;
  box.innerHTML = `<div class="quick-zone-results sp-results" id="${id}-list" role="listbox" aria-label="${escapeHtml(name)} results"></div><div class="sp-footer-slot" hidden></div>`;
  const live = doc.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); live.setAttribute('aria-atomic', 'true');
  const input = doc.createElement('input');
  Object.assign(input, { id: `${id}-q`, type: 'search', className: 'input', placeholder: placeholder || (unified ? 'Search station, code, or postcode…' : 'Type a station name or code…'), autocomplete: 'off', maxLength: MAX_QUERY_LENGTH, hidden: true });
  Object.entries({ role: 'combobox', 'aria-label': `Search: ${name}`, 'aria-expanded': 'false', 'aria-autocomplete': 'list', 'aria-controls': `${id}-list` }).forEach(([k, v]) => input.setAttribute(k, v));
  return { wrap, row, box, list: box.firstElementChild, footer: box.lastElementChild, live, input };
}

export function enhanceStationSelect(select, options = {}) {
  if (!select || select.dataset.pickerReady === '1') return null;
  select.dataset.pickerReady = '1';
  const doc = select.ownerDocument, id = `sp-${++seq}`, unified = options.unified ?? select.dataset.stationPicker === 'unified';
  const name = select.getAttribute('aria-label') || doc.querySelector(`label[for="${select.id}"]`)?.textContent.trim() || 'station';
  const sh = makeShell(doc, id, name, unified, options.placeholder);
  const moved = [...select.classList].filter((c) => c !== 'input');
  moved.forEach((c) => sh.wrap.classList.add(c)); select.classList.remove(...moved);
  select.before(sh.wrap); sh.row.append(select); select.after(sh.input);
  const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'btn icon-btn'; btn.title = 'Search stations';
  btn.setAttribute('aria-label', `Search: ${name}`); btn.setAttribute('aria-pressed', 'false'); btn.innerHTML = SEARCH_ICO + CLOSE_ICO;
  sh.row.append(btn); sh.wrap.append(sh.box); sh.wrap.append(sh.live);
  return bindController({ doc, id, name, select, btn, ...sh }, { ...options, unified });
}

export function mountUnifiedStationPicker(container, options = {}) {
  if (!container) return null;
  const doc = container.ownerDocument || document, id = `sp-${++seq}`, name = options.label || 'station';
  const sh = makeShell(doc, id, name, true, options.placeholder);
  sh.input.hidden = false; sh.row.append(sh.input); sh.wrap.append(sh.box); sh.wrap.append(sh.live); container.append(sh.wrap);
  return bindController({ doc, id, name, select: options.select || null, btn: options.button || null, ...sh }, { ...options, unified: true });
}

export const createStationPicker = (target, options = {}) => (target?.tagName === 'SELECT' ? enhanceStationSelect(target, options) : mountUnifiedStationPicker(target, options));
export const initStationPickers = (root = document) => root.querySelectorAll('select[data-station-picker]').forEach((s) => enhanceStationSelect(s));
