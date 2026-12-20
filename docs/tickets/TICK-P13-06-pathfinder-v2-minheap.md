# Ticket TICK-P13-06: Pathfinder v2 (min-heap Dijkstra, Zones 1–6, Thameslink/DLR/Tram/EL, max walk)

## Metadata
- **Ticket ID:** `TICK-P13-06`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0006](../adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md), [ADR-0002](../adr/0002-exact-floor-5p-railcard-currency-math.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m13-pathfinder-v2-minheap`

---

## 1. Context & Objectives
With `TICK-P13-02` (canonical Z1–6 tariffs) and `TICK-P13-03` (expanded Z1–6 graph + full OSI coverage) landed, `public/js/pathfinder.js` still has major algorithmic and correctness bugs:
- `runFastestDijkstra` calls `queue.sort()` + `queue.shift()` on every pop (`O(V² log V)+` DoS risk on expanded graphs) and rebuilds adjacency on every query (`:418`).
- `extractRouteSummary` runs `pathEdges.slice(i+1).some()` (`O(E²)` at `:206`).
- Lines `:171,378` compare raw `prev.line !== e.line` instead of `isChangeOfTrain()`, adding bogus `+4 min` interchange penalties on continuous lines (`District line` -> `District / Piccadilly line`).
- Line `:224` ignores `magMins`, `paperAllowed`, and `contactlessOnly` when validating OSIs (misleading Oyster and paper-ticket users!).
- No `maxWalkMin` constraint or deduplication when Fastest == Cheapest!

Upgrade `pathfinder.js` to a fast, bounded, deterministic multi-objective router across Zones 1–6.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-02`
  - `TICK-P13-03`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-08`
  - `TICK-P13-11`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/pathfinder.js`:
  - Replace `queue.sort() + shift()` with a compact zero-dependency binary **min-heap** (`push`/`pop`).
  - Switch to cached `getStaticAdjacency()` from `london-graph.js` (never rebuild per call).
  - Add hard expansion budget (`MAX_HEAP_POPS`, e.g. `10_000`) preventing pathological state explosion.
  - Eliminate `pathEdges.slice(i+1).some()` by precomputing suffix `hasLaterPaidEdge` in one `O(E)` backward pass.
  - Use `isChangeOfTrain()` consistently for BOTH Dijkstra edge weights (`:378`) and route summaries (`:171`) — eliminating bogus `+4 min` penalties.
  - Respect `maxWalkMin` (`clampWalkMinutes()`, default `10`) for non-mandatory walking edges (always allow short station-to-station official OSI transfer walks when within `maxWalkMin` or clearly flag when exceeding user walk limit) and `ticketMedia` (`'contactless' | 'oyster' | 'paper'`) checking `magMins`, `paperAllowed`, and `contactlessOnly` on every OSI rule.
  - Separate *mid-journey official OSI* from *walk-start / walk-end* edges cleanly (never double-count OSI savings on walk-start/end legs).
  - Deduplicate identical routes (`signature` over legs) so `fastest`, `cheapest`, and `cheapestWithWalk` return distinct options only, each with `provenance: 'zone-estimate'`, `totalMins`, `walkMins`, `fareGbp`, `dailyCapGbp`, `weeklyCapGbp`, `avoidsZone1`, `pinkCardReaderStations`, `osiInterchanges`, and `valuePerHourGbp`.
  - Add optional `stepFree: boolean` flag noting stations whose step-free status is `'none'` or `'unknown'` without crashing.
- `tests/pathfinder.test.mjs`: expand regression matrix covering Zones 1–6 (`Heathrow -> Liverpool Street`, `Bromley South -> Watford Junction`, `Richmond -> Stratford`, `Wimbledon -> Highbury & Islington`, `Putney -> Euston`, `Stratford -> Canary Wharf`, `Croydon -> Bank`), `isChangeOfTrain()` continuous-line test, `paper` vs `oyster` vs `contactless` OSI rule tests, `maxWalkMin=0` hiding optional walk edges, dedup when Fastest == Cheapest, and worst-case latency benchmark assertion (`< 50 ms`).

### Out-of-Scope (Explicit Non-Goals)
- UI rendering (`TICK-P13-11`).
- Live TfL disruption APIs.
- Nearby cheaper start/end station scanning (`TICK-P13-07`).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies; pure ESM loaded lazily (zero boot budget impact).
- Exact `floorTo5p` / MD3464 tables imported from `data.js` (`TICK-P13-02`).
- Deterministic tie-breaking (`mins`, then `fareGbp`, then lexicographical edge ID).
- `Object.hasOwn()` / `Map` everywhere; zero `table['1-3']` silent fallbacks.

---

## 5. Acceptance Criteria
- [ ] Binary min-heap + memoized adjacency + `O(E)` summary pass execute worst-case Z1–6 route queries in `< 50 ms` (verified in unit test).
- [ ] `isChangeOfTrain()` used in both Dijkstra weights and summary (0 bogus `+4 min` penalties on `District line` -> `District / Piccadilly line`).
- [ ] OSI validation honours `magMins`, `paperAllowed`, and `contactlessOnly` per `ticketMedia`, and never double-counts walk-start/end as OSI savings.
- [ ] `maxWalkMin=0` excludes optional walk shortcuts; identical routes collapse to one entry.
- [ ] `node --test tests/pathfinder.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/pathfinder.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
