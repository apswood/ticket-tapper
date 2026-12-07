# Ticket TICK-P05-01: Add GWML / Elizabeth Line Corridor (`London Paddington` – `Oxford`)

## Metadata
- **Ticket ID:** `TICK-P05-01`
- **Priority:** `P4`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `5.1`, Decision `D6`), `docs/adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md`
- **Phase:** `Phase 5`
- **Milestone:** `M5`
- **Stream Classification:** `Concurrent (Stream A)` (`Stream A — Core/Engine`)
- **Target Branch:** `feat/m5-phase5-corridor-gwml`

## 1. Context & Objectives
`ticket-tapper` currently covers 7 main corridors (`WCML`, `ECML`, `MML`, `BML`, `SWML`, `PDL`, `WRL`) plus `TL`. Adding the **Great Western Main Line / Elizabeth line (`GWML`)** out of `London Paddington` extends coverage to one of London's highest-volume commuter corridors, including contactless PAYG out to Reading (Project Oval / Elizabeth line) and classic paper/e-ticket boundaries at Didcot Parkway and Oxford.

**Objectives:**
1. Add `GWML` stations (`London Paddington`, `Ealing Broadway`, `Hayes & Harlington`, `Slough`, `Maidenhead`, `Twyford`, `Reading` via `alsoRoutes: ['GWML']`, `Didcot Parkway`, `Oxford`) to `STATIONS` with verified Oyster/Contactless boundaries and caps.
2. Add `ROUTE_META.GWML`, `TERMINUS_ACCESSIBILITY.GWML`, verified `FARES_DB` rows (Anytime, Off-Peak, Super Off-Peak, Travelcards, PAYG, and U12 `NLC 0790` where applicable), and `SEASON_FARES`.
3. Update `public/js/tfl-lookup.js` (`ALIAS_TO_MAIN`, `LEGACY_STATION_ALIASES` for `NR:Paddington` / `NR:Ealing Broadway`), regenerate `public/js/anomalies-data.js`, and add automated GWML completeness and routing tests.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P04-01`, `TICK-P04-03`
- **Blocks:** None
- **Concurrency Compatibility:** Runs in Wave 5.1 alongside `TICK-P05-02` and `TICK-P05-03`; serialize merges into `public/js/data.js`, `public/js/anomalies-data.js`, and `tests/engine.test.mjs` per the Shared-File Collision Protocol.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/data.js`: Add `GWML` stations (`London Paddington` with `crossFallback: 'TfL Zone 1'`), `ROUTE_META.GWML`, `MAIN_ROUTES` entry, `TERMINUS_ACCESSIBILITY.GWML`, verified `GWML` fares (appended with inline 15th-column single fares), and `SEASON_FARES`.
- `public/js/tfl-lookup.js`: Map `Paddington` / `NR:Paddington` (and `Ealing Broadway` if promoted) cleanly without breaking saved routes or unified search.
- `public/js/anomalies-data.js`: Regenerated via `npm run build:anomalies`.
- `tests/engine.test.mjs`: Automated GWML completeness test + Reading multi-route (`WRL` vs `GWML`) and Paddington `crossFallback` tests.
- `README.md`: Update corridor, station, and fare counts.

### Out-of-Scope
- Heathrow Express / Heathrow Airport rail-air premium fares (separate tariff regime).
- `GEML` (`TICK-P05-02`) and `SEML/HS1` (`TICK-P05-03`).

## 4. Technical Constraints & Governance Alignment
- Must follow `ADR-0006` (`ROUTE_META`, `alsoRoutes`, `crossFallback`) with zero hardcoded `GWML` branches in `engine.js`.
- Reading (`RDG`) is already on `WRL`; reuse it cleanly via `alsoRoutes` or verify order resolution so `Reading <-> London Waterloo` (`WRL`) and `Reading <-> London Paddington` (`GWML`) both resolve accurately.
- Must pass `npm run verify:fares` (`TICK-P04-03`) with zero duplicates or cap anomalies.

## 5. Acceptance Criteria
1. Every non-terminus `GWML` station has verified Anytime and Off-Peak direct fares to `London Paddington` and accurate Oyster/Contactless flags and caps.
2. `Reading -> London Paddington` resolves to `GWML`, `Reading -> London Waterloo` remains `WRL`, and `London Paddington -> Hemel Hempstead` falls back to a `TfL Zone 1` cross-London trip.
3. `NR:Paddington` legacy alias resolves cleanly to `London Paddington`.
4. `npm run build:anomalies && npm run verify:fares && npm test && npm run check` exits `0`.

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm run verify:fares
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
