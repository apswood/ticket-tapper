# Ticket TICK-P10-08: Launch the Convenience Cost explainer

## Metadata
- **Ticket ID:** `TICK-P10-08`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `release/v2.7.0-m10`
- **Status:** Done (`v2.11.0`, 17 Dec 2026 - closes Milestone M10 alongside Milestone M12). Initial `/why-this-price` worker/UI release shipped in PR #9 (`686b14b`, `v2.7.0`, 11 Dec 2026); final M10 closeout and `v2.11.0` release packaging completed on `feat/m12-swr-windsor-commuter`. External `apswood.uk` navigation and case-study repo links are not needed / out of scope (confirmed 20 Dec 2026).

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
- Initial `/why-this-price` worker/UI launch via PR #9 (`v2.7.0`, `686b14b`, merged 11 Dec 2026).
- Final `v2.11.0` release packaging and ledger closeout (closing Milestone M10 alongside Milestone M12 on `feat/m12-swr-windsor-commuter`).
- Note: external `apswood.uk` navigation/repo links ("Off the clock", case study update) are not needed and explicitly out of scope (confirmed 20 Dec 2026).

### Out-of-Scope (Explicit Non-Goals)
- New features.
- External `apswood.uk` navigation/case-study repo links (confirmed not needed, 20 Dec 2026).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [x] Page live at `/why-this-price` (PR #9, `v2.7.0`) with no console errors, expected controls, and ADR-0007 attribution. Cloudflare `TRAFFIC` metrics verified as expected (20 Dec 2026).
- [x] External `apswood.uk` navigation/repo links confirmed not needed / out of scope (20 Dec 2026); no follow-up required.
- [x] `v2.11.0` release closeout complete; `npm test`, `npm run check`, `npm run test:ui`, and `python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
