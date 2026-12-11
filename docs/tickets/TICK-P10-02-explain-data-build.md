# Ticket TICK-P10-02: Build the explainer data: feed fares, routes and restrictions per station pair

## Metadata
- **Ticket ID:** `TICK-P10-02`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m10-phase10-explain-data`
- **Status:** Done (11 Dec 2026). `scripts/build-explain-data.mjs`, `scripts/explain/scope.mjs`, `public/js/explain-data.js`, `tests/explain-data.test.mjs`

---

## 1. Context & Objectives
The explainer decodes a price by matching it against the real fares the feed lists for a station pair. That needs a compact generated module with, per pair, every walk-up fare with ticket code, fare name, single or return, pence, restriction code and route code, plus route and restriction tables and the feed sequence and date.

This is also where the Lumo-only walk-up fares enter: `FARES_DB` has no Lumo-only row, but the feed does (route 01476, issuer FRS: `LSO` Off-Peak Single £17.50, `LSA` Anytime Single £25.00, `LRO` Off-Peak Return £25.00 for Euston and Milton Keynes). Lumo's fixed-train fare (the £6.90 case) is a quota fare and is not in the feed.

Builds on the M9 miner work (TICK-P09-05 stations and TICK-P09-11 mined stations, both done).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P10-01`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P10-03`
  - `TICK-P10-05`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `scripts/build-explain-data.mjs` using `scripts/miner/fares.mjs`, `validity.mjs` and `timetable.mjs`, with a `--terminus-only` flag for the first test release.
- `public/js/explain-data.js` generated and committed with a `sourceHash` freshness test (ADR-0003).
- Keep Lumo-only flows (the miner already returns them). Route validity was checked in TICK-P10-01: `01476` is valid for Lumo (LF) trains on 2026-12-12, but the pinned January days have no Lumo trains, so the route table must carry operator lists and validity must follow the entered train's operator (ADR-0008).
- Route table (code, plain name, operators or any permitted) and restriction table (bar times by weekday, Saturday, Sunday, bank-holiday behaviour), reusing `routeInfo` and `restrictionInfo`.
- Feed sequence, generated date and the RDM attribution strings in the output `meta`.

### Out-of-Scope (Explicit Non-Goals)
- Shards per corridor and the full 95-station pair set (TICK-P10-05).
- Any UI.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [x] Data covers the 10 journeys from TICK-P10-01 and the Lumo `LSO`, `LSA` and `LRO` fares.
- [x] The freshness test fails if the data is older than the miner code.
- [x] Attribution strings present. `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:explain-data -- --terminus-only
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
