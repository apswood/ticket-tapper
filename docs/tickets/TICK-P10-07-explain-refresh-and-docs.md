# Ticket TICK-P10-07: Explainer refresh runbook and Convenience Cost write-up

## Metadata
- **Ticket ID:** `TICK-P10-07`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream B (Build/CI)
- **Target Branch:** `docs/m10-phase10-refresh-and-docs`
- **Status:** Done (11 Dec 2026). Runbook step 4b and `docs/convenience-cost.md`

---

## 1. Context & Objectives
The feed is about 250 MB, gitignored and downloaded by hand, so the explain data cannot be rebuilt in CI. CI keeps the freshness test and the attribution check; the rebuild is a local runbook step.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P10-05`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P10-08`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Extend `docs/tariff-refresh-runbook.md` with the explain data rebuild.
- Show the feed sequence on the page (check it is already in the view).
- Write up the Convenience Cost idea in the README or a short doc.

### Out-of-Scope (Explicit Non-Goals)
- Automating the download.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [ ] The data rebuilds from a fresh RDM download on Andrew's machine following only the runbook.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
