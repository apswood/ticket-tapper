# Ticket TICK-P10-01: Spike: ADR, fixtures and data sizing for the Convenience Cost explainer

## Metadata
- **Ticket ID:** `TICK-P10-01`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream F (QA/Testing)
- **Target Branch:** `test/m10-phase10-explainer-spike`
- **Status:** Done (11 Dec 2026). ADR-0008, `tests/fixtures/explain-journeys.json` and `tests/explain-fixtures.test.mjs`

---

## 1. Context & Objectives
Before building the "Why this price?" explainer (the Convenience Cost), settle the design, capture test fixtures and measure how big the data will be. Read-only on the app: no UI and no generated data is committed here.

Inputs from Andrew (9 Dec 2026): station pair, date and time with an optional price; the framing is "the Convenience Cost"; the view is served at `/why-this-price`; first release covers the 95 core stations on the 11 shipped corridors plus Thameslink and Elizabeth line through fares (confirmed by Andrew, 11 Dec 2026).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P10-02`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Write ADR-0008 (the explainer: candidate matching against real feed flows, match states, `/why-this-price` path, data shards and size budget, privacy of the query string).
- Pick 10 test journeys across corridors, including a weekday evening peak with a Network Railcard and the Euston to Milton Keynes Saturday cases, with the expected feed fares for each.
- Capture fixtures from both screenshots (Sat 12 Dec 2026 singles and the Network Railcard returns, including the per-fare train lists), in the shape of `tests/fixtures/split-benchmark.json`.
- Measure data size for terminus-only and all-pairs coverage, raw and gzipped.
- One licence check: restriction text and operator badges against ADR-0007.

### Out-of-Scope (Explicit Non-Goals)
- Any change to `public/`, `scripts/miner/` or generated data.
- The Sat 19 Dec return leg (kept as an `unknown` case until Andrew re-checks it).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [x] ADR-0008 is merged and the size estimates are recorded in it.
- [x] 10 journeys and their expected feed fares are listed in `tests/fixtures/`.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
