# Ticket TICK-P02-03: Complete LTN U12 Single Fare, Sync `README.md`, and Enforce `sw.js` Precache Completeness in CI

## Metadata
- **Ticket ID:** `TICK-P02-03`
- **Priority:** `P2`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `2.3`, Decisions `D3`, `D5`), `docs/adr/0003-static-generated-data-modules-and-freshness-gates.md`, `docs/adr/0005-offline-first-pwa-service-worker-strategy.md`
- **Phase:** `Phase 2`
- **Milestone:** `M2`
- **Stream Classification:** `Concurrent (Stream B)` (`Stream B — Build/CI`)
- **Target Branch:** `chore/m2-phase2-ltn-fare-docs-sw-check`

## 1. Context & Objectives
Three hygiene and data gaps were identified in the repository audit:
1. `public/js/data.js:784`: The `Luton Airport Parkway` Off-Peak Day Return (Zones 1–2 Tube/DLR, `CDR`, £26.90) is the only MML U12 row missing its 15th-column verified single fare, causing one-way single evaluations to fall back to 50% (£13.45) with `singleLegWarning: true`.
2. `README.md:7,9`: Still states `383 corridor fares` / `383 fares` (now `393` fares) and omits documentation of the Fare Anomalies (`#anomalies`) tab and `npm run build` / `npm run build:anomalies` scripts.
3. `scripts/check-site.mjs`: Does not verify that `public/sw.js` `PRECACHE_ASSETS` covers every runtime JS/CSS asset in `public/js/` and `public/styles/`, which allowed `/js/anomalies.js` to be omitted from `sw.js`.

**Objectives:**
1. Verify and add the explicit 15th-column single fare for `Luton Airport Parkway` Off-Peak U12 (`public/js/data.js:784`) and regenerate `public/js/anomalies-data.js`.
2. Update `README.md` to accurately reflect `393` fares, the Fare Anomalies (`#anomalies`) view, and all `package.json` build/check commands.
3. Extend `scripts/check-site.mjs` to parse `PRECACHE_ASSETS` in `public/sw.js` and fail if any runtime `.js` or `.css` file under `public/js/` or `public/styles/` is missing from `PRECACHE_ASSETS`.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P01-02`, `TICK-P01-03`
- **Blocks:** `TICK-P04-01`, `TICK-P04-03`
- **Concurrency Compatibility:** Safe to run in parallel with `TICK-P02-01`, `TICK-P02-02`, and `TICK-P02-04` (Wave 2.1). Coordinate `public/js/data.js` edits cleanly before Phase 4.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/data.js`: Populate verified 15th-column `rowSingleFare` on row 784 (`Luton Airport Parkway` Off-Peak U12).
- `public/js/anomalies-data.js`: Re-run `npm run build:anomalies` to ensure freshness.
- `README.md`: Update fare count to `393`, document `#anomalies`, and list `npm run build` and `npm run build:anomalies`.
- `scripts/check-site.mjs`: Add automated check verifying every `.js` in `public/js/` and every `.css` in `public/styles/` is listed in `public/sw.js` `PRECACHE_ASSETS` (and every listed precache entry exists on disk).
- `tests/engine.test.mjs`: Assert `Luton Airport Parkway -> TfL Zone 2` Single Off-Peak uses the verified explicit single fare with `singleLegWarning: false`.

### Out-of-Scope
- Adding new U12 fares for non-MML corridors (covered in `TICK-P04-01`).
- Building the standalone `scripts/verify-fares.mjs` tool (covered in `TICK-P04-03`).

## 4. Technical Constraints & Governance Alignment
- Must obey the no-em-dash check in `scripts/check-site.mjs:106-118` when editing `README.md`.
- Must keep `anomalies-data.js` in exact sync with `computeFareAnomalies()` (`ADR-0003`).

## 5. Acceptance Criteria
1. `public/js/data.js:784` includes a verified 15th-column single fare and `tests/engine.test.mjs` asserts `usesExplicitSingle === true` and `singleLegWarning === false`.
2. `README.md` reflects the exact fare count (`393`), documents `#anomalies`, and passes the no-em-dash hygiene check.
3. `scripts/check-site.mjs` fails with a clear diagnostic if any `.js` in `public/js/` or `.css` in `public/styles/` is absent from `public/sw.js` `PRECACHE_ASSETS`, or if any `PRECACHE_ASSETS` path does not exist on disk.
4. `npm run build:anomalies && npm test && npm run check` exits `0`.

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
