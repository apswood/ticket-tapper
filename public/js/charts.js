// charts.js - dependency-free SVG charts (line and bars) with interactive tooltips,
// touch/pointer support, keyboard scrubbing, and ResizeObserver redraws.
// Colours come from CSS variables:
//   --chart-1 .. --chart-4 (series), --chart-muted (other series), --chart-span (shaded span opacity),
//   --grid, --axis-ink, --ink, --surface, --rule, --muted
(() => {
  const NS = 'http://www.w3.org/2000/svg', MINUS = '\u2212', ROW = 14, LANE = (rows) => 8 + rows * ROW + (rows ? 4 : 0);
  const css = (el, name, fb) => getComputedStyle(el).getPropertyValue(name).trim() || fb;
  const cssNum = (el, name, fb) => { const v = parseFloat(css(el, name, '')); return Number.isFinite(v) ? v : fb; };
  const svg = (tag, attrs = {}, parent) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); if (parent) parent.appendChild(n); return n; };
  const text = (parent, str, attrs) => { const t = svg('text', attrs, parent); t.textContent = str; return t; };
  const titled = (parent, str) => { svg('title', {}, parent).textContent = str; return parent; };

  const nf = (o) => new Intl.NumberFormat(document.documentElement.lang || 'en', o);
  const fmt = {
    int: (v) => nf({ maximumFractionDigits: 0 }).format(v),
    dec: (d) => (v) => nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v),
    pct: (d = 1) => (v) => nf({ style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d }).format(v),
    money: (cur = 'GBP', d = 0) => (v) => nf({ style: 'currency', currency: cur, minimumFractionDigits: d, maximumFractionDigits: d }).format(v),
    compact: (v) => nf({ notation: 'compact', maximumFractionDigits: 1 }).format(v),
    ms: (v) => `${nf({ maximumFractionDigits: 0 }).format(v)} ms`,
    signed: (f = (v) => nf({ maximumFractionDigits: 0 }).format(v)) => (v) => (v > 0 ? '+' : v < 0 ? MINUS : '') + f(Math.abs(v)),
    clock: (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`,
  };
  const minutes = (t) => (t == null || t === '' ? null : typeof t === 'number' ? t : (([hh, mm]) => hh * 60 + (mm || 0))(String(t).split(':').map(Number)));

  // Round ticks (steps of 1, 2, 2.5 or 5 * 10^n) whose top sits above the largest value.
  function ticks(min, max, count = 4) {
    if (max === min) max = min + 1;
    const raw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
    const lo = Math.floor(min / step) * step;
    let hi = Math.ceil(max / step) * step;
    if (hi <= max) hi += step;
    const out = [];
    for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
    return out;
  }

  function xPicks(labels, span, at) {
    const n = labels.length;
    if (at) return at.filter((i) => i >= 0 && i < n);
    if (n <= 1) return n ? [0] : [];
    const longest = Math.max(...labels.map((l) => String(l).length));
    const cap = Math.max(2, Math.min(8, Math.floor(span / (longest * 7 + 18))));
    if (n <= cap) return [...Array(n).keys()];
    const mins = labels.every((l) => /^\d{1,2}:\d{2}$/.test(String(l))) ? labels.map(minutes) : null;
    const d = mins ? mins[1] - mins[0] : 0;
    let first = null, land = null;
    for (let k = 1; k < n; k++) {
      const stepM = k * d, clock = mins && d > 0;
      if (clock && (stepM >= 60 ? ![1, 2, 3, 4, 6, 12].includes(stepM / 60) : 60 % stepM !== 0)) continue;
      let s = clock ? mins.findIndex((m) => m % Math.max(60, stepM) === 0) : 0;
      if (s < 0) s = Math.max(0, mins.findIndex((m) => m % 60 === 0));
      const count = Math.floor((n - 1 - s) / k) + 1;
      if (count > cap) continue;
      if (first == null) first = { k, s };
      if ((n - 1 - s) % k === 0) { land = { k, s, count }; break; }
    }
    const pick = land && land.count >= Math.max(3, Math.ceil(cap * 0.6)) ? land : first || { k: n - 1, s: 0 };
    const out = [];
    for (let i = pick.s; i < n; i += pick.k) out.push(i);
    return out;
  }

  const measure = (s, str, size = 11, weight = 400) => {
    const t = text(s, str, { x: -999, y: -999, 'font-size': size, 'font-weight': weight, visibility: 'hidden' });
    let wd = 0;
    try { wd = t.getComputedTextLength(); } catch {}
    t.remove();
    return wd > 0 ? wd : String(str).length * size * 0.56;
  };

  function frame(el, h) {
    el.innerHTML = '';
    const w = Math.max(240, el.clientWidth || 600);
    const s = svg('svg', { viewBox: `0 0 ${w} ${h}`, width: '100%', height: h, role: 'img', tabindex: '0', style: 'display:block;overflow:visible;font-variant-numeric:tabular-nums' }, el);
    return { s, w, h };
  }

  function tooltip(el) {
    let t = el.querySelector('.chart-tip');
    if (!t) {
      t = document.createElement('div');
      t.className = 'chart-tip';
      t.setAttribute('aria-hidden', 'true');
      t.style.cssText = 'position:absolute;pointer-events:none;z-index:10;padding:7px 10px;font:inherit;font-size:12px;line-height:1.4;border-radius:6px;white-space:nowrap;opacity:0;transition:opacity 120ms ease;background:var(--surface,#fff);color:var(--ink,#111);border:1px solid var(--grid,#e5e7eb);box-shadow:0 4px 12px rgba(0,0,0,0.08)';
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.appendChild(t);
    }
    return t;
  }

  function renderTip(tip, header, rows, footer = null) {
    tip.replaceChildren();
    const head = document.createElement('div');
    head.style.cssText = 'opacity:.72;margin-bottom:2px;font-weight:500';
    head.textContent = header;
    tip.appendChild(head);
    for (const row of rows) {
      const lineEl = document.createElement('div');
      lineEl.style.cssText = 'display:flex;align-items:center;gap:6px';
      if (row.colour) {
        const dot = document.createElement('span');
        dot.style.cssText = `display:inline-block;width:7px;height:7px;border-radius:50%;flex:none;background:${row.colour}`;
        lineEl.appendChild(dot);
      }
      const val = document.createElement('b');
      val.style.fontWeight = '600';
      val.textContent = row.value;
      lineEl.appendChild(val);
      if (row.label) {
        const lbl = document.createElement('span');
        lbl.style.opacity = '0.82';
        lbl.textContent = row.label;
        lineEl.appendChild(lbl);
      }
      tip.appendChild(lineEl);
    }
    if (footer) {
      const ft = document.createElement('div');
      ft.style.cssText = 'margin-top:3px;padding-top:3px;border-top:1px solid var(--grid,#e5e7eb);font-size:11px;opacity:.75';
      ft.textContent = footer;
      tip.appendChild(ft);
    }
  }

  function positionTip(tip, s, xSvg, w, ySvg = 0) {
    const r = s.getBoundingClientRect();
    const scaleX = r.width ? r.width / w : 1;
    const anchorX = xSvg * scaleX;
    const tipW = tip.offsetWidth || 120;
    const maxLeft = Math.max(0, (r.width || w) - tipW - 4);
    let left = anchorX + 12;
    if (left > maxLeft) left = anchorX - tipW - 12;
    left = Math.max(0, Math.min(maxLeft, left));
    const top = Math.max(0, Math.min(Math.max(0, (r.height || 180) - (tip.offsetHeight || 40) - 4), ySvg));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    tip.style.opacity = '1';
  }

  function resolveIndex(val, labels, allowFloat = false) {
    if (val == null || !labels.length) return -1;
    if (typeof val === 'number' && Number.isFinite(val)) {
      if (val < 0 || val > labels.length - 1) return -1;
      return allowFloat ? val : Math.round(val);
    }
    const idx = labels.indexOf(String(val));
    return idx >= 0 ? idx : -1;
  }

  function announce(el, msg, onAnnounce) {
    if (typeof onAnnounce === 'function') onAnnounce(msg);
    let sr = document.getElementById('sr-status');
    if (!sr) {
      sr = el.querySelector('.chart-sr');
      if (!sr) {
        sr = document.createElement('div');
        sr.className = 'chart-sr';
        sr.setAttribute('aria-live', 'polite');
        sr.setAttribute('aria-atomic', 'true');
        sr.style.cssText = 'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';
        el.appendChild(sr);
      }
    }
    sr.textContent = msg;
  }

  function bindScrubKeys(s, count, getIdx, showAt, hide, onSelect, setKb) {
    s.addEventListener('focus', () => { setKb(true); showAt(getIdx()); });
    s.addEventListener('blur', () => { setKb(false); hide(); });
    s.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') { ev.preventDefault(); setKb(true); showAt(Math.min(count - 1, getIdx() + 1)); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') { ev.preventDefault(); setKb(true); showAt(Math.max(0, getIdx() - 1)); }
      else if (ev.key === 'Home') { ev.preventDefault(); setKb(true); showAt(0); }
      else if (ev.key === 'End') { ev.preventDefault(); setKb(true); showAt(count - 1); }
      else if (ev.key === 'Escape') { setKb(false); hide(); }
      else if ((ev.key === 'Enter' || ev.key === ' ') && onSelect) { ev.preventDefault(); onSelect(getIdx()); }
    });
  }

  function axes(g, el, { w, h, padL, padB, yt, y, labels, x, band = false, at = null, tick, avoid = null, activeIdx = -1 }) {
    const grid = css(el, '--grid', '#e8e8e8'), ink = css(el, '--axis-ink', '#6b6b6b'), strong = css(el, '--ink', '#111'), s = g.ownerSVGElement;
    for (const v of yt) {
      const yy = y(v);
      svg('line', { x1: padL, x2: w, y1: yy, y2: yy, stroke: grid, 'stroke-width': 1, 'shape-rendering': 'crispEdges' }, g);
      text(g, tick(v), { x: padL - 8, y: yy + 4, 'text-anchor': 'end', 'font-size': 12, fill: ink });
    }
    const n = labels.length;
    for (const i of xPicks(labels, w - padL, at)) {
      const lab = String(labels[i]), isAct = i === activeIdx, tw = measure(s, lab, 12, isAct ? 600 : 400), xx = x(i);
      let left = band ? xx - tw / 2 : i === 0 ? xx : i === n - 1 ? xx - tw : xx - tw / 2;
      left = Math.max(band ? 0 : padL, Math.min(w - tw, left));
      if (avoid && left < avoid[1] + 8 && left + tw > avoid[0] - 8) continue;
      text(g, lab, { x: left, y: h - padB + 18, 'font-size': 12, 'font-weight': isAct ? 600 : null, fill: isAct ? strong : ink });
    }
  }

  function lane(s, items, w, maxRows = 3) {
    const gap = 6, rank = (it) => (it.fixed != null ? 0 : it.span ? 1 : 2);
    const order = [...items].sort((a, b) => rank(a) - rank(b) || (a.x ?? a.x0) - (b.x ?? b.x0));
    const opts = order.map((it) => {
      const out = [];
      for (const str of [it.label, it.short].filter(Boolean)) {
        const tw = measure(s, str, 11) + (it.glyph ? 9 : 0), mid = it.span ? (it.x0 + it.x1) / 2 : 0;
        const cands = it.fixed != null ? [[it.fixed, it.fixed + tw]] : it.span ? [[mid - tw / 2, mid + tw / 2], [it.x0, it.x0 + tw], [it.x1 - tw, it.x1]] : [[it.x + 4, it.x + 4 + tw], [it.x - 4 - tw, it.x - 4]];
        for (let row = 0; row < maxRows; row++) for (const [x0, x1] of cands) if (x0 >= 0 && x1 <= w) out.push({ ...it, text: str, isShort: str !== it.label, row, x0, x1 });
      }
      return out;
    });
    const free = (c, placed) => placed.every((p) => p.dropped || (!(p.row === c.row && c.x0 < p.x1 + gap && c.x1 > p.x0 - gap)
      && !(p.leader != null && p.row >= c.row && p.leader > c.x0 - 3 && p.leader < c.x1 + 3)
      && !(c.leader != null && p.row <= c.row && c.leader > p.x0 - 3 && c.leader < p.x1 + 3)));
    let best = null, steps = 0;
    const solve = (i, placed, allowShort, allowDrop) => {
      if (++steps > 20000) return false;
      if (i === order.length) { best = placed.slice(); return true; }
      for (const c of opts[i]) { if ((c.isShort && !allowShort) || !free(c, placed)) continue; placed.push(c); if (solve(i + 1, placed, allowShort, allowDrop)) return true; placed.pop(); }
      if (allowDrop) { placed.push({ ...order[i], dropped: true }); if (solve(i + 1, placed, allowShort, allowDrop)) return true; placed.pop(); }
      return false;
    };
    for (const [sh, dr] of [[false, false], [true, false], [true, true]]) { steps = 0; if (solve(0, [], sh, dr)) break; }
    const placed = (best || []).filter((p) => !p.dropped), dropped = (best || order.map((it) => ({ ...it, dropped: true }))).filter((p) => p.dropped);
    return { placed, dropped, rows: placed.length ? Math.max(...placed.map((p) => p.row)) + 1 : 0 };
  }

  function prepNotes(s, annotations = [], x, w, extra = []) {
    const items = [];
    for (const a of annotations || []) {
      if (a.from != null) items.push({ span: true, x0: Math.min(x(a.from), x(a.to)), x1: Math.max(x(a.from), x(a.to)), label: a.label, short: a.short, colour: a.colour });
      else if (a.at != null) items.push({ x: x(a.at), at: a.at, leader: x(a.at), label: a.label, short: a.short, colour: a.colour });
    }
    items.push(...extra);
    return { items, ...lane(s, items.filter((it) => it.label), w) };
  }

  function notesUnder(g, el, N, { padT, h, padB }) {
    const ink = css(el, '--axis-ink', '#6b6b6b'), op = cssNum(el, '--chart-span', 0.07);
    for (const it of N.items) if (it.span) svg('rect', { x: it.x0, y: padT, width: it.x1 - it.x0, height: h - padT - padB, fill: ink, opacity: op }, g);
  }

  function notesOver(g, el, N, { padT, h, padB }) {
    const ink = css(el, '--axis-ink', '#6b6b6b');
    for (const it of N.items) if (it.leader != null && !it.drawn) svg('line', { x1: it.leader, x2: it.leader, y1: padT, y2: Math.max(padT, it.end ?? h - padB), stroke: it.colour || ink, 'stroke-width': 1, 'stroke-dasharray': it.dash || null, opacity: it.opacity ?? 0.45, 'shape-rendering': 'crispEdges' }, g);
    for (const p of N.placed) {
      const base = padT - 9 - p.row * ROW;
      if (p.leader != null) svg('line', { x1: p.leader, x2: p.leader, y1: base - 8, y2: padT, stroke: p.colour || ink, 'stroke-width': 1, opacity: 0.45, 'shape-rendering': 'crispEdges' }, g);
      text(g, p.text, { x: p.x0, y: base, 'font-size': 11, 'font-weight': p.weight || null, fill: p.colour || ink });
    }
    const el2 = g.ownerSVGElement.parentNode; el2._warned = el2._warned || new Set();
    for (const d of N.dropped) {
      if (d.leader != null) { const hit = svg('line', { x1: d.leader, x2: d.leader, y1: padT, y2: h - padB, stroke: 'transparent', 'stroke-width': 8 }, g); titled(hit, d.label); }
      if (!el2._warned.has(d.label)) { el2._warned.add(d.label); console.warn(`Charts: no room above the plot for "${d.label}". Give it a short form (short) or label fewer markers.`); }
    }
  }

  function hits(b, lines) {
    for (const pts of lines) for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], c = pts[k]; if (!a || !c) continue;
      if (a[0] === c[0]) { if (a[0] >= b.x0 - 3 && a[0] <= b.x1 + 3 && Math.max(a[1], c[1]) >= b.y0 - 3 && Math.min(a[1], c[1]) <= b.y1 + 3) return true; continue; }
      const lo = Math.max(b.x0 - 3, Math.min(a[0], c[0])), hi = Math.min(b.x1 + 3, Math.max(a[0], c[0]));
      for (let xx = lo; xx <= hi; xx += 2) { const yy = a[1] + ((xx - a[0]) / (c[0] - a[0])) * (c[1] - a[1]); if (yy >= b.y0 - 3 && yy <= b.y1 + 3) return true; }
    }
    return false;
  }
  const boxHits = (b, boxes) => boxes.some((r) => b.x0 < r.x1 + 3 && b.x1 > r.x0 - 3 && b.y0 < r.y1 + 3 && b.y1 > r.y0 - 3);

  function references(g, el, refs, { y, padL, w, lines = [], boxes = [] }) {
    const ink = css(el, '--axis-ink', '#6b6b6b'), s = g.ownerSVGElement;
    for (const r of [].concat(refs || [])) {
      const yy = y(r.value);
      svg('line', { x1: padL, x2: w, y1: yy, y2: yy, stroke: ink, 'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0.7 }, g);
      if (!r.label) continue;
      const tw = measure(s, r.label, 11), right = r.at !== 'left';
      const cand = [[right, -5], [right, 13], [!right, -5], [!right, 13]].map(([rt, dy]) => ({ x0: rt ? w - tw : padL + 4, x1: rt ? w : padL + 4 + tw, y0: yy + dy - 9, y1: yy + dy + 2, base: yy + dy }));
      const b = cand.find((c) => !hits(c, lines) && !boxHits(c, boxes)) || cand[0];
      text(g, r.label, { x: b.x0, y: b.base, 'font-size': 11, fill: ink });
    }
  }

  const legendCss = ':where(.chart-legend){list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;line-height:16px;color:var(--muted,#5f6368)}:where(.chart-legend li){display:inline-flex;align-items:center;gap:6px;white-space:nowrap}:where(.chart-legend svg){flex:none;overflow:visible}@media (max-width:480px){:where(.chart-legend){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}';
  function legendEl(items, target) {
    if (!document.getElementById('charts-legend-css')) { const st = document.createElement('style'); st.id = 'charts-legend-css'; st.textContent = legendCss; document.head.appendChild(st); }
    const ul = document.createElement('ul'); ul.className = 'chart-legend';
    for (const it of items) {
      const li = document.createElement('li'), sw = svg('svg', { width: it.w || 14, height: 12, 'aria-hidden': 'true' });
      it.draw(sw); li.append(sw, document.createTextNode(it.label)); ul.appendChild(li);
    }
    const t = typeof target === 'string' ? document.querySelector(target) : target;
    if (t) t.replaceChildren(ul);
    return ul;
  }

  function settle(el, draw, gen) {
    if (document.fonts) {
      const run = () => { if (el._gen === gen) draw(); };
      document.fonts.ready.then(run);
      document.fonts.addEventListener?.('loadingdone', run, { once: true });
    }
  }
  const heightOf = (h) => (typeof h === 'function' ? h() : h);

  function line(el, { labels = [], series = [], format = fmt.int, tickFormat = null, height = 220, fill = false, min, max, step = false, annotations, reference, today = null, todayLabel = 'Today', endLabel = false, yTicks = null, xAt = null, legend = null, activeX = null, crossover = null, onSelect = null, onAnnounce = null } = {}) {
    if (!el || !labels.length || !series.length) return { legend: null };
    const gen = (el._gen = (el._gen || 0) + 1);
    el._fmt = format;
    const colourOf = (sr, k) => sr.colour || (k === 0 ? css(el, '--chart-1', '#2f6fdf') : css(el, `--chart-${k + 1}`, css(el, '--chart-muted', '#a3a3a3')));
    const activeIdx = resolveIndex(activeX, labels, false);
    const crossList = [].concat(crossover || []).filter((c) => c && c.x != null).map((c) => ({ ...c, idx: resolveIndex(c.x, labels, true) })).filter((c) => c.idx >= 0);

    const draw = () => {
      const { s, w, h } = frame(el, heightOf(height));
      const all = series.flatMap((sr) => sr.values.filter((v) => v != null)).concat([].concat(reference || []).map((r) => r.value)).concat(crossList.map((c) => c.y).filter((v) => v != null));
      if (!all.length) return;
      const top = max ?? Math.max(...all), yt = yTicks || ticks(min ?? Math.min(0, ...all), top, 4), tick = tickFormat || format;
      const lastVal = series[0].values.filter((v) => v != null).at(-1);
      const padL = 12 + Math.max(...yt.map((v) => measure(s, tick(v), 12))), padB = 26, padR = endLabel && lastVal != null ? 10 + measure(s, format(lastVal), 12, 600) : 0;
      const plotW = Math.max(1, w - padL - padR);
      const x = (i) => (labels.length <= 1 ? padL + plotW / 2 : padL + (i * plotW) / (labels.length - 1));

      const peaks = [];
      series.forEach((sr, k) => sr.values.forEach((v, i) => {
        if (v != null && v > yt.at(-1) && (i === 0 || sr.values[i - 1] == null || sr.values[i - 1] <= yt.at(-1))) {
          let j = i, peak = v;
          while (j < sr.values.length && sr.values[j] != null && sr.values[j] > yt.at(-1)) { peak = Math.max(peak, sr.values[j]); j++; }
          peaks.push({ x: x(i), label: `${format(peak)} at ${labels[i]}`, colour: colourOf(sr, k) });
        }
      }));
      const crossNotes = crossList.map((c) => ({ x: x(c.idx), leader: x(c.idx), label: c.label || 'Crossover', short: c.short, colour: c.colour || css(el, '--chart-1', '#2f6fdf'), dash: '3 3', opacity: 0.7, weight: 600 }));

      const scale = (N) => { const padT = LANE(N.rows); return { padT, y: (v) => padT + (h - padT - padB) * (1 - (v - yt[0]) / (yt.at(-1) - yt[0])) }; };
      const linesAt = (y) => series.map((sr) => { const out = []; sr.values.forEach((v, i) => { if (v == null) { out.push(null); return; } const p = [x(i), y(Math.min(v, yt.at(-1)))]; const prev = out.at(-1); if (step && prev) out.push([p[0], prev[1]]); out.push(p); }); return out; }).concat([].concat(reference || []).map((r) => [[padL, y(r.value)], [w, y(r.value)]]));

      let N = prepNotes(s, annotations, x, w, [...peaks, ...crossNotes]), { padT, y } = scale(N), todayBox = null;
      if (today != null && todayLabel) {
        const cut = x(today), tw = measure(s, todayLabel, 11), lines = linesAt(y);
        const cand = [[cut + 4, h - padB - 6], [cut - 4 - tw, h - padB - 6], [cut + 4, padT + 11], [cut - 4 - tw, padT + 11]].map(([x0, b]) => ({ x0, x1: x0 + tw, y0: b - 9, y1: b + 2, base: b }));
        todayBox = cand.find((b) => b.x0 >= padL && b.x1 <= w && !hits(b, lines)) || null;
        if (!todayBox) { N = prepNotes(s, annotations, x, w, [...peaks, ...crossNotes, { x: cut, leader: cut, drawn: true, label: todayLabel }]); ({ padT, y } = scale(N)); }
      }

      const g = svg('g', {}, s);
      axes(g, el, { w, h, padL, padB, yt, y, labels, x, at: xAt, tick, activeIdx });
      notesUnder(g, el, N, { padT, h, padB });
      if (activeIdx >= 0) svg('line', { x1: x(activeIdx), x2: x(activeIdx), y1: padT, y2: h - padB, stroke: css(el, '--chart-1', '#2f6fdf'), 'stroke-width': 1.5, 'stroke-dasharray': '3 3', opacity: 0.55 }, g);

      series.forEach((sr, k) => {
        const col = colourOf(sr, k), dashAttr = sr.dash ? '5 4' : null;
        const pts = sr.values.map((v, i) => (v == null ? null : [x(i), y(Math.min(v, yt.at(-1)))]));
        const d = pts.reduce((acc, p, i) => (p ? acc + (acc && pts[i - 1] ? (step ? `L${p[0].toFixed(1)} ${pts[i - 1][1].toFixed(1)}L` : 'L') : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1) : acc), '');
        if (fill && k === 0) { const first = pts.find(Boolean), lastPt = [...pts].reverse().find(Boolean); if (first && lastPt) svg('path', { d: `${d}L${lastPt[0]} ${y(yt[0])}L${first[0]} ${y(yt[0])}Z`, fill: col, opacity: 0.12 }, g); }
        if (today == null) svg('path', { d, fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-dasharray': dashAttr, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
        else {
          const cut = x(today), id = 'c' + k + Math.random().toString(36).slice(2, 8), defs = svg('defs', {}, g);
          svg('rect', { x: 0, y: 0, width: cut, height: h }, svg('clipPath', { id: id + 'a' }, defs));
          svg('rect', { x: cut, y: 0, width: w, height: h }, svg('clipPath', { id: id + 'b' }, defs));
          svg('path', { d, fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-dasharray': dashAttr, 'stroke-linejoin': 'round', 'clip-path': `url(#${id}a)` }, g);
          svg('path', { d, fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-dasharray': '5 4', opacity: 0.8, 'clip-path': `url(#${id}b)` }, g);
          if (k === 0) { svg('line', { x1: cut, x2: cut, y1: padT, y2: h - padB, stroke: css(el, '--axis-ink', '#6b6b6b'), 'stroke-width': 1, opacity: 0.4 }, g); if (todayBox) text(g, todayLabel, { x: todayBox.x0, y: todayBox.base, 'font-size': 11, fill: css(el, '--axis-ink', '#6b6b6b') }); }
        }
        if (endLabel && k === 0) { const li = sr.values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).at(-1); if (li != null) text(g, format(sr.values[li]), { x: x(li) + 6, y: y(Math.min(sr.values[li], yt.at(-1))) + 4, 'font-size': 12, 'font-weight': 600, fill: css(el, '--ink', '#111') }); }
      });

      references(g, el, reference, { y, padL, w, lines: linesAt(y).slice(0, series.length) });
      notesOver(g, el, N, { padT, h, padB });

      const surf = css(el, '--surface', '#fff');
      if (activeIdx >= 0) {
        series.forEach((sr, k) => {
          const v = sr.values[activeIdx];
          if (v != null) svg('circle', { cx: x(activeIdx), cy: y(Math.min(v, yt.at(-1))), r: 4.5, fill: colourOf(sr, k), stroke: surf, 'stroke-width': 2 }, g);
        });
      }
      for (const c of crossList) {
        const cyVal = c.y != null ? c.y : Number.isInteger(c.idx) ? series[0].values[c.idx] : null;
        if (cyVal != null) svg('circle', { cx: x(c.idx), cy: y(Math.min(cyVal, yt.at(-1))), r: 5, fill: surf, stroke: c.colour || css(el, '--chart-1', '#2f6fdf'), 'stroke-width': 2 }, g);
      }

      const tip = tooltip(el);
      const rule = svg('line', { y1: padT, y2: h - padB, stroke: css(el, '--axis-ink', '#6b6b6b'), 'stroke-width': 1, opacity: 0 }, g);
      const dots = series.map((sr, k) => svg('circle', { r: 4, fill: surf, stroke: colourOf(sr, k), 'stroke-width': 2, opacity: 0 }, g));
      const hit = svg('rect', { x: padL, y: padT, width: Math.max(1, w - padL), height: Math.max(1, h - padT - padB), fill: 'transparent', style: onSelect ? 'cursor:pointer' : null }, s);

      let focusedIdx = activeIdx >= 0 ? activeIdx : 0, kbActive = false;
      const showAt = (i) => {
        if (i < 0 || i >= labels.length) return;
        focusedIdx = i;
        const cx = x(i);
        rule.setAttribute('x1', cx); rule.setAttribute('x2', cx); rule.setAttribute('opacity', 0.4);
        series.forEach((sr, k) => {
          const v = sr.values[i];
          dots[k].setAttribute('cx', cx); dots[k].setAttribute('cy', v == null ? -99 : y(Math.min(v, yt.at(-1)))); dots[k].setAttribute('opacity', v == null ? 0 : 1);
        });
        const matchedCross = crossList.find((c) => Math.round(c.idx) === i);
        const tipHeader = i === activeIdx ? `${labels[i]} (selected)` : String(labels[i]);
        renderTip(tip, tipHeader, series.map((sr, k) => ({ colour: colourOf(sr, k), value: sr.values[i] == null ? '\u2013' : format(sr.values[i]), label: series.length > 1 ? sr.name : '' })), matchedCross ? matchedCross.label : null);
        positionTip(tip, s, cx, w, 0);
        if (kbActive) {
          const parts = series.map((sr) => `${sr.name ? sr.name + ': ' : ''}${sr.values[i] == null ? 'no data' : format(sr.values[i])}`);
          if (matchedCross) parts.push(matchedCross.label);
          announce(el, `${tipHeader}: ${parts.join(', ')}`, onAnnounce);
        }
      };
      const hide = () => { tip.style.opacity = '0'; rule.setAttribute('opacity', 0); dots.forEach((d) => d.setAttribute('opacity', 0)); };
      const idxFromEv = (ev) => {
        const r = s.getBoundingClientRect();
        if (!r.width || labels.length <= 1) return 0;
        const px = ((ev.clientX - r.left) / r.width) * w;
        return Math.max(0, Math.min(labels.length - 1, Math.round(((px - padL) / plotW) * (labels.length - 1))));
      };
      const selectAt = (i) => onSelect && onSelect({ label: labels[i], index: i, values: series.map((sr) => ({ name: sr.name, value: sr.values[i] })) }, i);

      hit.addEventListener('pointermove', (ev) => showAt(idxFromEv(ev)));
      hit.addEventListener('pointerdown', (ev) => showAt(idxFromEv(ev)));
      hit.addEventListener('pointerleave', () => { if (!kbActive) hide(); });
      if (onSelect) hit.addEventListener('click', (ev) => selectAt(idxFromEv(ev)));
      bindScrubKeys(s, labels.length, () => focusedIdx, showAt, hide, onSelect ? selectAt : null, (v) => { kbActive = v; });

      const last = series[0].values.filter((v) => v != null).at(-1);
      s.setAttribute('aria-label', `${series.map((sr) => sr.name).join(', ')}, ${labels[0]} to ${labels.at(-1)}; latest ${last == null ? 'no data' : format(last)}. Use Left and Right arrow keys to inspect points.`);
    };

    draw(); watch(el, draw); settle(el, draw, gen);
    const lg = series.length > 1 ? legendEl(series.map((sr, k) => ({ label: sr.name, w: 16, draw: (sw) => svg('line', { x1: 0, x2: 16, y1: 6, y2: 6, stroke: colourOf(sr, k), 'stroke-width': 2, 'stroke-dasharray': sr.dash ? '4 3' : null }, sw) })), legend) : null;
    return { legend: lg };
  }

  function bars(el, { labels = [], values = [], format = fmt.int, tickFormat = null, height = 200, highlight = null, dim = [], colour, mutedColour, annotations, reference, xAt = null, onSelect = null, onAnnounce = null } = {}) {
    if (!el || !labels.length || !values.length) return;
    const gen = (el._gen = (el._gen || 0) + 1);
    el._fmt = format;
    const lit = (i) => highlight == null || (Array.isArray(highlight) ? highlight.includes(i) : highlight === i);

    const draw = () => {
      const { s, w, h } = frame(el, heightOf(height));
      const yt = ticks(0, Math.max(0, ...values, ...[].concat(reference || []).map((r) => r.value)), 4), tick = tickFormat || format;
      const padL = 12 + Math.max(...yt.map((v) => measure(s, tick(v), 12))), padB = 26;
      const band = (w - padL) / values.length, bw = Math.max(2, band * 0.62);
      const x = (i) => padL + band * i + band / 2;
      const N = prepNotes(s, annotations, x, w), padT = LANE(N.rows);
      const y = (v) => padT + (h - padT - padB) * (1 - v / yt.at(-1));
      const g = svg('g', {}, s);
      axes(g, el, { w, h, padL, padB, yt, y, labels, x, band: true, at: xAt, tick });
      notesUnder(g, el, N, { padT, h, padB });
      for (const it of N.items) if (it.at != null && values[it.at] != null) it.end = y(values[it.at]) - 4;

      const main = colour || css(el, '--chart-1', '#2f6fdf'), muted = mutedColour || css(el, '--chart-muted', '#c9c9c9'), ink = css(el, '--ink', '#111');
      const hoverBand = svg('rect', { x: 0, y: padT, width: band, height: Math.max(0, h - padT - padB), fill: ink, opacity: 0, rx: 3 }, g);

      values.forEach((v, i) => {
        const r = svg('rect', { x: x(i) - bw / 2, y: y(v), width: bw, height: Math.max(0, y(0) - y(v)), fill: lit(i) ? main : muted, opacity: dim.includes(i) ? 0.45 : null, 'shape-rendering': 'crispEdges' }, g);
        titled(r, `${labels[i]}: ${format(v)}`);
      });

      const focusRing = svg('rect', { x: 0, y: 0, width: 0, height: 0, fill: 'none', stroke: ink, 'stroke-width': 1.5, opacity: 0, rx: 1 }, g);
      references(g, el, reference, { y, padL, w, boxes: values.map((v, i) => ({ x0: x(i) - bw / 2, x1: x(i) + bw / 2, y0: y(v), y1: y(0) })) });
      notesOver(g, el, N, { padT, h, padB });

      const tip = tooltip(el), hitLayer = svg('g', {}, s);
      let focusedIdx = typeof highlight === 'number' && highlight >= 0 && highlight < values.length ? highlight : Array.isArray(highlight) && highlight.length && highlight[0] >= 0 && highlight[0] < values.length ? highlight[0] : 0;
      let kbActive = false;

      const showAt = (i) => {
        if (i < 0 || i >= values.length) return;
        focusedIdx = i;
        const bx = x(i) - bw / 2, by = y(values[i]), bh = Math.max(0, y(0) - by);
        hoverBand.setAttribute('x', padL + band * i); hoverBand.setAttribute('opacity', 0.06);
        focusRing.setAttribute('x', bx - 1.5); focusRing.setAttribute('y', Math.max(padT, by - 1.5)); focusRing.setAttribute('width', bw + 3); focusRing.setAttribute('height', bh + 3); focusRing.setAttribute('opacity', 0.55);
        renderTip(tip, String(labels[i]), [{ colour: lit(i) ? main : muted, value: format(values[i]), label: '' }], onSelect ? 'Click or press Enter to filter' : null);
        positionTip(tip, s, x(i), w, Math.max(0, by - 8));
        if (kbActive) announce(el, `${labels[i]}: ${format(values[i])}${onSelect ? '. Press Enter to filter' : ''}`, onAnnounce);
      };
      const hide = () => { tip.style.opacity = '0'; hoverBand.setAttribute('opacity', 0); focusRing.setAttribute('opacity', 0); };
      const selectAt = (i) => onSelect && onSelect({ label: labels[i], value: values[i], index: i }, i);

      values.forEach((_, i) => {
        const hit = svg('rect', { x: padL + band * i, y: padT, width: band, height: Math.max(1, h - padT - padB), fill: 'transparent', style: onSelect ? 'cursor:pointer' : null }, hitLayer);
        hit.addEventListener('pointerenter', () => showAt(i));
        hit.addEventListener('pointerdown', () => showAt(i));
        if (onSelect) hit.addEventListener('click', () => selectAt(i));
      });
      hitLayer.addEventListener('pointerleave', () => { if (!kbActive) hide(); });
      bindScrubKeys(s, values.length, () => focusedIdx, showAt, hide, onSelect ? selectAt : null, (v) => { kbActive = v; });

      s.setAttribute('aria-label', `${labels.length} bars from ${labels[0]} to ${labels.at(-1)}; highest ${format(Math.max(...values))}. Use Left and Right arrow keys to inspect bars${onSelect ? ' and Enter to select' : ''}.`);
    };

    draw(); watch(el, draw); settle(el, draw, gen);
  }

  function watch(el, draw) {
    if (!('ResizeObserver' in window)) return;
    if (el._ro) el._ro.disconnect();
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 4) { w = el.clientWidth; draw(); } });
    ro.observe(el);
    el._ro = ro;
  }

  window.Charts = { line, bars, ticks, fmt };
})();
