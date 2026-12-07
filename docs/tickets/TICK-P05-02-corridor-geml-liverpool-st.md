# Ticket TICK-P05-02: Add GEML Corridor (`London Liverpool Street` – `Colchester`)

## Metadata
- **Ticket ID:** `TICK-P05-02`
- **Priority:** `P4`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `5.2`, Decision `D6`), `docs/adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md`
- **Phase:** `Phase 5`
- **Milestone:** `M5`
- **Stream Classification:** `Concurrent (Stream A)` (`Stream A — Core/Engine`)
- **Target Branch:** `feat/m5-phase5-corridor-geml`

## 1. Context & Objectives
Adding the **Great Eastern Main Line (`GEML`)** out of `London Liverpool Street` covers Essex and East London commuters across Elizabeth line / Greater Anglia services, capturing Oyster/Contactless boundaries at Shenfield (Zone C / Elizabeth line) and classic Greater Anglia fares through Chelmsford, Witham, and Colchester.

**Objectives:**
1. Add `GEML` stations (`London Liverpool Street`, `Stratford`, `Romford`, `Shenfield`, `Ingatestone`, `Chelmsford`, `Witham`, `Colchester`) to `STATIONS` with verified Oyster/Contactless boundaries and caps.
2. Add `ROUTE_META.GEML`, `TERMINUS_ACCESSIBILITY.GEML`, verified `FARES_DB` rows (Anytime, Off-Peak, Super Off-Peak, Travelcards, PAYG, and U12 `NLC 0790`), and `SEASON_FARES`.
3. Update `public/js/tfl-lookup.js` (`ALIAS_TO_MAIN`, `LEGACY_STATION_ALIASES` for `NR:Liverpool Street`), regenerate `public/js/anomalies-data.js`, and add automated GEML completeness and routing tests.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P04-01`, `TICK-P04-03`
- **Blocks:** None
- **Concurrency Compatibility:** Runs in Wave 5.1 alongside `TICK-P05-01` and `TICK-P05-03`; serialize merges into `public/js/data.js`, `public/js/anomalies-data.js`, and `tests/engine.test.mjs` per the Shared-File Collision Protocol.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/data.js`: Add `GEML` stations (`London Liverpool Street` with `crossFallback: 'TfL Zone 1'`), `ROUTE_META.GEML`, `MAIN_ROUTES` entry, `TERMINUS_ACCESSIBILITY.GEML`, verified `GEML` fares (with inline 15th-column single fares), and `SEASON_FARES`.
- `public/js/tfl-lookup.js`: Add `Liverpool Street` / `NR:Liverpool Street` alias mapping without duplicating `Stratford` in unified search.
- `public/js/anomalies-data.js`: Regenerated via `npm run build:anomalies`.
- `tests/engine.test.mjs`: Automated GEML completeness test + Shenfield contactless boundary + Liverpool Street `crossFallback` tests.
- `README.md`: Update corridor, station, and fare counts.

### Out-of-Scope
- West Anglia Main Line / Stansted Express (separate corridor).
- `GWML` (`TICK-P05-01`) and `SEML/HS1` (`TICK-P05-03`).

## 4. Technical Constraints & Governance Alignment
- Must follow `ADR-0006` (`ROUTE_META`, `crossFallback`) with zero hardcoded `GEML` branches in `engine.js`.
- Must pass `npm run verify:fares` (`TICK-P04-03`) with zero duplicates or cap anomalies.
- Keep `Stratford` unified search deduplicated cleanly if promoted to `STATIONS`.

## 5. Acceptance Criteria
1. Every non-terminus `GEML` station has verified Anytime and Off-Peak direct fares to `London Liverpool Street` and accurate Oyster/Contactless flags and caps.
2. `Shenfield` reflects contactless/Oyster validity and weekly capping, while `Chelmsford`, `Witham`, and `Colchester` report Contactless N/A.
3. `London Liverpool Street -> Hemel Hempstead` falls back to a `TfL Zone 1` cross-London trip, and `NR:Liverpool Street` resolves cleanly as a legacy alias.
4. `npm run build:anomalies && npm run verify:fares && npm test && npm run check` exits `0`.

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm run verify:fares
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
