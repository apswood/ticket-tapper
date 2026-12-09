# Ticket TICK-P09-07: Mixed-time days in the calculator

## Metadata
- **Ticket ID:** `TICK-P09-07`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P09-03](./TICK-P09-03-mixed-day-and-weekend-splits.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-calculator-mixed-days`
- **Status:** Open (logged 9 Dec 2026 during the M9 Wave A review)

---

## 1. Context & Objectives
TICK-P09-03 mines "Peak Out, Evening Back" and "Off-Peak Out, Peak Back", but the calculator only has the four travel windows. Mined rows for these days open in the calculator as Weekday Peak, and their splits are in `rail-splits-data.js` but never looked up by the calculator.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-03`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-06`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Add the two mixed-time days to the calculator's travel windows, pricing each direction with the ticket that is valid on it (for example an Anytime single out and an Off-Peak single back, or an Anytime return).
- Look up mined splits for those windows in `rail-splits.js`.
- Open mined mixed-day rows with their own window instead of Weekday Peak (`CALCULATOR_WINDOW` in `scripts/miner/mine.mjs`).
- Default travel times for these windows in `travel-date.js`.

### Out-of-Scope (Explicit Non-Goals)
- Trips over more than one day.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [ ] Milton Keynes to Watford Junction, Peak Out, Evening Back, shows the £37.80 split from the benchmark in the calculator.
- [ ] The travel window picker and share links accept both new windows.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
