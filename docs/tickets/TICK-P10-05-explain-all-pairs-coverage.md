# Ticket TICK-P10-05: All-pairs coverage across the 95 core stations, one module

## Metadata
- **Ticket ID:** `TICK-P10-05`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m10-phase10-all-pairs-coverage`
- **Status:** Done (11 Dec 2026). Scope built in P10-02 (one module, no sharding); `tests/explain-coverage.test.mjs` runs every stored pair through the decoder and ladder

---

## 1. Context & Objectives
The first release must cover every station pair in current scope: the 95 core stations on the 11 shipped corridors, with pairs on the same corridor plus Thameslink and Elizabeth line through fares. Measured in TICK-P10-01 (ADR-0008): 93 stations with CRS codes, 529 same-corridor pairs plus through pairs, about 660 pairs in all, 111 KB raw and 14 KB gzipped. The 3,000 to 5,000 pair estimate in the plan was the all-pairs upper bound.

Scope confirmed by Andrew on 11 Dec 2026: the 95 core stations on the shipped corridors, not the wider mined set.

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
- Extend the build to every in-scope pair as one module (sharding is not needed at this size; ADR-0008).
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
