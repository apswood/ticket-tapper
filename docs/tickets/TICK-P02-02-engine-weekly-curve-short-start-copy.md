# Ticket TICK-P02-02: Fix BML `thameslinkOnly` Season Curves & Generalize Non-WCML Short-Start Copy

## Metadata
- **Ticket ID:** `TICK-P02-02`
- **Priority:** `P2`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `2.2`, Decisions `D2`, `D6`), `docs/adr/0002-exact-floor-5p-railcard-currency-math.md`, `docs/adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md`
- **Phase:** `Phase 2`
- **Milestone:** `M2`
- **Stream Classification:** `Concurrent (Stream A)` (`Stream A — Core/Engine`)
- **Target Branch:** `fix/m2-phase2-weekly-curve-short-start-copy`

## 1. Context & Objectives
Two defects in `public/js/engine.js` cause inconsistent output on non-WCML corridors:
1. **Weekly curve ignores BML `thameslinkOnly` seasons** (`engine.js:1194-1202` vs `1416-1423`): `evaluateJourney()` switches Three Bridges, Haywards Heath, Burgess Hill, and Brighton season fares to `seasonBase.thameslinkOnly` (e.g. Brighton £130.10 / £385.00 instead of £142.00 / £436.20) when the London end is a Thameslink core station (`London Bridge`, `London St Pancras`, `Farringdon`, etc.). However, `calcWeeklyCurve()` reads `SEASON_FARE_BY_STATION.get(baseEval.outerStation.name)` directly without applying `thameslinkOnly`, plotting the wrong season line on the chart. `calcWeeklyCurve()` also fails to forward `opts` (such as `{ month }`) to `evaluateJourney()`.
2. **Hardcoded MKC short-start copy and missing NRCoT cards** (`engine.js:974,1031-1046`):
   - `practicalNote` (`line 974`) and `NRCoT 16.2` rule card (`line 1040`) always cite *"MKC LNR Super Off-Peak KM/MK has no exclusion"* even when Start/Finish Short wins on MML (e.g. Luton undercutting Harpenden / Luton Airport Parkway), SWML, or PDL.
   - `shortStartWins` (`line 1034`) checks `opt2.route.includes('Milton Keynes')` for `isZone` journeys instead of checking `opt2.fare?.highOrder > highOrder`, so MML's `Luton Airport Parkway -> TfL Zone 2` short-start via `Luton` does not emit `NRCoT 16.1`/`16.2` rule cards.

**Objectives:**
1. Extract a shared `resolveSeasonData(outerStation, londonEnd)` helper used by both `evaluateJourney()` and `calcWeeklyCurve()`, and forward optional `opts` into `calcWeeklyCurve(input, opts)`.
2. Generalize `shortStartWins`, `practicalNote`, and `NRCoT 16.2` rule card text so MKC-specific KM/MK detail appears only on WCML MKC tickets, while MML/SWML/PDL/ECML short-starts cite the winning ticket's origin/destination and validity code.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P01-01`
- **Blocks:** `TICK-P04-01`, `TICK-P04-02`
- **Concurrency Compatibility:** Safe to run in parallel with `TICK-P02-01`, `TICK-P02-03`, and `TICK-P02-04` (Wave 2.1). Write ownership is strictly `public/js/engine.js` and `tests/engine.test.mjs`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/engine.js`: Shared season resolution in `calcWeeklyCurve()` + `opts` forwarding; generalized `shortStartWins` check (`opt2.fare?.highOrder > highOrder`) and route-aware `practicalNote` / `NRCoT 16.2` rule body.
- `tests/engine.test.mjs`: Add unit tests for BML Thameslink-core `calcWeeklyCurve()` season parity (Brighton → London Bridge vs Brighton → London Victoria), `calcWeeklyCurve(input, { month: 7 })`, and MML short-start (`Luton Airport Parkway -> TfL Zone 2` and `Luton Airport Parkway -> London St Pancras`) NRCoT rule cards and non-MKC wording.

### Out-of-Scope
- Adding new fares or new season ticket periods (covered in `TICK-P04-01`, `TICK-P04-02`).
- UI changes in `public/js/app.js` or `public/js/charts.js`.

## 4. Technical Constraints & Governance Alignment
- Must uphold `ADR-0006` (data-driven multi-corridor routing with no hardcoded WCML/ECML assumptions).
- Must not break existing WCML MKC–EUS benchmark tests or `anomalies-data.js` parity.

## 5. Acceptance Criteria
1. `calcWeeklyCurve({ from: 'Brighton', to: 'London Bridge', ... })` returns `sevenDaySeason: 130.1` and `flexiPerDay: 48.13` (matching `seasonComparison`), whereas `Brighton -> London Victoria` returns `142.0`.
2. `calcWeeklyCurve(input, { month: 7 })` forwards `month` to `evaluateJourney()` so July/August 16–25 £12 peak minimum-fare exemptions match single-day evaluations.
3. MML short-start journeys (`Luton Airport Parkway -> TfL Zone 2` and `Luton Airport Parkway -> London St Pancras`) emit both `NRCoT 16.2` and `NRCoT 16.1` rule cards and do NOT mention `"MKC"` or `"KM/MK"`.
4. WCML MKC short-start journeys continue to include the MKC OPR/KM/MK guidance.
5. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
