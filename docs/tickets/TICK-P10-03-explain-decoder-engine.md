# Ticket TICK-P10-03: Decoder engine: match a seen price to a fare, with restriction bars and railcards

## Metadata
- **Ticket ID:** `TICK-P10-03`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m10-phase10-decoder-engine`
- **Status:** Done (11 Dec 2026). `public/js/explain.js`, `restrictionDay` and bank holidays in `public/js/travel-date.js`, `tests/explain.test.mjs`

---

## 1. Context & Objectives
A pure ES module, `public/js/explain.js`, that takes a station pair, date, time and optional price, fare name, operator and railcard, and returns the ticket type, which trains it is valid on, when it is barred, whether it is a limited-quota fare, and a plain-English reason.

Match states: `exact`, `ambiguous` (several fares at one price, for example £25.30), `type-only`, `quota` (looks like an operator fixed fare such as LUMOFIXED) and `unknown`. Quota fares are shown as seen and never predicted.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P10-02`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P10-04`
  - `TICK-P10-06`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Pure module, no DOM, no new dependencies. Reuse `calcEffectiveFare`, `floorTo5p` and `TOC_NAMES`. Prices in pence at the boundary.
- Map the entered date to weekday, Saturday, Sunday or bank holiday through `travel-date.js` (`restrictionDay` and `bankHolidays` added there, next to the existing `dayType` and `minutesOfDay`; bank holidays use the Sunday bars).
- Scope check: both stations have flows in the explain data, otherwise a clear message and no guess.
- Warn when the date is outside the feed's validity.

### Out-of-Scope (Explicit Non-Goals)
- UI (TICK-P10-04).
- Alternatives and savings (TICK-P10-06).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [x] Fixtures pass offline: the six Euston to Milton Keynes Saturday fares, both train lists from the Network Railcard screenshot, the £12.55 and £26.75 Network cases, the pinned £6.90 quota case, an `ambiguous` case at £25.30, a Lumo-only `LSO` case, a weekday evening peak with restriction bars, the Network £13 and 16-25 £12 minimums, an out-of-scope pair and an unknown fare name.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/explain.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
