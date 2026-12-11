// The "Why this price?" page at /why-this-price (M10, TICK-P10-04). Loads the explainer data, reads the journey from the query
// string (allowlisted and validated), and renders the decoder's answer. All text is set with textContent, never innerHTML.
import { explainPrice } from './explain.js';
import { buildLadder } from './explain-ladder.js';
import { registerServiceWorker } from './sw-register.js';
import { initStationPickers } from './station-picker.js';
import { bindMobileNav } from './ui-utils.js';

const THEME_STORAGE_KEY = 'ticket-tapper-theme';
const PARAMS = ['from', 'to', 'date', 'time', 'price', 'fare', 'op', 'rc'];
const STATE_LABEL = {
  exact: ['pos', 'Matched exactly'],
  ambiguous: ['warn', 'Several fares at this price'],
  'type-only': ['neutral', 'Fare name known, price not matched'],
  quota: ['neutral', 'Looks like a limited-quota fare'],
  unknown: ['neutral', 'No match'],
  list: ['accent', 'Published fares for this journey'],
  'out-of-scope': ['warn', 'Not covered'],
};

const $ = (id) => document.getElementById(id);
const pound = (pence) => `£${(pence / 100).toFixed(2)}`;
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}

function initTheme() {
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const effective = () => {
    const t = document.documentElement.dataset.theme;
    return t === 'light' || t === 'dark' ? t : mq && mq.matches ? 'dark' : 'light';
  };
  const sync = () => {
    const dark = effective() === 'dark';
    const action = dark ? 'Switch to Day service (light mode)' : 'Switch to Night service (dark mode)';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(dark));
      btn.setAttribute('aria-label', action);
      btn.title = action;
      const sun = btn.querySelector('.ico-sun');
      const moon = btn.querySelector('.ico-moon');
      if (sun) sun.hidden = !dark;
      if (moon) moon.hidden = dark;
      const lbl = btn.querySelector('.theme-toggle-label');
      if (lbl) lbl.textContent = dark ? 'Day service' : 'Night service';
    });
  };
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => btn.addEventListener('click', () => {
    const next = effective() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage can be blocked
    }
    sync();
  }));
  sync();
}

/** Read the allowlisted query parameters, keeping only values that are valid for this data. */
export function readParams(search, data) {
  const q = new URLSearchParams(search);
  const out = {};
  const crs = (v) => (/^[A-Z]{3}$/.test(v || '') && data.stations[v] ? v : '');
  out.from = crs(q.get('from'));
  out.to = crs(q.get('to'));
  const date = q.get('date') || '';
  out.date = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  const time = q.get('time') || '';
  out.time = /^\d{2}:\d{2}$/.test(time) ? time : '';
  const price = (q.get('price') || '').replace(/^£/, '');
  out.price = /^\d{1,3}(\.\d{1,2})?$/.test(price) ? price : '';
  out.fare = (q.get('fare') || '').replace(/[^A-Za-z0-9 \-]/g, '').slice(0, 40);
  const op = q.get('op') || '';
  out.op = data.operators[op] ? op : '';
  const rc = q.get('rc') || '';
  out.rc = data.meta.railcardNames.includes(rc) ? rc : '';
  return out;
}

function writeParams(values) {
  const q = new URLSearchParams();
  for (const k of PARAMS) if (values[k]) q.set(k, values[k]);
  const qs = q.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
}

function fillSelect(sel, options, placeholder) {
  sel.replaceChildren(h('option', { value: '' }, placeholder), ...options.map(([v, label]) => h('option', { value: v }, label)));
}

function whenText(c) {
  const w = c.when;
  if (w.status === 'not-applicable') return `Nothing is barred on this day (restriction ${c.restriction} does not apply).`;
  if (w.status === 'barred') return `Barred at this time: ${w.bars.map((b) => `leaving ${b.station} ${clock(b.from)} to ${clock(b.to)}`).join('; ')}.`;
  if (w.status === 'check') return `Check: ${w.notes.join('; ')}.`;
  return c.restriction ? `Nothing bars it at this time (restriction ${c.restriction}).` : 'No time restriction.';
}

function receipt(c, result) {
  const rows = [
    ['Ticket type', `${c.name} (${c.ticket}), ${c.type === 'S' ? 'single' : 'return'}${c.dayOnly ? ', day ticket' : ''}. ${pound(c.pence)} for one adult.`],
    ['Valid on', `${c.operators}${c.validOnOperator === false ? '. Not valid on the operator you chose.' : '.'}${c.routeRuleCheck ? ' Route conditions apply: check the route.' : ''}`],
    ['When', whenText(c)],
    ['Availability', 'A published walk-up fare. It is not a limited-quota fare, so there is no limit on how many can be sold.'],
  ];
  if (c.type === 'R' && c.returnWhen && c.returnWhen.status !== 'open') rows.push(['Coming back', c.returnWhen.status === 'not-applicable' ? 'No bar on the way back on this day.' : `Check: ${c.returnWhen.notes.join('; ') || c.returnWhen.text}.`]);
  const b = c.breakOfJourney;
  rows.push(['Break of journey', `${b.out ? 'Allowed' : 'Not allowed'} on the way out${c.type === 'R' ? `, ${b.return ? 'allowed' : 'not allowed'} on the way back` : ''}.`]);
  if (c.railcard) rows.push(['Railcard', c.railcard.applies ? `${c.railcard.card}: ${pound(c.railcard.pence)}, saving ${pound(c.railcard.saving)}. ${c.railcard.note}` : `${c.railcard.card}: no discount. ${c.railcard.note}`]);
  return h('dl', { class: 'receipt' }, rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
}

function renderResult(result, data) {
  const box = $('explain-result');
  const [tone, label] = STATE_LABEL[result.state] || ['neutral', result.state];
  const panel = h('section', { class: 'panel explain-answer', 'aria-labelledby': 'explain-answer-title' });
  panel.append(h('header', null, h('div', null, h('h2', { id: 'explain-answer-title', tabindex: '-1' }, 'The answer'), h('p', { class: 'meta' }, result.explanation)), h('span', { class: `pill ${tone}` }, label)));
  if (result.warnings.length) panel.append(h('ul', { class: 'explain-warnings notice-banner' }, result.warnings.map((w) => h('li', null, w))));
  if (!result.scope.ok) panel.append(h('p', { class: 'explain-scope-msg' }, result.scope.message));
  if (result.state === 'quota') {
    const cp = result.quota.cheapestPublished;
    panel.append(h('p', { class: 'explain-quota' }, `This price is shown as seen. It is not in the published fares, so we cannot say which train or conditions it has.${cp ? ` The cheapest published fare for this journey is ${pound(cp.pence)} (${cp.name}).` : ''}`));
  }
  if (result.narrowing.length) panel.append(h('ul', { class: 'explain-narrow' }, result.narrowing.map((n) => h('li', null, n))));
  if (['exact', 'ambiguous', 'type-only'].includes(result.state) && result.matches.length) {
    panel.append(h('ol', { class: 'explain-receipts' }, result.matches.map((c) => h('li', null, result.matches.length > 1 ? h('h3', null, `${c.name} (${c.ticket}), ${pound(c.pence)}`) : null, receipt(c, result)))));
  }
  box.replaceChildren(panel);

  if (result.state !== 'out-of-scope' && result.candidates.length) {
    const matched = new Set((result.state === 'list' ? [] : result.matches).map((c) => `${c.ticket}|${c.route}|${c.pence}`));
    const hasCard = result.candidates.some((c) => c.railcard);
    const rows = result.candidates.map((c) => {
      const cls = matched.has(`${c.ticket}|${c.route}|${c.pence}`) ? 'is-match' : '';
      return h('tr', { class: cls }, h('th', { scope: 'row' }, `${c.name} (${c.ticket})`), h('td', { class: 'n num' }, pound(c.pence)), h('td', null, c.operators), h('td', null, c.when.status === 'barred' ? 'Barred at this time' : c.when.status === 'check' ? 'Check conditions' : c.when.status === 'not-applicable' ? 'Nothing barred today' : 'Open at this time'), hasCard ? h('td', { class: 'n num' }, c.railcard ? pound(c.railcard.pence) : '') : null);
    });
    box.append(h('section', { class: 'panel', 'aria-labelledby': 'explain-all-title' },
      h('header', null, h('div', null, h('h2', { id: 'explain-all-title' }, 'Every published fare for this journey'), h('p', { class: 'meta' }, 'Cheapest first. The gap between the cheapest and the dearest is mostly the Convenience Cost: choosing the train, the operator or the time.'))),
      h('div', { class: 'table-wrap' }, h('table', { class: 'explain-table' }, h('caption', { class: 'sr-only' }, 'Published adult walk-up fares for this journey'),
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Ticket'), h('th', { scope: 'col', class: 'n' }, 'Price'), h('th', { scope: 'col' }, 'Valid on'), h('th', { scope: 'col' }, 'At your time'), hasCard ? h('th', { scope: 'col', class: 'n' }, 'With Railcard') : null)),
        h('tbody', null, rows)))));
  }
}

let splitsPromise;
function loadSplits() {
  splitsPromise = splitsPromise || import('./rail-splits-data.js').then((m) => m.RAIL_SPLITS).catch(() => null);
  return splitsPromise;
}
let ladderRun = 0;
const CONF = { exact: ['pos', 'Published fare'], mined: ['warn', 'Found in the data, for one date'] };

async function renderLadder(result, input, data) {
  const mine = ++ladderRun;
  const old = $('explain-ladder');
  if (old) old.remove();
  if (input.price === undefined || result.state === 'out-of-scope') return;
  const splits = await loadSplits();
  if (mine !== ladderRun) return;
  const ladder = buildLadder(data, result, input, { splits });
  const panel = h('section', { class: 'panel', id: 'explain-ladder', 'aria-labelledby': 'explain-ladder-title' });
  const head = h('header', null, h('div', null, h('h2', { id: 'explain-ladder-title' }, 'Ways to pay less'), h('p', { class: 'meta' }, 'Cheaper options for this journey, cheapest first. Each one says what you give up for the saving.')));
  panel.append(head);
  if (!ladder.rows.length) {
    panel.append(h('p', null, result.state === 'quota' ? 'This is a limited-quota price, so there is nothing cheaper in the published fares to compare it with.' : 'We found nothing cheaper for this journey that changes the price by 10p or more.'));
  } else {
    panel.append(h('ol', { class: 'ladder-rows' }, ladder.rows.map((r) => {
      const [tone, conf] = CONF[r.confidence] || ['neutral', r.confidence];
      return h('li', { class: 'ladder-row' },
        h('div', { class: 'ladder-top' }, h('strong', null, r.title), h('span', { class: 'num' }, `${pound(r.newPence)}, save ${pound(r.savingPence)}`), h('span', { class: `pill ${tone}` }, conf)),
        r.giveUp.length ? h('ul', { class: 'ladder-give' }, r.giveUp.map((g) => h('li', null, g))) : null,
        r.detail ? h('p', { class: 'meta' }, r.detail) : null);
    })));
  }
  if (ladder.notes.length) panel.append(h('ul', { class: 'explain-narrow' }, ladder.notes.map((n) => h('li', null, n))));
  $('explain-result').append(panel);
}

async function main() {
  initTheme();
  bindMobileNav();
  registerServiceWorker();
  let data;
  try {
    ({ EXPLAIN_DATA: data } = await import('./explain-data.js'));
  } catch {
    $('explain-scope').textContent = 'The fares data could not be loaded. Check your connection and reload the page.';
    return;
  }
  const names = Object.entries(data.stations).sort((a, b) => (a[1] < b[1] ? -1 : 1));
  fillSelect($('ex-from'), names, 'Choose a station');
  fillSelect($('ex-to'), names, 'Choose a station');
  initStationPickers(document);
  fillSelect($('ex-op'), Object.entries(data.operators).sort((a, b) => (a[1] < b[1] ? -1 : 1)), 'Not sure');
  fillSelect($('ex-rc'), data.meta.railcardNames.map((n) => [n, n]), 'No Railcard');
  const corridors = data.meta.corridors.map(([, long]) => long.replace(/\s*\(.*$/, '')).concat(data.meta.throughLines.map(([, n]) => `${n} through fares`));
  // U13: one line, with the list of lines one tap away
  const scope = $('explain-scope');
  scope.textContent = `Covers journeys into London on ${corridors.length} lines and through routes. Other journeys may be missing or wrong. `;
  const more = document.createElement('details');
  more.className = 'scope-lines';
  more.innerHTML = '<summary>Which lines</summary>';
  const list = document.createElement('p');
  list.textContent = corridors.join(', ');
  more.append(list);
  scope.append(more);
  $('explain-asof').textContent = `Fares data: Rail Data Marketplace fares file ${data.meta.faresSequence}, produced ${data.meta.feedGenerated}. Restriction times are for a weekday, a Saturday and a Sunday around ${data.meta.generatedFor}. Adult standard class, no Railcard unless you choose one.`;

  const form = $('explain-form');
  const values = () => ({ from: $('ex-from').value, to: $('ex-to').value, date: $('ex-date').value, time: $('ex-time').value, price: $('ex-price').value.trim().replace(/^£/, ''), fare: $('ex-fare').value.trim(), op: $('ex-op').value, rc: $('ex-rc').value });
  const setValues = (v) => {
    $('ex-from').value = v.from; $('ex-to').value = v.to; $('ex-date').value = v.date; $('ex-time').value = v.time;
    $('ex-price').value = v.price; $('ex-fare').value = v.fare; $('ex-op').value = v.op; $('ex-rc').value = v.rc;
  };
  const showError = (msg) => {
    $('ex-error').hidden = !msg;
    $('ex-error').textContent = msg || '';
  };
  const run = (focus) => {
    const v = values();
    if (!v.from || !v.to) return showError('Choose both stations.');
    if (v.price && !/^\d{1,3}(\.\d{1,2})?$/.test(v.price)) return showError('Enter the price in pounds, for example 17.90.');
    if (!v.date) return showError('Choose the date of travel.');
    showError('');
    writeParams(v);
    const result = explainPrice(data, { from: v.from, to: v.to, date: v.date, time: v.time, price: v.price ? Number(v.price) : undefined, fareName: v.fare, operator: v.op, railcard: v.rc || undefined });
    renderResult(result, data);
    renderLadder(result, { from: v.from, to: v.to, date: v.date, time: v.time, price: v.price ? Number(v.price) : undefined, fareName: v.fare, operator: v.op, railcard: v.rc || undefined }, data);
    if (focus) $('explain-answer-title')?.focus();
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(true);
  });
  $('ex-clear').addEventListener('click', () => {
    setValues({ from: '', to: '', date: '', time: '', price: '', fare: '', op: '', rc: '' });
    showError('');
    $('explain-result').replaceChildren();
    window.history.replaceState(null, '', window.location.pathname);
    $('ex-from').focus();
  });
  const initial = readParams(window.location.search, data);
  setValues(initial);
  if (initial.from && initial.to && initial.date) run(false);
  document.documentElement.dataset.explainReady = '1';
}

main();
