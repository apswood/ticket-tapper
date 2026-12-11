# Ticket TICK-P10-06: Savings ladder: cheaper alternatives and what each one costs in convenience

## Metadata
- **Ticket ID:** `TICK-P10-06`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m10-phase10-savings-ladder`
- **Status:** Done (11 Dec 2026). `public/js/explain-ladder.js`, ladder panel on the page, `tests/explain-ladder.test.mjs`. Hand-checking rows against a booking site on the same day is a manual step for Andrew before launch

---

## 1. Context & Objectives
List the cheapest reasonable alternatives, cheapest first, each with the saving, what you give up (the Convenience Cost, shown as a neutral grey tag, never red) and a confidence tag: `exact` from the feed, `as seen` for the user's own quota price.

Rows: a later train outside the bar, an operator-only ticket (for example the Avanti-only £17.90 against the £19.20 any-permitted fare), a railcard with the minimum fare shown where it bites, a split from `rail-splits-data` (labelled with its generated date) and Super Off-Peak against Off-Peak.

Builds on the M9 split and railcard split work (TICK-P09-04 and TICK-P09-06, done in part).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P10-03`
  - `TICK-P10-04`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P10-08`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Ladder engine in `explain.js` reusing `calcEffectiveFare`, the split lookups and railcard split pricing.
- Ladder panel in the view.

### Out-of-Scope (Explicit Non-Goals)
- Predicting quota fares such as Advance or Lumo fixed-train.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [ ] Every ladder row in the 10 journeys is checked by hand against a booking site on the same day, with a short note of the result.
- [ ] A split row is never dearer than the through fare.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
