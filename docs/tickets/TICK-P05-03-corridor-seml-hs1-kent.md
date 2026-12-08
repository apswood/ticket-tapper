# Ticket TICK-P05-03: Add SEML / HS1 Kent Corridor (`St Pancras` / `Charing Cross` – `Ashford International`)

## Metadata
- **Ticket ID:** `TICK-P05-03`
- **Priority:** `P4`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `5.3`, Decision `D6`), `docs/adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md`
- **Phase:** `Phase 5`
- **Milestone:** `M5`
- **Stream Classification:** `Concurrent (Stream A)` (`Stream A — Core/Engine`)
- **Target Branch:** `feat/m5-phase5-corridor-seml-hs1`

## 1. Context & Objectives
Southeastern Main Line & High Speed 1 (`SEML` / `HS1`) out of `London St Pancras`, `London Charing Cross`, and `London Bridge` features some of the widest same-journey route-restricted fare gaps in the UK rail network (`Plus High Speed` vs `Not Valid on HS1` / classic routes via Sevenoaks and Tonbridge). Adding this corridor extends `ticket-tapper` into Kent and enriches the Fare Anomalies "Same journey, different routes" table.

**Objectives:**
1. Add `SEML` stations (`London Charing Cross` with `crossFallback: 'TfL Zone 1'`, `Orpington`, `Sevenoaks`, `Tonbridge`, `Tunbridge Wells`, `Ebbsfleet International`, `Ashford International`) and link `London St Pancras` / `London Bridge` via `alsoRoutes`.
2. Add `ROUTE_META.SEML`, `TERMINUS_ACCESSIBILITY.SEML`, verified `FARES_DB` rows (both `Plus High Speed` and `Not Valid on HS1` / classic fares where applicable, with inline 15th-column single fares), and `SEASON_FARES`.
3. Update `public/js/tfl-lookup.js` (`ALIAS_TO_MAIN`, `LEGACY_STATION_ALIASES` for `NR:Charing Cross`), regenerate `public/js/anomalies-data.js`, and add automated SEML/HS1 completeness and route-gap tests.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P04-01`, `TICK-P04-03`
- **Blocks:** None
- **Concurrency Compatibility:** Runs in Wave 5.1 alongside `TICK-P05-01` and `TICK-P05-02`; serialize merges into `public/js/data.js`, `public/js/anomalies-data.js`, and `tests/engine.test.mjs` per the Shared-File Collision Protocol.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/data.js`: Add `SEML` stations, `ROUTE_META.SEML`, `MAIN_ROUTES` entry, `TERMINUS_ACCESSIBILITY.SEML`, verified `SEML`/`HS1` fares (including `Plus High Speed` vs `Not Valid on HS1` route-restricted fares), and `SEASON_FARES`.
- `public/js/tfl-lookup.js`: Add `Charing Cross` / `NR:Charing Cross` alias mapping.
- `public/js/anomalies-data.js`: Regenerated via `npm run build:anomalies`.
- `tests/engine.test.mjs`: Automated SEML completeness test + HS1 vs classic route-gap test + `Charing Cross` `crossFallback` test.
- `README.md`: Update corridor, station, and fare counts.

### Out-of-Scope
- Eurostar international fares (outside UK National Rail domestic tariff scope).
- `GWML` (`TICK-P05-01`) and `GEML` (`TICK-P05-02`).

## 4. Technical Constraints & Governance Alignment
- Must follow `ADR-0006` (`ROUTE_META`, `alsoRoutes`, `crossFallback`) and verify `londonEndOk()` behaviour if St Pancras (`HS1`) vs Charing Cross/London Bridge (`Classic`) differ in pricing.
- Must pass `npm run verify:fares` (`TICK-P04-03`) with zero duplicates or cap anomalies.

## 5. Acceptance Criteria
1. Every non-terminus `SEML` station has verified Anytime and Off-Peak direct fares and accurate Oyster/Contactless flags and caps (`Orpington` Zone 6, `Sevenoaks` contactless extension, outer Kent non-contactless).
2. `Ashford International` and `Tonbridge`/`Sevenoaks` fares correctly model `Not Valid on HS1` vs `Plus High Speed` price differences in both the Calculator and `computeRouteGaps()`.
3. `NR:Charing Cross` legacy alias resolves cleanly to `London Charing Cross`.
4. `npm run build:anomalies && npm run verify:fares && npm test && npm run check` exits `0`.

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm run verify:fares
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```

## 7. Implementation Notes (Done, Dec 2026)
- Fares are from the RDM fares feed (generated 07/12/2026), spot-checked against BRFares (Sevenoaks, Tonbridge, Tunbridge Wells, Ebbsfleet, Ashford to London; every price matched) and the National Rail PAYG caps table (valid 8 Mar 2026).
- **Design decision:** Ebbsfleet and Ashford are not on the Sevenoaks line, so a single linear `SEML` order would let the calculator offer false "start short" tickets (for example Tunbridge Wells using an Ebbsfleet ticket). The corridor is split into `SEML` (London Charing Cross / London Bridge via Orpington 2, Sevenoaks 3, Tonbridge 4, Tunbridge Wells 5, Ashford 6) and a new `HS1` route (London St Pancras, Ebbsfleet 2, Ashford with `alsoRoutes: ['HS1']`). `London St Pancras` gains `HS1` and `London Bridge` gains `SEML` in `alsoRoutes`. Ashford to St Pancras resolves to `HS1`; Ashford to Charing Cross / London Bridge resolves to `SEML`; Ebbsfleet to Charing Cross falls back to a Zone 1 trip.
- Both `Not Valid on HS1` (route 00130, £75.60 SDR) and `Plus High Speed` (route 00131, £90.50 SDR) fares are kept for Ashford, so `computeRouteGaps()` and the Calculator show the gap. Tonbridge also carries `Via Redhill` fares, priced to London Bridge only.
- Engine: `ROUTE_META.<route>.terminalPriced` replaces the hard-coded `MML` / `BML` check in `londonEndOk()`, and is set on `MML`, `BML` and `SEML` (Charing Cross, London Bridge and St Pancras are priced separately).
- Oyster and contactless: Orpington is Zone 6 (both); Sevenoaks is contactless only (£38.10 / £21.80 / £137.50); Tonbridge, Tunbridge Wells, Ebbsfleet and Ashford have neither.
- `tfl-lookup.js`: `Charing Cross` alias plus legacy `NR:Charing Cross`.
- Tests: SEML / HS1 completeness, route-gap and routing tests in `tests/engine.test.mjs`.
