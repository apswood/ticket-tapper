# Ticket TICK-P10-08: Launch the Convenience Cost explainer

## Metadata
- **Ticket ID:** `TICK-P10-08`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `release/v2.7.0-m10`
- **Status:** Ready to merge (11 Dec 2026). Sidebar link added, `package.json` 2.7.0, shipped on PR #9; merging deploys and CI tags 2.7.0. Links from apswood.uk (separate repo) are not done

---

## 1. Context & Objectives
Release and announce. Merging to `main` deploys, so the merge needs Andrew's explicit go-ahead.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P10-04`
  - `TICK-P10-05`
  - `TICK-P10-06`
  - `TICK-P10-07`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Release PR (bump `package.json`, update the ledger).
- Links from apswood.uk (Off the clock, the case study) and a case study update.

### Out-of-Scope (Explicit Non-Goals)
- New features.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [ ] Page live with no console errors, gates pass, first usage numbers visible in the traffic labels.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
