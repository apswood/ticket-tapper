# Ticket TICK-P09-08: Railcard validity per ticket from the official discount records

## Metadata
- **Ticket ID:** `TICK-P09-08`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P09-04](./TICK-P09-04-railcard-splits.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m9-phase9-railcard-validity-data`
- **Status:** Open (logged 9 Dec 2026 during the M9 Wave A review)

---

## 1. Context & Objectives
TICK-P09-04 prices each leg of a split with the Railcard, but it uses the app's simple rules: 33.4% off, the £13 Network and £12 16-25/26-30 minimums, and the Network Railcard area from `data.js`. Mined legs carry no per-ticket Railcard eligibility, so a leg on a ticket the Railcard does not cover (for example some operator-only or promotional fares) is still discounted. The ticket asked for the discount and minimum fare records in the official file.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-04`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-06`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Read Railcard validity, discount and minimum fare records from the fares feed (RLC / DIS / status discounts) in the miner.
- Export per-leg `networkRcEligible` / `y1625RcEligible` (or a general eligible-Railcards list) in `rail-splits-data.js`; `priceSplitWithRailcard` already reads these flags.
- Cover every Railcard in the calculator with its time and area limits, not only Network and 16-25/26-30.

### Out-of-Scope (Explicit Non-Goals)
- Group tickets.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [ ] A leg on a ticket the Railcard does not cover is priced at the adult fare.
- [ ] The benchmark's three Railcard rows are scored and their misses explained.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
