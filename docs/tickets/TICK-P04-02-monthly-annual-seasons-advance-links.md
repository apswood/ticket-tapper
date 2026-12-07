# Ticket TICK-P04-02: Model Monthly & Annual Season Ticket Equivalents and Add Advance Fare Deep Links

## Metadata
- **Ticket ID:** `TICK-P04-02`
- **Priority:** `P3`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `4.2`, Decision `D2`), `docs/adr/0002-exact-floor-5p-railcard-currency-math.md`
- **Phase:** `Phase 4`
- **Milestone:** `M4`
- **Stream Classification:** `Concurrent (Stream A)` (`Stream A — Core/Engine`)
- **Target Branch:** `feat/m4-phase4-monthly-annual-seasons`

## 1. Context & Objectives
`evaluateJourney()` (`public/js/engine.js:1180-1240`) currently compares daily/weekly tickets against `7-Day Season` and `Flexi Season (8-in-28)` fares for multi-day commuters (`days >= 2`). However, regular 4–5 day commuters frequently buy **Monthly** (`3.84x` 7-day standard National Rail multiplier) or **Annual** (`40x` 7-day, plus Gold Card perks in the Network Railcard area) season tickets, which deliver significantly lower weekly equivalents than 7-Day seasons. Additionally, single-day long-distance commuters (e.g. Peterborough, Milton Keynes, Brighton, Basingstoke, Reading) benefit from a direct National Rail / BR Fares **Advance** fare check link when walk-up peak fares are high.

**Objectives:**
1. Extend `seasonComparison` in `public/js/engine.js` with standard National Rail `monthly` (`round2(sevenDay * 3.84)` and weekly equivalent `monthly / 4.333...`) and `annual` (`round2(sevenDay * 40)` and weekly equivalent `annual / 52`, noting Gold Card 1/3 off-peak benefit) calculations.
2. Surface Monthly and Annual equivalents cleanly inside the Season Comparison callout in the modular calculator view (`public/js/views/calculator.js`, created in `TICK-P02-01`).
3. Add an Advance fare guidance deep link in `links` (`engine.js:1096-1129`) for eligible long-distance flows (`fastTocStops` / non-contactless outer stations).

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P02-02`, `TICK-P02-01`
- **Blocks:** None
- **Concurrency Compatibility:** Safe to run in parallel with `TICK-P04-01` and `TICK-P04-03` (Wave 4.1). Write ownership is `public/js/engine.js`, `public/js/views/calculator.js`, and `tests/engine.test.mjs`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/engine.js`: Add `monthly` and `annual` (including `weeklyEquiv` and `dailyEquiv`) objects to `seasonComparison` while keeping `sevenDay`, `flexi`, and `bestSeason` backward-compatible; add Advance fare guidance link for eligible flows.
- `public/js/views/calculator.js`: Render Monthly and Annual season rows/pills in the Season Comparison callout without bloating initial layout.
- `tests/engine.test.mjs`: Add unit tests verifying Monthly (`3.84x`) and Annual (`40x`) formulas, weekly equivalents, BML `thameslinkOnly` propagation, and Advance link presence.

### Out-of-Scope
- Editing `public/js/data.js` fares (owned by `TICK-P04-01` in Wave 4.1).
- Modelling live Advance quota/availability via external APIs (violates zero-backend static architecture per `ADR-0001`).

## 4. Technical Constraints & Governance Alignment
- All currency values must use `round2()` (`ADR-0002`).
- External links must use `target="_blank" rel="noopener noreferrer"` and strict self-hosted CSP (`ADR-0004`).
- Must stay within `scripts/check-site.mjs` file-size budgets.

## 5. Acceptance Criteria
1. `seasonComparison` includes `monthly` (`price = round2(sevenDay * 3.84)`, `weeklyEquiv`, `dailyEquiv`) and `annual` (`price = round2(sevenDay * 40)`, `weeklyEquiv`, `dailyEquiv`, `goldCardEligible: true`) for all stations in `SEASON_FARES`.
2. Existing `sevenDay`, `flexi`, `bestSeason`, `cheaperThanDaily`, and `savingVsCheapestDaily` fields remain backward-compatible with all existing tests.
3. Calculator Season Comparison UI displays 7-Day, Flexi (8-in-28), Monthly, and Annual equivalents cleanly on both desktop and mobile.
4. `npm test && npm run check && npm run build` exits `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run build
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
