# Ticket TICK-P10-05: All-pairs coverage across the 95 core stations, sharded per corridor

## Metadata
- **Ticket ID:** `TICK-P10-05`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m10-phase10-all-pairs-coverage`
- **Status:** Open (logged 11 Dec 2026)

---

## 1. Context & Objectives
The first release must cover every station pair in current scope: the 95 core stations on the 11 shipped corridors, with pairs on the same corridor plus Thameslink and Elizabeth line through fares. Estimated at 3,000 to 5,000 pairs, 0.5 to 1 MB raw (to be measured in TICK-P10-01).

Scope assumption: Andrew has not yet confirmed that "first-release scope" means these 95 core stations and not the wider mined set. This ticket follows the 95-station reading.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P10-02`
  - `TICK-P10-04`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P10-07`
  - `TICK-P10-08`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Extend the build to every in-scope pair, sharded per corridor and lazy-loaded by the entered stations.
- Export one station-universe list from the miner (stations, `extra-stations.mjs`, `interchange.mjs`) as the definition of scope.
- Size budget for the explain data in `scripts/check-site.mjs`.

### Out-of-Scope (Explicit Non-Goals)
- Great Britain-wide coverage.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [ ] Every in-scope pair returns a result or a clear out-of-scope message.
- [ ] Budget enforced in `npm run check`; the precache list stays valid.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:explain-data
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
