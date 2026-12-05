// Fare anomaly scan: evaluates every station pair in the dataset for every travel window and journey type
// (adult, no Railcard, terminus only, one day) and ranks the cases where the best option beats the cheapest
// direct fare by the biggest margin, e.g. a ticket from further down the line that costs less (start / finish
// short), a PAYG + rail split, a Day Travelcard or Contactless beating a plain return.
// Pure and deterministic: scripts/build-anomalies.mjs writes the result to anomalies-data.js, and the tests
// check that file is up to date.
import { STATIONS, STATION_BY_NAME, FARES_DB, TRAVEL_WINDOWS, JOURNEY_TYPES, ROUTE_META } from './data.js?v=5';
import { evaluateJourney, round2 } from './engine.js?v=5';

const KIND_LABELS = {
  'start-short': 'Cheaper longer journey',
  'split-payg': 'Split ticket (PAYG + rail)',
  travelcard: 'Travelcard beats a plain return',
  contactless: 'Contactless beats paper',
};

function anomalyKind(res) {
  const id = res.winner.id;
  if (id === 'split') return res.fromStn.order === 0 || res.toStn.order === 0 ? 'split-payg' : 'start-short';
  return id;
}


/**
 * @param {{ limit?: number, alsoLimit?: number }} [opts]
 * @returns {{ meta: object, anomalies: object[] }}
 */
export function computeFareAnomalies({ limit = 5, alsoLimit = 6 } = {}) {
  const stations = STATIONS;
  const windows = TRAVEL_WINDOWS.map((w) => w.id);
  const journeyTypes = JOURNEY_TYPES.map((j) => j.id);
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
  return {
    routeGaps: routeGaps.gaps,
    meta: {
      routeGroups: routeGaps.groups,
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
 * Same journey, different routes: the same ticket type, from the same station towards London, priced differently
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
