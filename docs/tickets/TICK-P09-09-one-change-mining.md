# Ticket TICK-P09-09: Journeys with a change in the miner, and the restriction codes they surface

## Metadata
- **Ticket ID:** `TICK-P09-09`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P09-05](./TICK-P09-05-split-station-coverage.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m9-phase9-one-change-mining`
- **Status:** Done (v2.4.0, 9 Dec 2026). Mined-only stations in the calculator moved to TICK-P09-11

---

## 1. Context & Objectives
TICK-P09-05 added `scripts/miner/interchange.mjs` (minimum connection times and a 1-change itinerary search) with tests, but nothing in the miner calls it yet, so journeys with a change are still not mined. The search also checks each leg against the routeing guide on its own, which does not prove the whole journey is a permitted route for a through ticket. The new stations and the Saturday run surface 25 restriction codes that `boj-restrictions.json` does not have yet (they are treated as barred, so nothing wrong is shown): 2Q 2R 2T 2U 2X 4F 4J BX DI DJ G1 GI GK LD LI PB PG ST WH WK WN WP WX XI YJ YQ. The 34 codes added in TICK-P09-05 were not checked independently during the review.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-05`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-06`
  - `TICK-P09-11`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Call `findOneChangeItineraries` from `mine.mjs` and price split and through tickets on both trains.
- Check the whole origin-to-destination journey against the permitted routes (routeing points / maps), not each leg alone.
- Read the 25 restriction pages above and add them; spot-check a sample of the 34 codes added in TICK-P09-05.
- Add the mined-only stations (Northampton, Long Buckby, Rugby, Coventry, Birmingham New Street) to the calculator, so their rows stop saying "Not in calculator yet".

### Out-of-Scope (Explicit Non-Goals)
- The whole country.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] The miner reports no unread restriction codes (except WK, whose page would not load; it stays barred, see TICK-P09-11).
- [x] A route that is not permitted is never shown, with a test for a journey that changes off the permitted route.
- [x] At least one journey with a change is mined end to end on the real data.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
