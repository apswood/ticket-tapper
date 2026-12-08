# Ticket TICK-P04-03: Add Automated Fare Dataset Verification Script & Annual Tariff Refresh Runbook

## Metadata
- **Ticket ID:** `TICK-P04-03`
- **Priority:** `P3`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `4.3`, Decision `D3`), `docs/adr/0003-static-generated-data-modules-and-freshness-gates.md`
- **Phase:** `Phase 4`
- **Milestone:** `M4`
- **Stream Classification:** `Concurrent (Stream B)` (`Stream B — Build/CI`)
- **Target Branch:** `feat/m4-phase4-fare-verification-runbook`

## 1. Context & Objectives
As `FARES_DB` scales past 400+ rows and prepares for Phase 5 corridor expansions (`GWML`, `GEML`, `SEML/HS1`), manual inspection of `public/js/data.js` is error-prone during annual UK rail fare rounds (March TfL / National Rail revisions and December timetable/extension updates). Existing unit tests check station references and Anytime/Off-Peak presence, but do not systematically audit monotonic PAYG caps, duplicate fare rows, `singleFare <= baseAdultFare` bounds, `FARES_META` consistency, or `SEASON_FARES` coverage across contactless boundaries.

**Objectives:**
1. Create a zero-dependency Node.js audit script `scripts/verify-fares.mjs` (wired as `npm run verify:fares` and called in `.github/workflows/ci.yml`).
2. Author `docs/tariff-refresh-runbook.md` documenting the repeatable checklist for March/December fare rounds (TfL CSV rebuild via `build:zones`, BR Fares sampling, `verify:fares`, `build:anomalies`, and test/deploy verification).

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P02-03`
- **Blocks:** `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03`, `TICK-P07-01`
- **Concurrency Compatibility:** Safe to run in parallel with `TICK-P04-01` and `TICK-P04-02` (Wave 4.1). Write ownership is `scripts/verify-fares.mjs`, `docs/tariff-refresh-runbook.md`, `package.json`, and `.github/workflows/ci.yml`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `scripts/verify-fares.mjs`: Validates:
  - Zero duplicate `(route, origin, destination, ticketType, operator, travelWindow)` tuples in `FARES_DB`.
  - Price sanity: `baseAdultFare > 0`, `singleFare == null || (singleFare > 0 && singleFare <= baseAdultFare)`, `paygDailyOffPeakCap <= paygDailyPeakCap`, `paygWeeklyCap > paygDailyPeakCap`.
  - Monotonic cap sanity along each corridor (with explicit allowlist for known anomalies/zonal plateaus).
  - Every `SEASON_FARES` station exists in `STATIONS`, `flexi8 > sevenDay`, and `sevenDay > 0`.
  - Every `ROUTE_META` entry has valid `defaultTerminal` (or `null` for `TL`) and valid `oysterLastOrder`/`contactlessLastOrder` bounds.
  - `FARES_META.fareCount === FARES_DB.length` and `FARES_META.stationCount === STATIONS.length`.
- `package.json`: Add `"verify:fares": "node scripts/verify-fares.mjs"`.
- `.github/workflows/ci.yml`: Run `npm run verify:fares` in `test-and-check`.
- `docs/tariff-refresh-runbook.md`: Step-by-step annual tariff refresh procedure.

### Out-of-Scope
- Live scraping of external websites (BR Fares / TfL) in CI (offline/deterministic CI requirement per `ADR-0001` and `ADR-0004`).
- Modifying fare prices in `public/js/data.js`.

## 4. Technical Constraints & Governance Alignment
- Zero npm dependencies; runs on Node 22 ESM (`ADR-0001`).
- Must exit `0` on pass and non-zero with exact row IDs/station names on failure.

## 5. Acceptance Criteria
1. `npm run verify:fares` exits `0` against the current dataset and prints a concise summary of checked stations, corridors, fares, and season rows.
2. Introducing a duplicate fare row or `singleFare > baseAdultFare` causes `scripts/verify-fares.mjs` to exit `1` with an actionable error message.
3. `.github/workflows/ci.yml` executes `npm run verify:fares` on every PR and deploy gate.
4. `docs/tariff-refresh-runbook.md` documents the full March/December refresh workflow including `build:zones`, `verify:fares`, `build:anomalies`, `npm test`, and `npm run check`.

## 6. Verification Method & Commands
```bash
npm run verify:fares
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
