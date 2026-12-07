# ADR-0003: Static Generated Data Modules & Automated Freshness Gates

- **Status:** Accepted
- **Date:** 2026-12-07
- **Decision ID:** D3
- **Related Tickets:** `TICK-P02-03`, `TICK-P04-01`, `TICK-P04-03`

## Context
Two datasets in `ticket-tapper` are expensive to compute or bulky to ship raw:
1. The **659-station TfL + London National Rail directory** (derived from multiple official TfL CSVs with nearest-Tube Haversine calculations).
2. The **Fare Anomalies rankings** (evaluating thousands of station-pair × travel-window × journey-type combinations across `FARES_DB`).

Computing anomalies on page load would block the main thread for ~1.8 seconds on every visit, while shipping raw CSVs would bloat payload size and require a client-side CSV parser.

## Decision
1. Pre-compile the TfL station directory into compact array-of-tuples ESM (`public/js/tfl-zones.js`, 48.6 KB) via `scripts/build-tfl-zones.mjs` and **lazy-load** it on demand via dynamic `import('./tfl-zones.js')` in `public/js/tfl-lookup.js` (`ensureTflZonesLoaded()`).
2. Pre-compute fare anomalies, Zones 1–2 vs PAYG rankings, and route-gap tables into `public/js/anomalies-data.js` (12.6 KB) via `scripts/build-anomalies.mjs` and lazy-load it when opening `#anomalies`.
3. Enforce **build-time freshness** via `tests/engine.test.mjs:1596-1600`, which recomputes `computeFareAnomalies()` in CI and fails if `public/js/anomalies-data.js` is stale.
4. Keep hand-curated rail fares in `public/js/data.js` with inline 15th-column single fares (`rowSingleFare`) so appended rows never shift positional `VERIFIED_SINGLE_FARES` IDs, backed by automated completeness tests and a dedicated verification script (`TICK-P04-03`).

## Consequences
- **Positive:** Initial calculator load avoids parsing 659 TfL stations and avoids running ~21,000 anomaly evaluations in the browser; CI guarantees generated files never drift from `data.js` or `engine.js`.
- **Negative:** Contributors modifying fares in `public/js/data.js` must re-run `npm run build:anomalies` before committing; failure to do so is immediately caught by `npm test`.
