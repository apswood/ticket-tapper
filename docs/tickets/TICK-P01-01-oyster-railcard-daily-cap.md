# Ticket TICK-P01-01: Fix Senior & Disabled Railcard Oyster Off-Peak Daily Caps and Clarify Z1–2 vs Heavy Add-On

## Metadata
- **Ticket ID:** `TICK-P01-01`
- **Priority:** `P1`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `1.1`, Decision `D2`), `docs/adr/0002-exact-floor-5p-railcard-currency-math.md`
- **Phase:** `Phase 1`
- **Milestone:** `M1`
- **Stream Classification:** `Critical Path` (`Stream A — Core/Engine`)
- **Target Branch:** `fix/m1-phase1-oyster-railcard-daily-cap`

## 1. Context & Objectives
In `public/js/engine.js:19-21`, `isOysterDiscountRailcard(railcard)` returns `true` for `16-25 Railcard`, `26-30 Railcard`, `16-17 Saver`, `Senior Railcard`, and `Disabled Persons Railcard`, and is used consistently in `calcLondonAddon()` (`engine.js:205`) and `calcZonePayg()` (`engine.js:225`). However, Option 4 (Contactless / Oyster PAYG, `engine.js:719-724`) calls `isYouthRailcard(input.railcard)` instead of `isOysterDiscountRailcard(input.railcard)`. As a result, **Senior Railcard** and **Disabled Persons Railcard** holders do not receive the reduced Oyster off-peak daily cap (`paygYouthOffPeakDailyCap`) on Oyster-valid stations or pure Tube journeys, directly contradicting the rule cards at `engine.js:1076,1082`.

Additionally, `calcLondonAddon()` (`engine.js:210-219`) returns the exact same £8.90 / £5.90 Zone 1–2 cap for both `Zone 1-2 only` and `Heavy (3+ trips / Daily Cap)`, creating ambiguity when comparing `Heavy` against Zones 1–6 Day Travelcards vs `Zone 1-2 only`.

**Objectives:**
1. Apply the Oyster off-peak daily cap discount consistently for `Senior Railcard` and `Disabled Persons Railcard` in Option 4 (`engine.js:719-724`) and update the Option 4 note text (`engine.js:815-817`) so it reflects all Oyster-linkable railcards.
2. Audit and explicitly document/test `16-17 Saver` Oyster behaviour (note: 16–17 Saver is not loadable onto Oyster as a 50% NR discount; clarify whether `isOysterDiscountRailcard()` should exclude `16-17 Saver` or note Zip Oyster).
3. Clarify `Zone 1-2 only` vs `Heavy (3+ trips / Daily Cap)` add-on pricing and Option 4 cap interaction in `engine.js` and unit tests.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** None
- **Blocks:** `TICK-P02-02`
- **Concurrency Compatibility:** Safe to execute in parallel with `TICK-P01-02`, `TICK-P01-03`, and `TICK-P01-04` (Wave 1.1). Write ownership is strictly `public/js/engine.js` and `tests/engine.test.mjs`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/engine.js`: Update Option 4 Oyster off-peak daily cap eligibility (`lines 719-724`) and notes (`lines 815-817`); clarify `calcLondonAddon()` (`lines 203-219`) and `isOysterDiscountRailcard()` (`lines 19-21`).
- `tests/engine.test.mjs`: Add targeted unit tests for `Senior Railcard`, `Disabled Persons Railcard`, and `16-17 Saver` across Oyster-valid outer stations (e.g. Watford Junction, East Croydon), Pure Tube routes, and `Zone 1-2 only` vs `Heavy` journeys.
- Regenerate `public/js/anomalies-data.js` only if any anomaly output changes (not expected since anomalies run with `railcard: 'None'`).

### Out-of-Scope
- Changing `calcWeeklyCurve()` BML `thameslinkOnly` logic or short-start copy (covered by `TICK-P02-02`).
- Any UI/CSS changes in `public/index.html`, `public/js/app.js`, or `public/styles/*.css`.

## 4. Technical Constraints & Governance Alignment
- Must preserve exact `floorTo5p()` and `round2()` arithmetic per `ADR-0002`.
- Zero new dependencies; ES module syntax compatible with Node 22 and evergreen browsers.
- All 54 existing tests in `tests/engine.test.mjs` must continue passing without regressing spreadsheet-parity snapshots.

## 5. Acceptance Criteria
1. Evaluating `Watford Junction -> London Euston` (Weekday Off-Peak, 1 day, Return) with `Senior Railcard` or `Disabled Persons Railcard` applies `paygYouthOffPeakDailyCap` (£16.05) in Option 4 rather than the adult cap (£24.10).
2. Evaluating Pure Tube (`TfL Zone 2 -> London Euston`, Weekday Off-Peak, Heavy) with `Senior Railcard` or `Disabled Persons Railcard` applies the £5.90 Oyster off-peak daily cap in Option 4.
3. Option 4 note strings accurately name the active railcard (`Senior Railcard` / `Disabled Persons Railcard` / `16–25` / `26–30`) when the linked-Oyster off-peak cap applies.
4. `Zone 1-2 only` vs `Heavy (3+ trips / Daily Cap)` behaviour is explicitly documented in code comments and covered by regression assertions in `tests/engine.test.mjs`.
5. `npm test` and `npm run check` both exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
