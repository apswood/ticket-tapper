# Ticket TICK-P13-07: Nearby cheaper stations and walking Convenience Cost engine

## Metadata
- **Ticket ID:** `TICK-P13-07`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0004](../adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m13-nearby-walking-engine`

---

## 1. Context & Objectives
The existing `nearbyTubeTip` (`engine.js:1729-1757`) only checks one hard-coded `nearestTube` within `1,200 m` for `111` Z1–3 NR stops, uses flat `distM * 1.25 / 80` (wrong across the River Thames — e.g. `Chiswick -> Kew Gardens`, `Barnes -> Putney Bridge`, `Woolwich Dockyard`!), ignores DLR/Overground/Elizabeth/lower-zone NR alternatives, omits `fromTflName`/`toTflName` (losing dual-zone precision!), offers no user max walk time or accessible pace, and has no Convenience Cost (`£/hr`) threshold.

Build two compact, lazy-loaded pure ESM modules: `public/js/walk-barriers.js` (static Thames/rail barrier crossing & verified footbridge detour overrides) and `public/js/nearby-stations.js` (offline Haversine candidate discovery, candidate deduplication cap, accessible pace, and Convenience Cost scoring).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-01`
  - `TICK-P13-02`
  - `TICK-P13-03`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-08`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/walk-barriers.js` (new):
  - Compact static River Thames bank classification / crossing-barrier list (marking north vs south bank in Zones 1–6 plus known railway/dockland barriers like Canary Wharf / Lea Valley / Royal Docks) and verified footbridge/foot-tunnel overrides (e.g. `Putney <-> Putney Bridge`, `Greenwich Foot Tunnel`, `Millennium Bridge`, `Tower Bridge`, `Hungerford Footbridge`, `Hammersmith Bridge` pedestrian status caveat, `Vauxhall`, `Battersea Park <-> Battersea Power Station`).
  - Helper `estimateWalk(fromStn, toStn, { stepFree = false })` returning `{ ok, distM, walkMin, detourFactor, barrierBlocked, barrierNote, paceMpm }` — uses `80 m/min` (`4.8 km/h`) standard pace vs `50 m/min` (`3.0 km/h`) step-free/accessible pace, guards all inputs with `Number.isFinite()`, and rejects cross-river straight-line pairs lacking a nearby pedestrian crossing (or applies verified real bridge walk distance!).
- `public/js/nearby-stations.js` (new):
  - Export `findNearbyAlternatives({ station, which, allStations, maxWalkMin, stepFree, evalCostFn })`:
    - Clamps `maxWalkMin` strictly via `clampWalkMinutes()` (`0..30`, default `10`). If `maxWalkMin === 0`, immediately return `{ worthwhile: [], checkedMinor: [], suppressedCount: 0 }`.
    - Considers ALL modes: Tube, DLR, Overground, Elizabeth line, and lower-zone/TfL-tariff National Rail stations — plus direct origin-to-destination walking alternatives (when total journey walk <= `maxWalkMin`, generalizing `STP<->KGX` and `EUS<->KGX` without losing the Easter-egg charm!).
    - Preserves `fromTflName` / `toTflName` and exact station `id` / `qualifier` on every candidate (fixing dual-zone loss!).
    - **Algorithmic DoS cap:** deduplicates candidates by unique `(zone, isNr, isTflRail, stepFree)` fare class (and caps `evalCostFn` invocations to `<= 10` per end!) so Central London never triggers 30–50× full evaluations!
    - **Convenience Cost framing:** computes `savingPerTrip`, `savingPerWeek`, `walkMin`, `totalTimeDeltaMin`, and `gbpPerHour`. Marks candidate `worthwhile` only if `savingPerTrip >= 0.50` AND `gbpPerHour >= 5.00` (or avoids a Zone 1 hop / terminus fee); smaller savings go to `checkedMinor` (never noisy nagging!).
    - Tags step-free warnings cleanly if `stepFree === true` and candidate has `stepFree !== 'full'`.
- `tests/nearby-stations.test.mjs` (new):
  - **Thames-crossing negative tests:** `Chiswick <-> Kew Gardens`, `Barnes <-> Putney Bridge`, `Woolwich Dockyard` (blocked or real bridge detour, NEVER straight-line!).
  - **Positive tests:** `Putney <-> East Putney` (`~5 min`), `Battersea Park <-> Battersea Power Station`, `Camden Road <-> Camden Town`, `Limehouse` DLR recognition, `Clapham Junction -> Wandsworth/Zone 2` boundary scenarios, Zone 1 direct short walks (`Euston <-> King's Cross`, `Covent Garden <-> Leicester Square`).
  - `maxWalkMin=0` returns empty; `maxWalkMin=999` clamps to `30`; `stepFree=true` slows pace to `50 m/min` and flags unknown/non-step-free candidates.
  - Candidate cap test: Central London hub invokes `evalCostFn` `<= 10` times and completes in `< 20 ms`.

### Out-of-Scope (Explicit Non-Goals)
- Browser `navigator.geolocation`, external routing/walking APIs (OSRM, Google Maps, Mapbox), or map tiles (`ADR-0004`).
- Modifying `public/js/engine.js` or UI views (owned by `TICK-P13-08` and `TICK-P13-10`).

---

## 4. Technical Constraints & Governance Alignment
- **Zero runtime deps & strict privacy (`ADR-0004`):** pure offline Haversine + static barrier metadata; zero location leakage.
- **Lazy-loaded:** dynamically imported only when `maxWalkMin > 0` (zero boot budget cost).
- **Security:** `Number.isFinite()` checks on all coordinates/distances/minutes; rounded integers only; no HTML construction in engine module.

---

## 5. Acceptance Criteria
- [ ] Straight-line cross-Thames traps (`Chiswick`, `Barnes`, `Woolwich`) are blocked or routed via verified bridge detour factors, never understated.
- [ ] All modes (Tube, DLR, Overground, Elizabeth line, NR) are considered across Zones 1–6 with `fromTflName`/`toTflName` preserved.
- [ ] `maxWalkMin` clamps to `0..30`, `0` skips all suggestions, accessible pace switches `80 -> 50 m/min`, and `evalCostFn` is capped at `<= 10` calls per end (`< 20 ms` worst case).
- [ ] Convenience Cost separates `worthwhile` (`>= £0.50` & `>= £5/hr`) from `checkedMinor` cleanly.
- [ ] `node --test tests/nearby-stations.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/nearby-stations.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
