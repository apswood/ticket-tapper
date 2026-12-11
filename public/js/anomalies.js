// Fare anomaly scan: evaluates every station pair in the dataset for every travel window and journey type
// (adult, no Railcard, terminus only, one day) and ranks the cases where the best option beats the cheapest
// direct fare by the biggest margin, e.g. a ticket from further down the line that costs less (start / finish
// short), a PAYG + rail split, a Day Travelcard or Contactless beating a plain return.
// Pure and deterministic: scripts/build-anomalies.mjs writes the result to anomalies-data.js, and the tests
// check that file is up to date.
import { STATIONS, STATION_BY_NAME, FARES_DB, TRAVEL_WINDOWS, ROUTE_META } from './data.js';
import { evaluateJourney, round2 } from './engine.js';
import { savingBarHtml, emptyStateHtml } from './ui-utils.js';

const KIND_LABELS = {
  'start-short': 'Cheaper longer journey',
  'split-payg': 'Split ticket (PAYG + rail)',
  travelcard: 'Travelcard beats a plain return',
  contactless: 'Contactless beats paper',
};

function anomalyKind(res) {
  const id = res.winner.id;
  if (id === 'split') {
    return (res.fromStn.order === 0 || res.toStn.order === 0) && res.winner.fare?.lowOrder !== 0
      ? 'split-payg'
      : 'start-short';
  }
  return id;
}


/**
 * @param {{ limit?: number, alsoLimit?: number }} [opts]
 * @returns {{ meta: object, anomalies: object[] }}
 */
export function computeFareAnomalies({ limit = 5, alsoLimit = 6 } = {}) {
  const stations = STATIONS;
  const windows = TRAVEL_WINDOWS.filter((w) => !w.mixed).map((w) => w.id);
  const journeyTypes = ['Return (Same Day)', 'Single (One-Way)'];
  let pairs = 0;
  let evaluations = 0;
  const groups = new Map();

  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const a = stations[i];
      const b = stations[j];
      // Describe each pair from the outer end towards London
      const from = a.order >= b.order ? a : b;
      const to = from === a ? b : a;
      pairs += 1;
      for (const travelWindow of windows) {
        for (const journeyType of journeyTypes) {
          const input = {
            from: from.name,
            to: to.name,
            railcard: 'None',
            travelWindow,
            journeyType,
            londonZones: 'None (Terminus only)',
            daysLabel: '1 day',
          };
          let res;
          try {
            res = evaluateJourney(input, { month: 6 });
          } catch {
            continue;
          }
          evaluations += 1;
          const direct = res.options[0];
          const best = res.winner;
          if (!best || best.id === 'direct' || direct.daily == null || best.daily == null) continue;
          const saving = round2(direct.daily - best.daily);
          if (saving < 0.05) continue;

          const kind = anomalyKind(res);
          // One entry per trick: the same cheaper ticket (or the same PAYG/Travelcard at the same outer station)
          const key = `${kind}|${best.fare ? best.fare.id : `${best.ticket}|${from.name}`}`;
          const candidate = {
            kind,
            kindLabel: KIND_LABELS[kind],
            from: from.name,
            to: to.name,
            route: res.route,
            routeLabel: ROUTE_META[res.route]?.label || res.route,
            travelWindow,
            journeyType,
            direct: { ticket: direct.ticket, operator: direct.operator, route: direct.route, daily: direct.daily },
            best: { id: best.id, label: best.shortLabel, ticket: best.ticket, operator: best.operator, route: best.route, daily: best.daily },
            saving,
            pct: round2((saving / direct.daily) * 100),
            input,
          };
          const g = groups.get(key);
          if (!g) {
            groups.set(key, { top: candidate, also: new Map() });
            continue;
          }
          const better =
            candidate.saving > g.top.saving ||
            (candidate.saving === g.top.saving && candidate.pct > g.top.pct);
          const loser = better ? g.top : candidate;
          if (better) g.top = candidate;
          // Other stations where the same trick works (largest saving per station)
          if (loser.from !== g.top.from) {
            const prev = g.also.get(loser.from);
            if (!prev || loser.saving > prev) g.also.set(loser.from, loser.saving);
          }
          g.also.delete(g.top.from);
        }
      }
    }
  }

  const ranked = [...groups.values()]
    .map((g) => ({
      ...g.top,
      alsoFrom: [...g.also.entries()]
        .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'en-GB'))
        .slice(0, alsoLimit)
        .map(([station, saving]) => ({ station, saving })),
    }))
    .sort((x, y) => y.saving - x.saving || y.pct - x.pct || x.from.localeCompare(y.from, 'en-GB'));

  const routeGaps = computeRouteGaps();
  const zonal = computeZonalBeatsPayg({ limit });
  return {
    routeGaps: routeGaps.gaps,
    zonalBeatsPayg: zonal.entries,
    meta: {
      routeGroups: routeGaps.groups,
      zonalGroups: zonal.groups,
      stations: stations.length,
      pairs,
      travelWindows: windows.length,
      journeyTypes: journeyTypes.length,
      evaluations,
      anomalyGroups: ranked.length,
      basis: 'Adult, no Railcard, terminus to terminus, one day',
    },
    anomalies: ranked.slice(0, limit).map((a, idx) => ({ rank: idx + 1, ...a })),
  };
}

/**
 * Limited Zones 1-2 Tube/DLR through-tickets (NLC 0790) that beat Contactless PAYG ("tapping"):
 * includes one single Underground/DLR trip in Zones 1-2 each way (not unlimited like a Travelcard
 * or Contactless daily cap), keeps the largest saving per outer station, and ranks by saving.
 */
export function computeZonalBeatsPayg({ limit = 5 } = {}) {
  const windows = TRAVEL_WINDOWS.filter((w) => !w.mixed).map((w) => w.id);
  const byStation = new Map();
  let compared = 0;

  for (const stn of STATIONS) {
    if (stn.order < 2 || !stn.contactlessValid) continue;
    for (const travelWindow of windows) {
      const input = {
        from: stn.name,
        to: 'TfL Zone 2',
        railcard: 'None',
        travelWindow,
        journeyType: 'Return (Same Day)',
        londonZones: 'None (Terminus only)',
        daysLabel: '1 day',
      };
      let res;
      try {
        res = evaluateJourney(input, { month: 6 });
      } catch {
        continue;
      }
      const direct = res.options[0];
      const payg = res.options[3];
      if (!direct?.fare || direct.fare.origin !== 'TfL Zone 2' || direct.daily == null || payg?.daily == null) {
        continue;
      }
      compared += 1;
      const saving = round2(payg.daily - direct.daily);
      if (saving < 0.05) continue;
      const entry = {
        from: stn.name,
        to: 'TfL Zone 2',
        route: res.route,
        routeLabel: ROUTE_META[res.route]?.label || res.route,
        travelWindow,
        journeyType: 'Return (Same Day)',
        validityCode: direct.fare.validityCode || '',
        ticket: {
          name: direct.ticket,
          operator: direct.operator,
          daily: direct.daily,
        },
        payg: {
          label: payg.ticket,
          daily: payg.daily,
        },
        saving,
        pct: round2((saving / payg.daily) * 100),
        input,
      };
      const prev = byStation.get(stn.name);
      if (!prev || entry.saving > prev.saving || (entry.saving === prev.saving && entry.pct > prev.pct)) {
        byStation.set(stn.name, entry);
      }
    }
  }

  const entries = [...byStation.values()]
    .sort((x, y) => y.saving - x.saving || y.pct - x.pct || x.from.localeCompare(y.from, 'en-GB'))
    .slice(0, limit)
    .map((e, idx) => ({ rank: idx + 1, ...e }));
  return { groups: compared, entries };
}

/**
 * Same journey with a restricted route: the same ticket type, from the same station towards London, priced differently
 * depending on the route or trains it allows (e.g. Ascot Anytime Day Return £72.80 any permitted vs £32.60 via Staines).
 * Compares paper fares only, keeps the widest gap per station, and ranks by the price difference.
 */
export function computeRouteGaps({ limit = 5 } = {}) {
  const groups = new Map();
  for (const f of FARES_DB) {
    if (f.operator === 'PAYG') continue;
    const o = STATION_BY_NAME.get(f.origin);
    const d = STATION_BY_NAME.get(f.destination);
    // Only fares to a London terminus (order 1), so both tickets cover the same trip into London
    if (!o || !d || d.order !== 1 || o.order < 2) continue;
    const key = `${f.route}|${f.origin}|${f.ticketType}|${f.travelWindow}|${f.includesTravelcard}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  let compared = 0;
  const byStation = new Map();
  for (const fares of groups.values()) {
    if (new Set(fares.map((f) => `${f.operator}|${f.destination}`)).size < 2) continue;
    compared += 1;
    const sorted = [...fares].sort((x, y) => x.baseAdultFare - y.baseAdultFare);
    const cheap = sorted[0];
    const dear = sorted[sorted.length - 1];
    const gap = round2(dear.baseAdultFare - cheap.baseAdultFare);
    if (gap < 0.05) continue;
    const entry = {
      station: cheap.origin,
      route: cheap.route,
      routeLabel: ROUTE_META[cheap.route]?.label || cheap.route,
      ticketType: cheap.ticketType,
      travelWindow: cheap.travelWindow,
      dear: { operator: dear.operator, destination: dear.destination, fare: dear.baseAdultFare },
      cheap: { operator: cheap.operator, destination: cheap.destination, fare: cheap.baseAdultFare },
      gap,
      pct: round2((gap / dear.baseAdultFare) * 100),
    };
    const prev = byStation.get(entry.station);
    if (!prev || entry.gap > prev.gap) byStation.set(entry.station, entry);
  }
  const gaps = [...byStation.values()]
    .sort((x, y) => y.gap - x.gap || x.station.localeCompare(y.station, 'en-GB'))
    .slice(0, limit)
    .map((g, idx) => ({ rank: idx + 1, ...g }));
  return { groups: compared, gaps };
}

/** Builds HTML for the three Fare anomalies tables (used on demand by app.js). */
export function buildAnomaliesTablesHtml(data, { escapeHtml, formatGBP, corridor = 'ALL' }) {
  const { meta, anomalies, zonalBeatsPayg = [], routeGaps = [] } = data;
  const fare = (o) => `<span class="num">${formatGBP(o.daily)}</span>`;
  const matchesCorridor = (item) =>
    corridor === 'ALL' ||
    item.route === corridor ||
    (corridor === 'TL' && (item.route === 'TL' || item.routeLabel === 'Thameslink'));
  const emptyRow = `<tr><td colspan="6">${emptyStateHtml('No fare anomalies found on this line. Try All lines.')}</td></tr>`;

  const filteredAnomalies = anomalies.map((a, idx) => ({ a, idx })).filter(({ a }) => matchesCorridor(a));
  const filteredZonal = zonalBeatsPayg.map((z, idx) => ({ z, idx })).filter(({ z }) => matchesCorridor(z));
  const filteredGaps = routeGaps.map((g, idx) => ({ g, idx })).filter(({ g }) => matchesCorridor(g));

  return {
    metaText: `Adult · no Railcard · ${meta.evaluations.toLocaleString('en-GB')} journeys checked`,
    anomaliesHtml: filteredAnomalies.length
      ? filteredAnomalies
          .map(({ a, idx }, pos) => {
            const rank = corridor === 'ALL' ? a.rank : pos + 1;
            const also = a.alsoFrom.length
              ? `<div class="anomaly-also">Also from ${a.alsoFrom.map((x) => `${escapeHtml(x.station)} ${formatGBP(x.saving)}`).join(' · ')}</div>`
              : '';
            return `
      <tr>
        <td class="n"><span class="anomaly-rank">${rank}</span></td>
        <td>
          <div class="anomaly-journey">${escapeHtml(a.from)} → ${escapeHtml(a.to)}</div>
          <div class="strategy-route">${escapeHtml(a.routeLabel)} · ${escapeHtml(a.travelWindow)} · ${escapeHtml(a.journeyType)}</div>
          <span class="pill">${escapeHtml(a.kindLabel)}</span>
        </td>
        <td>${fare(a.direct)}<div class="strategy-route">${escapeHtml(a.direct.ticket)}${a.direct.operator ? ` · ${escapeHtml(a.direct.operator)}` : ''}</div></td>
        <td>${fare(a.best)}<div class="strategy-route">${escapeHtml(a.best.ticket)}${a.best.route ? ` · ${escapeHtml(a.best.route)}` : ''}</div>${also}</td>
        <td class="n money"><strong class="num">${formatGBP(a.saving)}</strong>${savingBarHtml(a.pct)}<div class="strategy-route">${a.pct.toFixed(0)}% less</div></td>
        <td><button type="button" class="btn compact" data-anomaly-idx="${idx}" aria-label="Open ${escapeHtml(a.from)} to ${escapeHtml(a.to)} in the fare calculator">Open in calculator</button></td>
      </tr>`;
          })
          .join('')
      : emptyRow,
    zonalHtml: filteredZonal.length
      ? filteredZonal
          .map(({ z, idx }, pos) => {
            const rank = corridor === 'ALL' ? z.rank : pos + 1;
            return `
      <tr>
        <td class="n"><span class="anomaly-rank">${rank}</span></td>
        <td>
          <div class="anomaly-journey">${escapeHtml(z.from)} → Zones 1–2 Tube/DLR</div>
          <div class="strategy-route">${escapeHtml(z.routeLabel)} · ${escapeHtml(z.travelWindow)} · ${escapeHtml(z.journeyType)}</div>
          ${z.validityCode ? `<span class="pill">Restriction ${escapeHtml(z.validityCode.toUpperCase())}</span>` : ''}
        </td>
        <td><span class="num">${formatGBP(z.payg.daily)}</span><div class="strategy-route">${escapeHtml(z.payg.label)}</div></td>
        <td><span class="num">${formatGBP(z.ticket.daily)}</span><div class="strategy-route">${escapeHtml(z.ticket.name)}</div></td>
        <td class="n money"><strong class="num">${formatGBP(z.saving)}</strong>${savingBarHtml(z.pct)}<div class="strategy-route">${z.pct.toFixed(0)}% less</div></td>
        <td><button type="button" class="btn compact" data-zonal-idx="${idx}" aria-label="Open ${escapeHtml(z.from)} to Zones 1-2 in the fare calculator">Open in calculator</button></td>
      </tr>`;
          })
          .join('')
      : emptyRow,
    gapsHtml: filteredGaps.length
      ? filteredGaps
          .map(({ g, idx }, pos) => {
            const rank = corridor === 'ALL' ? g.rank : pos + 1;
            const dest = g.cheap?.destination || g.dear?.destination || 'London';
            return `
      <tr>
        <td class="n"><span class="anomaly-rank">${rank}</span></td>
        <td>
          <div class="anomaly-journey">${escapeHtml(g.station)} → London</div>
          <div class="strategy-route">${escapeHtml(g.routeLabel)} · ${escapeHtml(g.ticketType)} · ${escapeHtml(g.travelWindow)}</div>
        </td>
        <td><span class="num">${formatGBP(g.dear.fare)}</span><div class="strategy-route">${escapeHtml(g.dear.operator)} · to ${escapeHtml(g.dear.destination)}</div></td>
        <td><span class="num">${formatGBP(g.cheap.fare)}</span><div class="strategy-route">${escapeHtml(g.cheap.operator)} · to ${escapeHtml(g.cheap.destination)}</div></td>
        <td class="n money"><strong class="num">${formatGBP(g.gap)}</strong><div class="strategy-route">${g.pct.toFixed(0)}% less</div></td>
        <td><button type="button" class="btn compact" data-route-gap-idx="${idx}" aria-label="Open ${escapeHtml(g.station)} to ${escapeHtml(dest)} in the fare calculator">Open in calculator</button></td>
      </tr>`;
          })
          .join('')
      : emptyRow,
  };
}
