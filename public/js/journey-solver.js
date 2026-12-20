// Adapter between the journey screen and the ticket solver (split-solver.js).
//
// The screen never looks up fares itself. It hands each train to `solve()` and shows what comes
// back. `split-solver.js` is loaded on first use; until it exists, or if it fails to load, this
// returns no prices and the Trains view simply shows no price column.

import { toSolverOptions } from './journey-state.js';

const SOLVER_URL = './split-solver.js';
const NO_SOLVER = Object.freeze({ perTrain: false, buses: false, maxTickets: 1 });

let solverPromise = null;

/** Load the solver module once. Resolves to null when it is not available. */
export function loadSolver(importer = () => import(SOLVER_URL)) {
  if (!solverPromise) {
    solverPromise = Promise.resolve()
      .then(importer)
      .then((m) => (m && typeof m.solve === 'function' ? m : null))
      .catch(() => null);
  }
  return solverPromise;
}

/** Forget the cached module (tests, and a retry after a failed load). */
export function resetSolverCache() {
  solverPromise = null;
}

const CONFIDENCE_ORDER = ['check', 'estimate', 'exact'];

/** The weakest confidence across a set of tickets: one uncertain ticket makes the whole price uncertain. */
export function weakestConfidence(tickets) {
  let idx = CONFIDENCE_ORDER.length - 1;
  let seen = false;
  for (const t of tickets || []) {
    const i = CONFIDENCE_ORDER.indexOf(t?.confidence);
    if (i < 0) continue;
    seen = true;
    idx = Math.min(idx, i);
  }
  return seen ? CONFIDENCE_ORDER[idx] : 'check';
}

/** Local `YYYY-MM-DDTHH:mm` for a departure time on the journey date (today when none is set). */
export function departIsoFor(journey, std, now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(std || ''));
  const time = m ? `${pad(Number(m[1]))}:${m[2]}` : '00:00';
  const picked = journey?.when?.iso;
  const date = picked ? picked.slice(0, 10) : `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${date}T${time}`;
}

/** Turn one solver answer into the shape the screen renders, or null when there is no price. */
export function shapePrice(best) {
  if (!best || !Number.isFinite(best.totalPence) || !Array.isArray(best.tickets) || best.tickets.length === 0) return null;
  const tickets = best.tickets.map((t) => ({
    from: t.from,
    to: t.to,
    type: t.type,
    pence: t.pence,
    restriction: t.restriction || '',
    confidence: t.confidence,
  }));
  return {
    totalPence: best.totalPence,
    tickets,
    // Tickets change at each boundary between consecutive tickets.
    splitAt: tickets.slice(1).map((t) => t.from),
    savingPence: Math.max(0, Number(best.savingVsThroughPence) || 0),
    effortMinutes: Number.isFinite(best.effortMinutes) ? best.effortMinutes : null,
    notes: Array.isArray(best.notes) ? best.notes : [],
    confidence: weakestConfidence(tickets),
  };
}

/**
 * Price each train for a journey.
 * trains: [{ serviceId, std, callingPoints: [{ crs, arr, dep }] }]
 * Returns { prices: { [serviceId]: shapedPrice }, capabilities }. A train with no answer is left out.
 */
export async function priceTrains(journey, trains, { importer, now } = {}) {
  const mod = await loadSolver(importer);
  if (!mod) return { prices: {}, capabilities: { ...NO_SOLVER } };
  const options = toSolverOptions(journey);
  const edgeProviders = typeof mod.defaultEdgeProviders === 'function' ? mod.defaultEdgeProviders({ buses: options.buses }) : undefined;
  const prices = {};
  for (const train of trains || []) {
    if (!train?.serviceId || !Array.isArray(train.callingPoints) || train.callingPoints.length < 2) continue;
    try {
      const out = await mod.solve({
        calls: train.callingPoints,
        departIso: departIsoFor(journey, train.std, now),
        railcard: journey.railcard,
        options,
        edgeProviders,
      });
      const shaped = shapePrice(out?.best);
      if (shaped) prices[train.serviceId] = shaped;
    } catch {
      // One train failing to price must not hide the rest.
    }
  }
  const caps = mod.CAPABILITIES || {};
  return {
    prices,
    capabilities: {
      perTrain: true,
      buses: caps.buses === true,
      maxTickets: Number.isFinite(caps.maxTickets) ? caps.maxTickets : 3,
    },
  };
}

/** What the screen can rely on right now, without pricing anything (drives the Include buses hint). */
export async function solverCapabilities({ importer } = {}) {
  const mod = await loadSolver(importer);
  if (!mod) return { ...NO_SOLVER };
  const caps = mod.CAPABILITIES || {};
  return { perTrain: true, buses: caps.buses === true, maxTickets: Number.isFinite(caps.maxTickets) ? caps.maxTickets : 3 };
}
