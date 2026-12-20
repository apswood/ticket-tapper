# Ticket TICK-P09-04: Price splits with a Railcard

## Metadata
- **Ticket ID:** `TICK-P09-04`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P07-01](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-railcard-splits`
- **Status:** Done in v2.3.0 (9 Dec 2026). Per-ticket Railcard validity from the official records moved to TICK-P09-08.

---

## 1. Context & Objectives
The miner prices adults without a Railcard. Minimum fares apply to each ticket, so a Railcard can turn a good split into a bad one, and the best split station can change.

With a Network Railcard, off-peak returns with a worthwhile split fell from 141 to 53. With a 16-25 Railcard, peak returns fell from 243 to 130. These are estimates using simple discount rules.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-01`
  - `TICK-P09-02`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-06`
  - `TICK-P09-08`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Discount and apply the minimum fare to each ticket separately, using the discount and minimum fare records in the official file.
- Allow a Railcard on some tickets and not others.
- Cover every Railcard in the calculator, with its time and area limits.

### Out-of-Scope (Explicit Non-Goals)
- Group tickets.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] A split is never shown if the through ticket with the same Railcard is as cheap.
- [x] Tests cover the Network £13 and 16-25 £12 minimums on a two-ticket split.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
