// Core of the split-ticket / short-start miner (TICK-P07-01). Pure: takes a fare book, trains and validity rules and
// returns ranked rows, so tests can run it on small fakes. Every option is priced on ONE concrete train each way and
// compared with the cheapest ordinary ticket valid on those same trains, so nothing relies on a different departure.

export const WINDOWS = [
  // out / ret choose trains by when they leave their first app station; outBy / retBy are the latest the passenger can board
  // and still be in that pay as you go period (peak is 06:30-09:30 and 16:00-19:00)
  { id: 'Weekday Peak', out: [420, 539], ret: [1020, 1109], outBy: 569, retBy: 1139 },
  { id: 'Weekday Off-Peak', out: [600, 689], ret: [870, 929], outBy: 959, retBy: 959 },
  { id: 'Weekday Super Off-Peak', out: [780, 899], ret: [1170, 1290], outBy: 959, retBy: 1439 },
];
export const RETURN = 'Return (Same Day)';
export const SINGLE = 'Single (One-Way)';
const U12 = '0790';
const MIN_SAVING = 10; // pence
const MAX_LEGS = 4;

export const hhmm = (m) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const pounds = (p) => Math.round(p) / 100;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const callIdx = (train, crs) => train.calls.findIndex((c) => c.crs === crs);
const bothWays = (c) => c.pickUp && c.setDown;

/** One example per distinct operator + stopping pattern leaving `i` in the window (latest one, so time bars bite least). */
export function representativeTrains(trains, [from, to], anchor) {
  const groups = new Map();
  for (const t of trains) {
    const first = t.calls.find((c) => anchor.has(c.crs) && c.dep != null && c.pickUp);
    if (!first || first.dep < from || first.dep > to) continue;
    const key = `${t.toc}|${t.calls.map((c) => c.crs).join('.')}`;
    const prev = groups.get(key);
    if (!prev || first.dep > prev.dep || (first.dep === prev.dep && t.uid < prev.train.uid)) {
      groups.set(key, { train: t, dep: first.dep });
    }
  }
  return [...groups.entries()].sort((a, b) => byText(a[0], b[0])).map(([, g]) => g.train);
}

/** Return train of the same operator, in the return window, covering the most of the outward train's stations. */
export function matchReturnTrain(out, trains, [from, to], anchor) {
  const order = new Map(out.calls.map((c, i) => [c.crs, i]));
  let best = null;
  for (const t of trains) {
    if (t.toc !== out.toc) continue;
    const shared = t.calls.filter((c) => order.has(c.crs));
    const app = shared.filter((c) => anchor.has(c.crs));
    if (app.length < 2) continue;
    if (shared.some((c, k) => k && order.get(c.crs) >= order.get(shared[k - 1].crs))) continue;
    if (app[0].dep == null || app[0].dep < from || app[0].dep > to) continue;
    const score = app.length * 1000 + shared.length;
    if (!best || score > best.score || (score === best.score && t.uid < best.train.uid)) best = { train: t, score };
  }
  return best?.train ?? null;
}

/**
 * Prices tickets for a passenger riding `out` from i to j (and `ret` back). `a`/`b` are the stations printed on the ticket,
 * which differ from the boarding/alighting stations for short-starts; the ticket must then be valid over both stretches.
 */
export function createPricer({ book, validity, out, ret }) {
  const cache = new Map();
  // `lenient` also accepts tickets the data cannot rule out. Only the ordinary ticket we compare against is priced that way,
  // so gaps in the data shrink a saving and never invent one.
  const okOn = (f, direction, train, fromIdx, toIdx, lenient = false) => {
    if (fromIdx < 0 || toIdx <= fromIdx) return false;
    const pass = (v) => v.ok || (lenient && !!v.unsure);
    return (
      pass(validity.routeValid({ route: f.route, train, fromIdx, toIdx })) &&
      pass(validity.ticketValid({ restriction: f.restriction, ticket: f.ticket, route: f.route, direction, train, fromIdx, toIdx }))
    );
  };

  /** All valid tickets a -> b, on out calls [i, j]; `dest` overrides the printed destination with an NLC such as 0790. */
  function valid(i, j, dest, lenient) {
    const key = `${i}|${j}|${dest}|${lenient}`;
    if (cache.has(key)) return cache.get(key);
    const a = out.calls[i].crs;
    const b = out.calls[j].crs;
    const to = dest || b;
    const ri = ret ? callIdx(ret, b) : -1;
    const rj = ret ? callIdx(ret, a) : -1;
    const fwd = book.fares(a, to);
    const res = {
      singles: fwd.filter((f) => f.type === 'S' && okOn(f, 'O', out, i, j, lenient)),
      returns: ret ? fwd.filter((f) => f.type === 'R' && okOn(f, 'O', out, i, j, lenient) && okOn(f, 'R', ret, ri, rj, lenient)) : [],
      backs: ret ? book.fares(to, a).filter((f) => f.type === 'S' && okOn(f, 'O', ret, ri, rj, lenient)) : [],
    };
    cache.set(key, res);
    return res;
  }
  const min = (list, pred) =>
    list.reduce((m, f) => (pred(f) && (!m || f.pence < m.pence || (f.pence === m.pence && f.ticket < m.ticket)) ? f : m), null);

  /** Cheapest way to cover a -> b (and back): { pence, fares } or null. */
  function cheapest(i, j, { journeyType, dest = null, accept = () => true, lenient = false }) {
    const v = valid(i, j, dest, lenient);
    const s = min(v.singles, accept);
    if (journeyType === SINGLE) {
      return s && { pence: s.pence, fares: [s] };
    }
    const r = min(v.returns, accept);
    const back = min(v.backs, accept);
    const two = s && back ? { pence: s.pence + back.pence, fares: [s, back] } : null;
    if (r && (!two || r.pence <= two.pence)) return { pence: r.pence, fares: [r] };
    return two;
  }
  return { cheapest, okOn };
}

/** Cheapest chain of 2..MAX_LEGS tickets over stations where the trains really stop. */
export function bestSplit(pricer, out, ret, i, j, journeyType) {
  const stops = [i];
  for (let k = i + 1; k < j; k++) {
    if (!bothWays(out.calls[k])) continue;
    if (ret) {
      const r = ret.calls.find((c) => c.crs === out.calls[k].crs);
      if (!r || !bothWays(r)) continue;
    }
    stops.push(k);
  }
  stops.push(j);
  const n = stops.length;
  if (n < 3) return null;
  let layer = new Map([[0, { pence: 0, legs: [] }]]);
  let best = null;
  for (let legs = 1; legs <= MAX_LEGS; legs++) {
    const next = new Map();
    for (const [p, st] of layer) {
      for (let q = p + 1; q < n; q++) {
        if (p === 0 && q === n - 1) continue; // that is the direct ticket
        const c = pricer.cheapest(stops[p], stops[q], { journeyType });
        if (!c) continue;
        const pence = st.pence + c.pence;
        if (!next.has(q) || pence < next.get(q).pence) {
          next.set(q, { pence, legs: [...st.legs, { i: stops[p], j: stops[q], ...c }] });
        }
      }
    }
    const done = next.get(n - 1);
    // A further split has to earn its keep, so ties go to fewer tickets
    if (done && legs > 1 && (!best || done.pence < best.pence)) best = done;
    next.delete(n - 1);
    layer = next;
  }
  return best;
}

/**
 * @param {{ book, validity, trains, stations: {name,crs,route,routes,order}[], nameOf, bojByRestriction, calculatorBest, paygPrice, tfl }} ctx
 * `paygPrice(input)` is the contactless price in pence, null where contactless is not accepted at both ends, or undefined
 * where it is accepted but the price is not known.
 * `bojByRestriction[code] === true` means the official restriction page was read and has no break of journey bar.
 */
export function mineAnomalies(ctx) {
  const { book, validity, trains, stations, nameOf, bojByRestriction, calculatorBest, paygPrice, tfl, routeLabels, limit = 25 } = ctx;
  const app = new Map(stations.map((s) => [s.crs, s]));
  const anchor = new Set(app.keys());
  const found = { shortStarts: new Map(), splits: new Map(), operatorGaps: new Map(), superSplits: new Map() };
  const pairs = new Set();
  const index = new Map(); // "OOO-DDD|window|type" -> cheapest through ticket and cheapest split on any train checked
  const unknownBoj = new Map();
  const runs = new Map(); // "A|B" -> operators running A to B direct

  for (const t of trains) {
    for (let i = 0; i < t.calls.length; i++) {
      if (!anchor.has(t.calls[i].crs) || !t.calls[i].pickUp) continue;
      for (let j = i + 1; j < t.calls.length; j++) {
        if (!anchor.has(t.calls[j].crs) || !t.calls[j].setDown) continue;
        const k = `${t.calls[i].crs}|${t.calls[j].crs}`;
        if (!runs.has(k)) runs.set(k, new Set());
        runs.get(k).add(t.toc);
      }
    }
  }

  const bojOk = (fares) =>
    fares.every((f) => {
      if (!f.boj.out || (f.type === 'R' && !f.boj.ret)) return false;
      if (!f.restriction) return true;
      if (bojByRestriction[f.restriction] === undefined) unknownBoj.set(f.restriction, (unknownBoj.get(f.restriction) || 0) + 1);
      return bojByRestriction[f.restriction] === true;
    });
  const ticketText = (fares) =>
    fares.length === 2 && fares[0].name !== fares[1].name
      ? `${fares[0].name} + ${fares[1].name}`
      : `${fares.length === 2 ? '2 x ' : ''}${fares[0].name} (${fares[0].ticket})`;
  // The feed calls the unrestricted London area route "."
  const ROUTE_TEXT = {
    '': 'Any Permitted', '.': 'Any Permitted', AVANTI: 'Avanti only', 'GTNRTHRN&THMLINK': 'Great Northern & Thameslink only',
  };
  const routeText = (name) =>
    ROUTE_TEXT[name || ''] || name.toLowerCase().replace(/(^|[\s/&])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const railLeg = (from, to, c) => ({
    from,
    to,
    ticket: ticketText(c.fares),
    price: pounds(c.pence),
    kind: 'rail',
    restriction: [...new Set(c.fares.map((f) => f.restriction).filter(Boolean))].join(' / '),
    routeName: [...new Set(c.fares.map((f) => routeText(validity.routeInfo(f.route).name)))].join(' / '),
  });
  // Tapping in is the obvious alternative, so a row must beat it too, and its saving is measured from whichever is cheaper.
  // Where contactless works but its price is unknown we cannot claim a saving at all.
  const paygCache = new Map();
  const paygPriceFor = (input) => {
    const k = JSON.stringify(input);
    if (!paygCache.has(k)) paygCache.set(k, paygPrice(input));
    return paygCache.get(k);
  };
  const againstPayg = (row) => {
    const payg = paygPriceFor(row.input);
    if (payg === undefined) return null;
    const best = Math.round(row.best.price * 100);
    const direct = Math.round(row.direct.price * 100);
    if (payg === null || payg >= direct) return row;
    if (payg - best < MIN_SAVING) return null;
    return {
      ...row,
      direct: { ticket: 'Contactless pay as you go', price: pounds(payg) },
      saving: pounds(payg - best),
      pct: Math.round(((payg - best) / payg) * 10000) / 100,
    };
  };
  // For the calculator: every split, including ones where the contactless price is unknown (the page says to compare)
  const indexSplit = (key, row) => {
    const payg = paygPriceFor(row.input);
    const pence = Math.round(row.best.price * 100);
    if (payg != null && payg - pence < MIN_SAVING) return;
    const entry = index.get(key);
    if (!entry.split || pence < entry.split.pence) entry.split = { pence, row, checkPayg: payg === undefined };
  };
  const keep = (bucket, key, found0) => {
    // An operator gap compares two tickets, so contactless only rules it out; it never becomes the dearer side
    const row = againstPayg(found0) && (bucket === 'operatorGaps' ? found0 : againstPayg(found0));
    if (!row) return;
    const prev = found[bucket].get(key);
    if (!prev || row.saving > prev.saving || (row.saving === prev.saving && row.best.price < prev.best.price)) {
      found[bucket].set(key, row);
    }
  };
  const corridor = (o, d) => {
    const shared = o.routes.filter((r) => d.routes.includes(r));
    return shared[0] || (o.routes.includes('MML') || d.routes.includes('MML') ? 'TL' : o.route);
  };

  for (const win of WINDOWS) {
    for (const out of representativeTrains(trains, win.out, anchor)) {
      const ret = matchReturnTrain(out, trains, win.ret, anchor);
      for (const journeyType of ret ? [RETURN, SINGLE] : [SINGLE]) {
        const back = journeyType === RETURN ? ret : null;
        const pricer = createPricer({ book, validity, out, ret: back });
        for (let i = 0; i < out.calls.length; i++) {
          const o = app.get(out.calls[i].crs);
          if (!o || !out.calls[i].pickUp || out.calls[i].dep == null || out.calls[i].dep > win.outBy) continue;
          for (let j = i + 1; j < out.calls.length; j++) {
            const d = app.get(out.calls[j].crs);
            if (!d || !out.calls[j].setDown || (o.order === 1 && d.order === 1)) continue;
            const bi = back ? callIdx(back, d.crs) : -1;
            const bj = back ? callIdx(back, o.crs) : -1;
            if (back && !(bi >= 0 && bj > bi && back.calls[bi].pickUp && back.calls[bj].setDown)) continue;
            if (back && !(back.calls[bi].dep <= win.retBy)) continue;
            const direct = pricer.cheapest(i, j, { journeyType, lenient: true });
            if (!direct) continue;
            pairs.add(`${o.crs}|${d.crs}`);

            const route = corridor(o, d);
            const base = (to, directPence, directTicket, best, rules, bestPence) => ({
              from: o.name,
              to,
              fromCrs: o.crs,
              toCrs: d.crs,
              routeLabel: routeLabels[route] || route,
              window: win.id,
              journeyType,
              operator: tfl.tocName(out.toc),
              exampleTrain: {
                dep: hhmm(out.calls[i].dep),
                from: o.crs,
                to: d.crs,
                returnDep: back ? hhmm(back.calls[bi].dep) : null,
              },
              direct: { ticket: directTicket, price: pounds(directPence) },
              best: { price: pounds(bestPence), legs: best },
              saving: pounds(directPence - bestPence),
              pct: Math.round(((directPence - bestPence) / directPence) * 10000) / 100,
              rules,
              input: {
                from: o.name,
                to,
                railcard: 'None',
                travelWindow: win.id,
                journeyType,
                londonZones: 'None (Terminus only)',
                daysLabel: '1 day',
              },
            });
            const key = (extra) => `${o.crs}|${d.crs}|${win.id}|${journeyType}|${extra}`;

            // 1. Short-start / finish-short: same train, ticket printed from further out or to further on
            const shorts = [];
            const consider = (a, b, dest, ref, shortKind, toName) => {
              if (dest && !out.calls[b].setDown) return;
              const alt = pricer.cheapest(a, b, { journeyType, dest, accept: (f) => bojOk([f]) });
              if (!alt || ref.pence - alt.pence < MIN_SAVING) return;
              // The time bar must also be met at the stations actually used, not only those printed
              const actual = alt.fares.every((f, k) =>
                k === 0
                  ? pricer.okOn(f, 'O', out, i, j) && (f.type !== 'R' || pricer.okOn(f, 'R', back, bi, bj))
                  : pricer.okOn(f, 'O', back, bi, bj)
              );
              if (actual) shorts.push({ a, b, alt, ref, shortKind, toName });
            };
            for (let x = 0; x < i; x++) consider(x, j, null, direct, 'start', d.name);
            for (let y = j + 1; y < out.calls.length; y++) consider(i, y, null, direct, 'finish', d.name);
            const zonal = d.order === 1 ? pricer.cheapest(i, j, { journeyType, dest: U12, lenient: true }) : null;
            if (d.order === 1) {
              consider(i, j, U12, direct, 'finish', d.name);
              if (zonal) for (let x = 0; x < i; x++) consider(x, j, U12, zonal, 'start', 'TfL Zone 2');
            }
            shorts.sort((p, q) => q.ref.pence - q.alt.pence - (p.ref.pence - p.alt.pence) || q.a - p.a || p.b - q.b);
            for (const s of shorts.filter((v, k, all) => all.findIndex((w) => w.toName === v.toName) === k)) {
              const u12 = s.toName === 'TfL Zone 2' || (s.shortKind === 'finish' && s.a === i && s.b === j);
              const pa = nameOf(out.calls[s.a].crs);
              const pb = u12 ? 'Zones 1-2 Tube/DLR' : nameOf(out.calls[s.b].crs);
              const row = base(
                s.toName, s.ref.pence, ticketText(s.ref.fares), [railLeg(pa, pb, s.alt)],
                [
                  s.shortKind === 'start'
                    ? `Buy from ${pa} but board at ${o.name}. Break of journey is allowed on this ticket, so starting late is fine.`
                    : `Buy to ${pb} but leave at ${d.name}. Break of journey is allowed on this ticket, so finishing early is fine.`,
                  ...(back ? ['The same applies in reverse on the way back.'] : []),
                  ...(s.alt.fares.some((f) => f.restriction)
                    ? ['Time limits also count from the station printed on the ticket; the example trains meet them at both.']
                    : []),
                ],
                s.alt.pence
              );
              keep('shortStarts', key(s.toName), { ...row, shortKind: s.shortKind, boj: { out: true, ret: !!back } });
            }

            // 2. Splits at stations both trains call at
            const indexKey = `${o.crs}-${d.crs}|${win.id}|${journeyType}`;
            if (!(index.get(indexKey)?.through <= direct.pence)) {
              index.set(indexKey, { ...index.get(indexKey), through: direct.pence, throughTicket: ticketText(direct.fares) });
            }
            const split = bestSplit(pricer, out, back, i, j, journeyType);
            if (split && direct.pence - split.pence >= MIN_SAVING) {
              const at = split.legs.slice(0, -1).map((l) => nameOf(out.calls[l.j].crs));
              const row = base(
                d.name, direct.pence, ticketText(direct.fares),
                split.legs.map((l) => railLeg(nameOf(out.calls[l.i].crs), nameOf(out.calls[l.j].crs), l)),
                [
                  `Your train must call at ${at.join(', ')} (National Rail Conditions of Travel 14.2). You can stay in your seat.`,
                  'Carry every ticket and check each one is valid on your train.',
                ],
                split.pence
              );
              keep('splits', key(''), row);
              indexSplit(indexKey, row);
            }

            // 3. Operator-only ticket against the cheapest ticket any operator accepts
            const tocs = (f) => validity.routeInfo(f.route).tocsOnly;
            const anyOp = pricer.cheapest(i, j, { journeyType, accept: (f) => !tocs(f), lenient: true });
            const only = pricer.cheapest(i, j, { journeyType, accept: (f) => !!tocs(f) });
            const running = [...(runs.get(`${o.crs}|${d.crs}`) || [])].sort();
            if (anyOp && only && anyOp.pence - only.pence >= MIN_SAVING) {
              const cheap = tocs(only.fares[0]).filter((t) => only.fares.every((f) => tocs(f).includes(t)));
              const dear = running.filter((t) => !cheap.includes(t));
              if (dear.length) {
                const names = cheap.filter((t) => running.includes(t)).map(tfl.tocName);
                const dearNames = dear.map(tfl.tocName);
                keep('operatorGaps', key(''), {
                  ...base(
                    d.name, anyOp.pence, ticketText(anyOp.fares), [railLeg(o.name, d.name, only)],
                    [`Only valid on ${names.join(' and ')} trains. Do not board ${dearNames.join(' or ')} with it.`],
                    only.pence
                  ),
                  operatorsCheap: names,
                  operatorsDear: dearNames,
                });
              }
            }

            // 4. Cheapest combination into Zone 1-2: rail ticket(s), then pay as you go, with OSIs
            if (d.order === 1 && o.order > 1) {
              const peak = win.id === 'Weekday Peak';
              const trips = back ? 2 : 1;
              for (const target of ['TfL Zone 1', 'TfL Zone 2']) {
                const z = target === 'TfL Zone 1' ? 1 : 2;
                const tube = (zone) => tfl.tube(zone, z, peak, trips);
                const normal = [{ pence: direct.pence + tube(1), text: `${ticketText(direct.fares)} + Tube` }];
                if (zonal) normal.push({ pence: zonal.pence, text: `${ticketText(zonal.fares)} incl. Zones 1-2` });
                normal.sort((p, q) => p.pence - q.pence);
                const railTo = (k) => {
                  const one = pricer.cheapest(i, k, { journeyType });
                  const many = bestSplit(pricer, out, back, i, k, journeyType);
                  if (!one && !many) return null;
                  return many && (!one || many.pence < one.pence) ? many : { pence: one.pence, legs: [{ i, j: k, ...one }] };
                };
                const options = [];
                const add = (rail, legs, pence, rules) => options.push({
                  pence: rail.pence + pence,
                  legs: [...rail.legs.map((l) => railLeg(nameOf(out.calls[l.i].crs), nameOf(out.calls[l.j].crs), l)), ...legs],
                  rules: rail.legs.length > 1 ? [...rules, 'The train must call at each split station.'] : rules,
                });
                const payg = (from, pence, ticket) => ({
                  from, to: target, ticket, price: pounds(pence), kind: 'payg', restriction: '', routeName: 'Contactless or Oyster',
                });
                const full = railTo(j);
                if (full) add(full, [payg(d.name, tube(1), 'Tube pay as you go')], tube(1), [`Touch in for the Tube at ${d.name}.`]);
                for (let k = i + 1; k < j; k++) {
                  const c = out.calls[k];
                  const hub = tfl.hubs[c.crs];
                  if (!hub || !bothWays(c)) continue;
                  if (back && !back.calls.some((r) => r.crs === c.crs && bothWays(r))) continue;
                  const rail = railTo(k);
                  if (!rail) continue;
                  const stn = nameOf(c.crs);
                  if (hub.tube) {
                    const p = tube(hub.zone);
                    add(rail, [payg(hub.tube, p, 'Tube pay as you go')], p,
                      [`Change to the Tube at ${hub.tube === stn ? stn : `${hub.tube}, a short walk from ${stn}`}.`]);
                  }
                  const mixed = tfl.mixed(hub.zone, peak, trips);
                  if (mixed != null) {
                    const osi = tfl.osi(d.crs);
                    add(rail, [
                      payg(stn, mixed, 'National Rail + Tube through fare'),
                      ...(osi ? [{ from: osi.from, to: osi.to, ticket: `Walk within ${osi.mins} minutes`, price: 0, kind: 'osi', restriction: '', routeName: 'Out-of-station interchange' }] : []),
                    ], mixed, [
                      `Leave the train at ${stn}, touch in, and catch a later one to ${d.name}.`,
                      'Touching out and into the Tube in time keeps it one pay as you go journey.',
                    ]);
                  }
                }
                options.sort((p, q) => p.pence - q.pence || p.legs.length - q.legs.length);
                const best = options[0];
                if (!best || best.legs.length < 2 || normal[0].pence - best.pence < MIN_SAVING) continue;
                const row = base(target, normal[0].pence, normal[0].text, best.legs, best.rules, best.pence);
                const calc = calculatorBest(row.input);
                if (calc != null && best.pence >= calc) continue; // the calculator already knows something as cheap
                keep('superSplits', key(target), row);
              }
            }
          }
        }
      }
    }
  }

  const rank = (map, trick) => {
    const rows = [...map.entries()].sort(
      (a, b) => b[1].saving - a[1].saving || b[1].pct - a[1].pct || byText(a[0], b[0])
    );
    const seen = new Set();
    const picked = [];
    for (const [, r] of rows) {
      const k = trick(r);
      if (seen.has(k)) continue;
      seen.add(k);
      picked.push(r);
    }
    return { total: rows.length, rows: picked.slice(0, limit).map((r, n) => ({ rank: n + 1, ...r })) };
  };
  // One row per journey, whichever way round it is travelled
  const trick = (r) => `${[r.from, r.to].sort().join('|')}`;
  const ranked = Object.fromEntries(Object.entries(found).map(([k, m]) => [k, rank(m, trick)]));
  return {
    totals: Object.fromEntries(Object.entries(ranked).map(([k, v]) => [k, v.total])),
    pairs: pairs.size,
    unknownBoj: Object.fromEntries([...unknownBoj].sort((a, b) => byText(a[0], b[0]))),
    ...Object.fromEntries(Object.entries(ranked).map(([k, v]) => [k, v.rows])),
    splitIndex: [...index.entries()]
      .filter(([, e]) => e.split && e.through - e.split.pence >= MIN_SAVING)
      .sort((a, b) => byText(a[0], b[0])),
    all: Object.fromEntries(Object.entries(found).map(([k, m]) => [k, [...m.values()]])),
  };
}
