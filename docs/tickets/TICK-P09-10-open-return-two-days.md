# Ticket TICK-P09-10: Suggest an open return when it beats two singles on different days

## Metadata
- **Ticket ID:** `TICK-P09-10`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-follow-ups`
- **Status:** Done (v2.4.0, 9 Dec 2026)

---

## 1. Context & Objectives
Andrew found Milton Keynes to Euston costs less as one open return (out one day, back another) than as a single each day. The calculator should gently suggest it, in the Season & Flexi Season box, and the miner should find every pair where two singles cost more than an open return.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-03`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `engine.js` returns `openReturnTip` for single journeys over 2 or more days when an Open Return is at least 10p cheaper than two singles.
- `season-callout.js` shows the tip, with a note that it only helps if the passenger really does come back by train.
- The miner has an `openReturns` bucket (day returns excluded, checked against contactless both ways, London journeys only) and a new tab on the anomalies page.

### Out-of-Scope (Explicit Non-Goals)
- Trips using Advance-only return pairs or non-London open-return comparisons.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] Milton Keynes Central to London Euston shows the open return tip (`tests/open-return.test.mjs`).
- [x] The mined data holds an Euston to Milton Keynes open return (`tests/miner.test.mjs`).

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
