# Ticket TICK-P06-05: Cross-London Dijkstra Pathfinding (Shortest Time vs Cheapest Zone 1 Avoidance)

## Metadata
- **Ticket ID:** `TICK-P06-05`
- **Priority:** `P1` (High-priority cross-London routing upgrade: shortest time vs cheapest fare via Overground/orbital Zone 1 avoidance, e.g. `Putney -> Euston`)
- **Task Plan / Design Reference:** Task 6.5 / [ADR-0002](../adr/0002-exact-floor-5p-railcard-currency-math.md), [ADR-0006](../adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md)
- **Phase:** Phase 6 (Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding)
- **Milestone:** Milestone M6 (Live Rail Data, Multi-Terminus Planner & Cross-London Pathfinding)
- **Stream Classification:** Concurrent (Stream A — Core/Engine)
- **Target Branch:** `feat/m6-phase6-cross-london-dijkstra-pathfinder`

---

## 1. Context & Objectives
Cross-London journeys such as **Putney (`PUT`) → Euston (`EUS`)** currently lack route-level comparison between the **fastest path** (typically cutting through Zone 1 via Waterloo/Victoria/Northern line) and the **cheapest path** (avoiding Zone 1 using London Overground orbital lines such as Clapham Junction → Willesden Junction → Euston, or District/Overground via West Brompton/Shepherd's Bush).

Build a compact, zero-dependency London multi-modal transit graph (`public/js/london-graph.js`) and a **multi-objective Dijkstra pathfinding engine** (`public/js/pathfinder.js`) that computes Pareto-optimal **Fastest** and **Cheapest (Zone 1 Avoidance)** cross-London routes, accurately pricing the TfL zone-range & mode-mix PAYG fare (TfL-only vs NR+Tube mixed mode, Peak vs Off-Peak, railcard discount) and presenting the explicit **time cost vs monetary saving** tradeoff.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None (unblocked at `T = 0` for Milestone M6)
- **Blocks (Downstream tickets waiting on this):**
  - None (delivers Milestone M6 cross-London pathfinding capability)
- **Concurrency Compatibility:**
  - Can run concurrently with: `TICK-P06-01`, `TICK-P06-02`, `TICK-P06-03`, `TICK-P06-04`
  - Cannot run concurrently with: tickets editing `public/js/london-graph.js` or `public/js/pathfinder.js`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/london-graph.js`: Compact directed weighted graph of key London Zone 1–6 hubs, National Rail termini, Tube interchanges, Elizabeth line, DLR, and **London Overground orbital links** (Mildmay/Windrush/Suffragette/Lioness corridors, e.g. Putney ↔ Clapham Junction ↔ Imperial Wharf ↔ West Brompton ↔ Kensington Olympia ↔ Shepherd's Bush ↔ Willesden Junction ↔ Euston, East Putney ↔ Earl's Court ↔ Paddington/Euston Square, Waterloo ↔ Euston, Vauxhall ↔ Euston, etc.) with per-edge travel minutes, mode (`NR`, `LU`, `LO`, `EL`, `WALK`), line name, interchange penalties, and station zone(s).
- `public/js/pathfinder.js`: Multi-objective Dijkstra pathfinder exporting:
  - `findCrossLondonRoutes(fromId, toId, { window, railcard })`: runs Dijkstra for (1) **Fastest path** (minimising total travel + interchange minutes) and (2) **Cheapest path** (Pareto search over `(node, visitedZone1, usedNR, usedTfL)` state space, explicitly discovering Zone 1-avoiding orbital Overground routes and pure-TfL vs NR+Tube fare differences).
  - Exact fare pricing using `floorTo5p` railcard rules and March 2026 TfL Zone 1–6 / Zones 2–3 avoiding-Zone-1 PAYG tariffs.
  - Structured tradeoff summary: `timeDiffMins`, `costSavingGbp`, `avoidsZone1`, `pinkCardReaderStations` (e.g. Clapham Junction, West Brompton, Willesden Junction, Highbury & Islington, Stratford), and human-readable leg-by-leg steps.
- `tests/pathfinder.test.mjs`: Comprehensive unit tests verifying `Putney -> Euston` (Fastest via Waterloo/Vauxhall/Zone 1 vs Cheapest avoiding Zone 1 via Clapham Junction/Overground or East Putney/West Brompton/Willesden Junction), `Richmond -> Stratford`, `Wimbledon -> Highbury & Islington`, pink-reader hints, railcard discounts, and graph symmetry/connectivity.
- Calculator UI integration hook (keeping `public/js/app.js` under budget) + `public/sw.js` precache update.

### Out-of-Scope (Explicit Non-Goals)
- Live Tube line disruption feeds from TfL Unified API.
- Full 659-station street-level walking router.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime npm dependencies; deterministic pure ESM (< 25 KB combined for graph + pathfinder).
- Exact 5p currency rounding parity ([ADR-0002](../adr/0002-exact-floor-5p-railcard-currency-math.md)).
- Must remind passengers to tap **Pink Card Readers** when a Zone-1-avoiding route uses an interchange that requires route validation (e.g. Willesden Junction, West Brompton, Clapham Junction, Stratford, Highbury & Islington).

---

## 5. Acceptance Criteria
- [ ] `findCrossLondonRoutes('PUT', 'EUS', { window: 'offpeak' })` returns both a **Fastest** route (via Zone 1) and a **Cheapest** route (avoiding Zone 1 via Overground / orbital links) with accurate leg breakdown, minutes, £ cost, and explicit `Save £X.XX (+Y min)` tradeoff.
- [ ] Pink Card Reader stations along Zone-1-avoiding routes are automatically identified and surfaced.
- [ ] `node --test tests/pathfinder.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/pathfinder.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
