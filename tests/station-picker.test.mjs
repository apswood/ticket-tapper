// TICK-P13-09: Unit tests for unified search-first station-picker.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  DEFAULT_LIMIT,
  MAX_QUERY_LENGTH,
  MAX_RECENT_ITEMS,
  POPULAR_HUBS_COUNT,
  buildLiveAnnouncement,
  enhanceStationSelect,
  formatStepFreeStatus,
  formatZonePill,
  initStationPickers,
  mountUnifiedStationPicker,
  normalizePickerQuery,
  rankStationOptions,
  readRecentStationItems,
  renderPickerFooterHtml,
  renderPickerOptionHtml,
  renderZeroQueryGroupsHtml,
  stepOptionIndex,
} from '../public/js/station-picker.js';
import { lineDotHtml } from '../public/js/line-colours.js';
import {
  ensureTflZonesLoaded,
  getPopularStationSuggestions,
  getTflStationsByName,
  isTflZonesLoaded,
  searchUnifiedStations,
  validateTflName,
} from '../public/js/tfl-lookup.js';

// Minimal DOM harness for controller tests (no browser required)
function makeFakeDom() {
  const docListeners = new Map();

  class FakeClassList {
    constructor(el) {
      this._el = el;
    }
    _set() {
      return new Set((this._el.className || '').split(/\s+/).filter(Boolean));
    }
    _save(set) {
      this._el.className = [...set].join(' ');
    }
    add(...cls) {
      const s = this._set();
      cls.forEach((c) => c && s.add(c));
      this._save(s);
    }
    remove(...cls) {
      const s = this._set();
      cls.forEach((c) => s.delete(c));
      this._save(s);
    }
    toggle(c, force) {
      const s = this._set();
      const on = force === undefined ? !s.has(c) : Boolean(force);
      if (on) s.add(c);
      else s.delete(c);
      this._save(s);
      return on;
    }
    contains(c) {
      return this._set().has(c);
    }
    [Symbol.iterator]() {
      return this._set()[Symbol.iterator]();
    }
  }

  function parseOptionEls(html, ownerDocument) {
    const out = [];
    const re = /<button\s+([^>]+)>[\s\S]*?<\/button>/g;
    let m;
    while ((m = re.exec(html))) {
      const attrsStr = m[1];
      const el = createElement('button');
      for (const a of attrsStr.matchAll(/([a-z0-9-]+)(?:="([^"]*)")?/gi)) {
        const k = a[1];
        const v = a[2] ?? '';
        if (k === 'disabled') el.disabled = true;
        else if (k === 'class') el.className = v;
        else if (k === 'id') el.id = v;
        else if (k.startsWith('data-')) {
          const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          el.dataset[camel] = v;
        }
        el.setAttribute(k, v);
      }
      el.ownerDocument = ownerDocument;
      out.push(el);
    }
    return out;
  }

  const doc = {
    activeElement: null,
    createElement(tag) {
      return createElement(tag);
    },
    querySelector(sel) {
      if (sel.startsWith('label[for="') && sel.includes('label[data-picker-for="')) {
        return null;
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = docListeners.get(type);
      if (!arr) return;
      docListeners.set(type, arr.filter((f) => f !== fn));
    },
    dispatchClick(target) {
      for (const fn of docListeners.get('click') || []) fn({ target });
    },
  };

  function createElement(tag) {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    let innerHtml = '';
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      name: '',
      type: '',
      className: '',
      value: '',
      placeholder: '',
      autocomplete: '',
      title: '',
      textContent: '',
      maxLength: -1,
      hidden: false,
      disabled: false,
      dataset: {},
      options: [],
      parentElement: null,
      parentNode: null,
      ownerDocument: doc,
      children,
      focusCalls: 0,
      dispatchedEvents: [],
      classList: null,
      get innerHTML() {
        return innerHtml;
      },
      set innerHTML(val) {
        innerHtml = String(val);
        children.length = 0;
        if (this.classList.contains('sp-box') || this.classList.contains('quick-zone-box')) {
          const listEl = createElement('div');
          listEl.className = 'quick-zone-results sp-results';
          listEl.setAttribute('role', 'listbox');
          const idMatch = /id="([^"]+-list)"/.exec(innerHtml);
          if (idMatch) listEl.id = idMatch[1];
          const footerEl = createElement('div');
          footerEl.className = 'sp-footer-slot';
          footerEl.hidden = true;
          this.append(listEl, footerEl);
        }
      },
      get firstElementChild() {
        return children[0] || null;
      },
      get lastElementChild() {
        return children[children.length - 1] || null;
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'id') this.id = String(v);
        if (k === 'class') this.className = String(v);
        if (k === 'disabled') this.disabled = true;
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      append(...nodes) {
        for (const n of nodes) {
          if (!n) continue;
          n.parentElement = this;
          n.parentNode = this;
          children.push(n);
        }
      },
      before(node) {
        node.parentElement = this.parentElement;
        node.parentNode = this.parentNode;
      },
      after(node) {
        node.parentElement = this.parentElement;
        node.parentNode = this.parentNode;
      },
      contains(target) {
        if (target === this) return true;
        return children.some((c) => c.contains?.(target));
      },
      querySelector(sel) {
        if (sel === '.ico-search' || sel === '.ico-close') {
          if (!el._icons) el._icons = { '.ico-search': createElement('svg'), '.ico-close': createElement('svg') };
          return el._icons[sel];
        }
        return children.find((c) => sel.startsWith('.') && c.classList.contains(sel.slice(1))) || null;
      },
      querySelectorAll(sel) {
        if (sel === '[role="option"]') {
          if (!el._optionCacheHtml || el._optionCacheHtml !== innerHtml) {
            el._optionCacheHtml = innerHtml;
            el._optionCache = parseOptionEls(innerHtml, doc);
          }
          return el._optionCache;
        }
        return [];
      },
      closest(sel) {
        if (sel === '[role="option"]' && attrs.get('role') === 'option') return this;
        if (sel === '[data-sp-more]' && attrs.has('data-sp-more')) return this;
        return null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (!arr) return;
        listeners.set(type, arr.filter((f) => f !== fn));
      },
      dispatchEvent(evt) {
        this.dispatchedEvents.push(evt);
        const arr = listeners.get(evt.type) || [];
        for (const fn of arr) fn(evt);
        return true;
      },
      trigger(type, extra = {}) {
        const evt = {
          type,
          target: this,
          defaultPrevented: false,
          preventDefault() {
            this.defaultPrevented = true;
          },
          ...extra,
        };
        return this.dispatchEvent(evt);
      },
      focus() {
        this.focusCalls++;
        doc.activeElement = this;
        this.trigger('focus');
      },
      scrollIntoView() {},
    };
    el.classList = new FakeClassList(el);
    return el;
  }

  return { doc, createElement };
}

test('source uses zero new RegExp from user queries and zero inline style="" attributes', () => {
  const src = fs.readFileSync(new URL('../public/js/station-picker.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /new RegExp\(/);
  assert.doesNotMatch(src, /\bstyle="/);
  assert.doesNotMatch(src, /from '\.\/tfl-lookup\.js'/);
  assert.doesNotMatch(src, /from '\.\/line-colours\.js'/);
});

test('normalizePickerQuery caps length at 80 and strips control chars', () => {
  assert.equal(MAX_QUERY_LENGTH, 80);
  const long = 'a'.repeat(120);
  assert.equal(normalizePickerQuery(long).length, 80);
  assert.equal(normalizePickerQuery("  King's\u0000 Cross\n  "), "King's Cross");
  assert.equal(normalizePickerQuery(null), '');
  assert.equal(normalizePickerQuery(123), '');
});

test('rankStationOptions handles apostrophe-free queries and dots', () => {
  const opts = [
    { value: '', label: 'Select station' },
    { value: 'KGX', label: "London King's Cross (KGX)" },
    { value: 'ECT', label: "Earl's Court" },
    { value: 'SPB', label: "Shepherd's Bush" },
    { value: 'STP', label: 'St. Pancras International (STP)' },
  ];
  assert.deepEqual(rankStationOptions(opts, 'kings cross').map((o) => o.value), ['KGX']);
  assert.deepEqual(rankStationOptions(opts, 'earls court').map((o) => o.value), ['ECT']);
  assert.deepEqual(rankStationOptions(opts, 'shepherds bush').map((o) => o.value), ['SPB']);
  assert.deepEqual(rankStationOptions(opts, 'st pancras').map((o) => o.value), ['STP']);
  assert.deepEqual(rankStationOptions(opts, 'kgx').map((o) => o.value), ['KGX']);
});

test('formatStepFreeStatus renders 4 honest neutral states without guessing', () => {
  assert.equal(formatStepFreeStatus('full'), 'Step-free');
  assert.equal(formatStepFreeStatus('partial'), 'Partial step-free');
  assert.equal(formatStepFreeStatus('none'), 'Not step-free');
  assert.equal(formatStepFreeStatus('unknown'), 'Step-free not confirmed');
  assert.equal(formatStepFreeStatus(''), 'Step-free not confirmed');
  assert.equal(formatStepFreeStatus(undefined), 'Step-free not confirmed');
});

test('formatZonePill formats Z1, Z2/3, Tram, Outside, and corridor fallback cleanly', () => {
  assert.equal(formatZonePill({ zone: '1' }), 'Z1');
  assert.equal(formatZonePill({ zone: '2/3' }), 'Z2/3');
  assert.equal(formatZonePill({ zone: '3/Trams fare zone' }), 'Z3 · Tram');
  assert.equal(formatZonePill({ zone: 'Trams fare zone' }), 'Tram');
  assert.equal(formatZonePill({ zone: 'Outside London Zones' }), 'Outside');
  assert.equal(formatZonePill({ zone: '', badge: 'ECML' }), 'ECML');
});

test('renderPickerOptionHtml escapes XSS payloads and renders pinkReader + honest stepFree', () => {
  const xssItem = {
    id: 'id"<script>',
    name: '<img src=x onerror=alert(1)>',
    qualifier: "Baker's & <svg onload=alert(2)>",
    zone: '2/3',
    crs: 'A"B',
    lines: ['Bakerloo'],
    stepFree: 'unknown',
    pinkReader: true,
    calcStation: 'TfL Zone 2/3',
  };
  const html = renderPickerOptionHtml(xssItem, { idPrefix: 'sp-1', index: 0, active: true, lineDotHtmlFn: lineDotHtml });
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('<svg'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('Baker&#39;s &amp; &lt;svg onload=alert(2)&gt;'));
  assert.ok(html.includes('data-station-id="id&quot;&lt;script&gt;"'));
  assert.ok(html.includes('data-tfl-name="&lt;img src=x onerror=alert(1)&gt;"'));
  assert.ok(html.includes('Pink reader'));
  assert.ok(html.includes('Z2/3'));
  assert.ok(html.includes('Step-free not confirmed'));
  assert.ok(html.includes('line-dot ln-bakerloo'));
  assert.doesNotMatch(html, /style="/);

  const noPinkHtml = renderPickerOptionHtml({ ...xssItem, pinkReader: false, stepFree: 'full' }, { lineDotHtmlFn: lineDotHtml });
  assert.ok(!noPinkHtml.includes('Pink reader'));
  assert.ok(noPinkHtml.includes('Step-free'));
});

test('renderPickerFooterHtml emits "Showing 12 of N — keep typing to narrow" and Show more', () => {
  assert.equal(renderPickerFooterHtml({ shown: 8, total: 8, hasMore: false }), '');
  const html = renderPickerFooterHtml({ shown: 12, total: 30, hasMore: true });
  assert.ok(html.includes('Showing 12 of 30 — keep typing to narrow'));
  assert.ok(html.includes('data-sp-more="1"'));
  assert.ok(html.includes('Show more'));
});

test('stepOptionIndex handles ArrowDown, ArrowUp, Home, End, wrapping, and disabled items', () => {
  const opts = [
    { disabled: false, getAttribute: () => null },
    { disabled: true, getAttribute: () => 'true' },
    { disabled: false, getAttribute: () => null },
    { disabled: false, getAttribute: () => null },
  ];
  assert.equal(stepOptionIndex(opts, 0, 'ArrowDown'), 2);
  assert.equal(stepOptionIndex(opts, 2, 'ArrowDown'), 3);
  assert.equal(stepOptionIndex(opts, 3, 'ArrowDown'), 0);
  assert.equal(stepOptionIndex(opts, 0, 'ArrowUp'), 3);
  assert.equal(stepOptionIndex(opts, 2, 'ArrowUp'), 0);
  assert.equal(stepOptionIndex(opts, 2, 'Home'), 0);
  assert.equal(stepOptionIndex(opts, 0, 'End'), 3);
  assert.equal(stepOptionIndex([], 0, 'ArrowDown'), -1);
  assert.equal(stepOptionIndex([{ disabled: true }], 0, 'ArrowDown'), -1);
});

test('all 6 duplicate hubs render unambiguous qualifiers, dots, Zone pills, and IDs with live tfl-lookup', async () => {
  await ensureTflZonesLoaded();
  const cases = [
    ['edgware road', ['Bakerloo', 'Circle, District & Hammersmith & City']],
    ['west hampstead', ['Jubilee', 'Mildmay', 'Thameslink']],
    ['paddington', ['Bakerloo, Circle & District', 'Circle & Hammersmith & City']],
    ['hammersmith', ['Circle & Hammersmith & City', 'District & Piccadilly']],
    ['shepherds bush', ['Central', 'Overground & National Rail']],
    ['bethnal green', ['Central', 'Weaver', 'National Rail']],
  ];
  for (const [query, expectedQuals] of cases) {
    const results = searchUnifiedStations(query, { limit: DEFAULT_LIMIT });
    const html = results
      .map((item, i) => renderPickerOptionHtml(item, { idPrefix: 'dup', index: i, active: i === 0, lineDotHtmlFn: lineDotHtml }))
      .join('');
    for (const q of expectedQuals) {
      const escapedQ = q.replace(/&/g, '&amp;');
      assert.ok(html.includes(escapedQ), `expected qualifier "${q}" for "${query}"`);
    }
    assert.ok(html.includes('line-dot'), `expected line-dot for "${query}"`);
    assert.ok(html.includes('data-station-id='), `expected data-station-id for "${query}"`);
    assert.ok(html.includes('sp-zone-pill'), `expected zone pill for "${query}"`);
  }
});

test('zero-query groups show up to 3 Recent stations + 4 Popular hubs and filter poisoned storage', async () => {
  await ensureTflZonesLoaded();
  const store = {
    getItem: () => JSON.stringify([
      { from: 'TfL Zone 2', to: 'TfL Zone 2', fromTflName: 'Canary Wharf', toTflName: '<img onerror=1>' },
      { from: 'London Euston', to: 'NR:Stratford', toTflName: 'Stratford' },
      { from: 'TfL Zone 1', to: 'TfL Zone 2', fromTflName: 'Bank', toTflName: 'Brixton' },
    ]),
  };
  const recents = readRecentStationItems({
    storage: store,
    tflLookup: { isTflZonesLoaded, validateTflName, getTflStationsByName, searchUnifiedStations },
    max: MAX_RECENT_ITEMS,
  });
  assert.equal(recents.length, 3);
  assert.deepEqual(recents.map((r) => r.name), ['Canary Wharf', 'London Euston', 'Stratford']);

  const popular = getPopularStationSuggestions(POPULAR_HUBS_COUNT);
  const { html, items } = renderZeroQueryGroupsHtml({
    recents,
    popular,
    idPrefix: 'zq',
    lineDotHtmlFn: lineDotHtml,
  });
  assert.equal(items.length, 7);
  assert.ok(html.includes('Recent stations'));
  assert.ok(html.includes('Popular hubs'));
  assert.ok(!html.includes('<img'));
  assert.equal(buildLiveAnnouncement({ zeroQuery: true, recentsCount: 3, popularCount: 4 }), 'Showing 3 recent and 4 popular stations.');
});

test('loading state shows shimmer skeleton for "Stratford" and never flashes "No matching station found"', async () => {
  const { doc, createElement } = makeFakeDom();
  const container = createElement('div');
  let loaded = false;
  let resolveLoad;
  const loadPromise = new Promise((res) => {
    resolveLoad = () => {
      loaded = true;
      res();
    };
  });

  const ctrl = mountUnifiedStationPicker(container, {
    label: 'From',
    lineDotHtml,
    isLoaded: () => loaded,
    ensureLoaded: () => loadPromise,
    search: (q) => (loaded ? [{ id: 'HUBSRA', name: 'Stratford', qualifier: '', zone: '2/3', crs: 'SRA', lines: ['Elizabeth line', 'Jubilee'], stepFree: 'full', pinkReader: true, calcStation: 'NR:Stratford' }] : []),
    getPopular: () => [],
    recents: [],
  });

  ctrl.input.focus();
  ctrl.input.value = 'Stratford';
  ctrl.input.trigger('input');

  assert.ok(ctrl.list.innerHTML.includes('class="skel" role="status"'), 'expected shimmer while loading');
  assert.ok(!ctrl.list.innerHTML.includes('No matching station found'), 'must never flash empty state while loading');
  assert.equal(ctrl.getState().loading, true);

  resolveLoad();
  await new Promise((r) => setTimeout(r, 0));

  assert.ok(ctrl.list.innerHTML.includes('Stratford'));
  assert.ok(ctrl.list.innerHTML.includes('Pink reader'));
  assert.ok(ctrl.list.innerHTML.includes('Z2/3'));
  assert.equal(ctrl.getState().loading, false);
  ctrl.destroy();
  doc.dispatchClick(null);
});

test('unified controller handles pagination, query cap, keyboard selection, and Escape without re-opening', async () => {
  const { doc, createElement } = makeFakeDom();
  const container = createElement('div');
  const picked = [];
  const allRows = Array.from({ length: 15 }, (_, i) => ({
    id: `STN-${i}`,
    name: `Station ${i + 1}`,
    qualifier: '',
    zone: '2',
    crs: '',
    lines: ['Jubilee'],
    stepFree: 'unknown',
    pinkReader: false,
    calcStation: `NR:Station ${i + 1}`,
  }));

  const ctrl = mountUnifiedStationPicker(container, {
    label: 'To',
    limit: 12,
    lineDotHtml,
    isLoaded: () => true,
    search: (q, { limit = 12, offset = 0 } = {}) => {
      if (q === 'none' || q.includes('<img')) return Object.assign([], { total: 0, offset, limit, hasMore: false });
      const sliced = allRows.slice(offset, offset + limit);
      return Object.assign(sliced, { total: allRows.length, offset, limit, hasMore: offset + sliced.length < allRows.length });
    },
    getPopular: () => allRows.slice(0, 4),
    recents: [],
    onSelect: (item) => picked.push(item),
  });

  ctrl.input.focus();
  assert.equal(ctrl.getState().open, true);
  assert.equal(ctrl.input.getAttribute('aria-expanded'), 'true');
  assert.equal(ctrl.input.maxLength, 80);

  // Oversized query is clamped to 80 chars
  ctrl.input.value = 'x'.repeat(140);
  ctrl.input.trigger('input');
  assert.equal(ctrl.input.value.length, 80);
  assert.equal(ctrl.getState().shown, 12);
  assert.equal(ctrl.getState().total, 15);
  assert.equal(ctrl.getState().hasMore, true);
  assert.ok(ctrl.box.lastElementChild.innerHTML.includes('Showing 12 of 15 — keep typing to narrow'));

  // Show more appends next page
  ctrl.loadMore();
  assert.equal(ctrl.getState().shown, 15);
  assert.equal(ctrl.getState().hasMore, false);

  // Arrow navigation + Enter selection
  ctrl.input.trigger('keydown', { key: 'ArrowDown' });
  assert.equal(ctrl.getState().activeIndex, 1);
  assert.equal(ctrl.input.getAttribute('aria-activedescendant'), ctrl.list.querySelectorAll('[role="option"]')[1].id);
  ctrl.input.trigger('keydown', { key: 'Enter' });
  assert.equal(picked.length, 1);
  assert.equal(picked[0].id, 'STN-1');
  assert.equal(ctrl.getState().open, false);

  // Re-open, type XSS non-match -> escaped empty state, then Escape closes cleanly without auto-reopening
  ctrl.open();
  ctrl.input.value = '<img src=x onerror=alert(1)>';
  ctrl.input.trigger('input');
  assert.ok(ctrl.list.innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!ctrl.list.innerHTML.includes('<img'));
  ctrl.input.trigger('keydown', { key: 'Escape' });
  assert.equal(ctrl.getState().open, false);
  assert.equal(ctrl.input.getAttribute('aria-expanded'), 'false');

  ctrl.destroy();
  doc.dispatchClick(null);
});

test('initStationPickers and enhanceStationSelect remain backward compatible with <select>', () => {
  const { doc, createElement } = makeFakeDom();
  const select = createElement('select');
  select.id = 'test-select';
  select.value = 'EUS';
  select.options = [
    { value: '', textContent: 'Pick one', disabled: false },
    { value: 'EUS', textContent: 'London Euston (EUS)', disabled: false },
    { value: 'KGX', textContent: "London King's Cross (KGX)", disabled: false },
  ];
  doc.querySelectorAll = (sel) => (sel === 'select[data-station-picker]' ? [select] : []);

  const prevDoc = globalThis.document;
  globalThis.document = doc;
  try {
    initStationPickers(doc);
  } finally {
    globalThis.document = prevDoc;
  }

  assert.equal(select.dataset.pickerReady, '1');
  // Calling twice is a safe no-op
  assert.equal(enhanceStationSelect(select), null);

  const select2 = createElement('select');
  select2.value = 'EUS';
  select2.options = select.options;
  const ctrl = enhanceStationSelect(select2);
  assert.ok(ctrl.wrap && ctrl.input && ctrl.button);
  ctrl.button.trigger('click');
  assert.equal(ctrl.getState().open, true);
  ctrl.input.value = 'kings cross';
  ctrl.input.trigger('input');
  ctrl.input.trigger('keydown', { key: 'Enter' });
  assert.equal(select2.value, 'KGX');
  assert.equal(select2.dispatchedEvents.some((e) => e.type === 'change'), true);
  ctrl.destroy();
});
