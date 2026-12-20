# Ticket TICK-P09-11: Mined-only stations and journeys with a change in the calculator

## Metadata
- **Ticket ID:** `TICK-P09-11`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P09-09](./TICK-P09-09-one-change-mining.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-mined-stations-in-calculator`
- **Status:** Done (v2.5.0, 10 Dec 2026). `WK` closed out as a documented upstream gap (20 Dec 2026); stays unlisted (conservatively barred) in `boj-restrictions.json`.

---

## 1. Context & Objectives
Deferred from TICK-P09-09 because each part is a larger change than the rest of that ticket:
- Northampton, Long Buckby, Rugby, Coventry and Birmingham New Street are mined but not in the calculator (their rows still say "Not in calculator yet"). Adding them means stations, fares and Railcard rules in `data.js`.
- Journeys with a change are mined and shown on the anomalies page, but they are not in `rail-splits-data.js`, so the calculator does not offer them yet. The split index assumes one train.
- Restriction code WK: its National Rail page would not load, so it stays unlisted in `boj-restrictions.json` (treated as barred).
- The change search splits only at the change station. Splitting within each train as well (as `bestSplit` does for direct trains) is left for TICK-P09-06.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-09`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-06`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Add Northampton, Long Buckby, Rugby, Coventry and Birmingham New Street stations, RDM fares, and Railcard rules to `public/js/data.js` (`scripts/gen-wcml-north-fares.mjs`).
- Surface journeys with a change in `public/js/rail-splits-data.js` and the calculator Split tickets panel, naming the change station.
- Retry restriction code `WK` lookup; leave it unlisted (barred) if the National Rail source page remains unavailable.

### Out-of-Scope (Explicit Non-Goals)
- Splitting within each leg of a 1-change journey (covered by `TICK-P09-06`).

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] The five stations are in the calculator and their mined rows open there.
- [x] Journeys with a change appear in the calculator Split tickets panel with the change station named.
- [x] WK investigated — documented upstream gap (20 Dec 2026): Railway Data Centre `TICKET_RESTRICTIONS_0224.pdf` (valid from 05/02/24, p.10) lists `WK` as `"OFF-PEAK: PEAK TRAVEL RESTRICTIONS APPLY MON-FRI"` with no Break of Journey wording, and `WK` does not appear on the live National Rail site (likely legacy or typo); stays conservatively unlisted in `boj-restrictions.json`.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
