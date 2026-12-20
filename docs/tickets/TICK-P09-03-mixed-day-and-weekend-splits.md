# Ticket TICK-P09-03: Mixed-time days, weekends and different splits each way

## Metadata
- **Ticket ID:** `TICK-P09-03`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P07-01](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m9-phase9-mixed-day-splits`
- **Status:** Done in v2.3.0 (9 Dec 2026). Calculator side of mixed-time days moved to TICK-P09-07.

---

## 1. Context & Objectives
The miner only tries peak both ways, off-peak both ways, or super off-peak both ways, on a Tuesday. Real days are mixed: out in the peak, home after 19:00. It also insists on the same split stations, and the same operator, in both directions.

In the probe, peak out and evening back gave 225 returns where a split saves 50p or more. Allowing different splits each way saved at least 50p more on 36 of those days, but on only 2 for off-peak days. On a Saturday, 76 returns and 185 singles had a worthwhile split.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-01`
  - `TICK-P09-02`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-06`
  - `TICK-P09-07`
  - `TICK-P09-10`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Add "peak out, evening back", "off-peak out, peak back" and weekend to the miner and the calculator.
- Replace the return split search with one that tracks the way out and the way back separately, sharing return tickets where both use them.
- Test more than one train per stopping pattern, so a ticket that starts at 09:30 is not missed because the sample train left at 08:59.
- Allow a different operator on the way back.

### Out-of-Scope (Explicit Non-Goals)
- Trips spanning more than one day.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] Euston to Bletchley, peak both ways, finds £35.70 or less (the probe's cheapest through price was £37.10).
- [x] Never returns a dearer split than the current search on the same trains.
- [x] A weekend run uses weekend trains and rules.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
