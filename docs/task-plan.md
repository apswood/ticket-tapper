# Ticket Tapper Fares — Master Task Plan

**Repository:** `ticket-tapper` ([fares.apswood.uk](https://fares.apswood.uk/))  
**Last Updated:** 2026-12-07  
**Baseline Commit:** `38dc8ea` (`Add South Western lines from Waterloo and a fare anomalies page`) + uncommitted working-tree feature set (393 fares, MML Zones 1–2 Tube/DLR `NLC 0790`, LU paper-ticket constraints, search-first UI, `sw.js` `v8`)

---

## 1. Current Progress Snapshot (Milestone M0 — Shipped Baseline)

### Shipped & Committed (`M0` — Done)
- **Zero-dependency Cloudflare Workers Static Assets app** (`wrangler.jsonc`, `package.json`, `public/`): 6 views (`#calculator`, `#anomalies`, `#fares`, `#stations`, `#zones`, `#benchmark`).
- **73 core stations & 7 main rail corridors**: WCML, ECML, MML, BML, SWML, PDL, WRL + Thameslink cross-London (`TL`) + TfL Zones 1–6 (`CROSS`) (`3c97588`, `a0fd2de`, `38dc8ea`).
- **659-station TfL Zone Lookup**: Precompiled compact tuples (`public/js/tfl-zones.js`) lazily loaded via `ensureTflZonesLoaded()`, supporting 107 Zones 1–3 London National Rail `NR:<Name>` virtual stations with mixed-mode tariffs and nearby-Tube saving tips (`<= 1.2 km`).
- **Exact fare engine & precomputed anomalies**: Spreadsheet-parity `floorTo5p()`, Season/Flexi 8-in-28 comparison, Railcard breakeven, MKC–EUS benchmark, and deterministic `anomalies-data.js` (`scripts/build-anomalies.mjs`).
- **CI/CD & Security Hygiene**: GitHub Actions `.github/workflows/ci.yml` + `deploy.yml` with `npm test`, `npm run check`, `npm run build`, `deploy:dry-run`, checksum-verified `gitleaks 8.18.4`, strict CSP (`script-src 'self'`), and offline PWA service worker.

### In-Progress Working Tree (Pre-M1 Uncommitted Feature Set)
- `public/js/data.js`: +10 MML Zones 1–2 Tube/DLR (`NLC 0790`) fares (**393 fares total**), `Zone 1-2 only` London travel add-on, `TERMINUS_ACCESSIBILITY`, per-fare `ticketFulfilment`/`eticketAllowed`, `sac-z2-network-rc` preset.
- `public/js/engine.js`: LU paper-ticket constraints (`requiresPaper`, `luOriginBlocked`, `digitalAlternative`), `ticketFormat` (`all`/`digital`/`eticket`/`paper`), `avoidShortStart`, `stepFree` accessibility rules.
- `public/js/anomalies.js` & `anomalies-data.js`: Added `computeZonalBeatsPayg()` and `buildAnomaliesTablesHtml()`.
- `public/index.html`, `public/js/app.js`, `public/styles/app.css`, `public/styles/br.css`, `public/sw.js` (`v8`), `tests/engine.test.mjs` (+301 lines): Search-first landing, progressive disclosure, Cool Slate + Rail Blue + Emerald redesign.
- **Current Verification Health**: `node --test tests/engine.test.mjs` (**54/54 PASS**), `node scripts/check-site.mjs` (**PASS**). `P0` security vulnerabilities confirmed: **0**.

---

## 2. Milestones & Phases Overview

| Milestone | Phase | Goal | Tickets | Primary Streams |
| :--- | :--- | :--- | :--- | :--- |
| **M0** | Phase 0 | Shipped baseline (WCML/ECML/MML/BML/SWML/PDL/WRL, TfL Zones, Anomalies, CI/Deploy) | Baseline (`Done`) | All |
| **M1** | Phase 1 | Release Hardening & Critical Bug Fixes (Oyster caps, `dist/` deploy, SW precache, responsive UI) | `TICK-P01-01`..`04` (4) | A (CP), B (CP), C, D |
| **M2** | Phase 2 | Architecture Modularisation & Defect Cleanup (`app.js` split, weekly curve, short-start copy, data/CSS hygiene) | `TICK-P02-01`..`04` (4) | D (CP), A, B |
| **M3** | Phase 3 | Accessibility, UX Polish & Verification Automation (ARIA/keyboard, search UX, SW banner, headless smoke tests) | `TICK-P03-01`..`04` (4) | E, D, C, F (CP) |
| **M4** | Phase 4 | Fare Engine & Coverage Expansion (All-corridor Z1–2 `NLC 0790`, Monthly/Annual seasons, tariff verification tooling) | `TICK-P04-01`..`03` (3) | A (CP), B |
| **M5** | Phase 5 | Next-Generation Corridors (GWML/Elizabeth line, GEML, SEML/HS1) | `TICK-P05-01`..`03` (3) | A |
| **M6** | Phase 6 | Rail Data Marketplace (Open Licence Compliance, Build ETL, Cached Darwin LDBWS Worker), Multi-Terminus Planner & Cross-London Dijkstra Pathfinding | `TICK-P06-01`..`05` (5) | B (CP), C (CP), A (CP) |

**Critical Path (longest dependency chain):**
`TICK-P01-04` -> `TICK-P02-01` -> `TICK-P03-01` -> `TICK-P03-04` (UI/QA track)  
`TICK-P01-01` / `TICK-P01-02` -> `TICK-P02-02` / `TICK-P02-03` -> `TICK-P04-01` / `TICK-P04-03` -> `TICK-P05-01..03` (Engine/Data track)

---

## 3. Decision Coverage Matrix

| Decision ID | Architectural Decision | ADR Reference | Governed Tasks & Tickets |
| :--- | :--- | :--- | :--- |
| **D1** | Zero-dependency vanilla ESM deployed to Cloudflare Workers Static Assets (`dist/` fingerprinted bundle) | [ADR-0001](./adr/0001-zero-dependency-static-assets-cloudflare-workers.md) | `1.2` (`TICK-P01-02`), `2.1` (`TICK-P02-01`), `3.3` (`TICK-P03-03`) |
| **D2** | Exact spreadsheet-parity `FLOOR(x, 0.05)` railcard & Oyster cap currency math | [ADR-0002](./adr/0002-exact-floor-5p-railcard-currency-math.md) | `1.1` (`TICK-P01-01`), `2.2` (`TICK-P02-02`), `4.2` (`TICK-P04-02`) |
| **D3** | Static generated data modules (`tfl-zones.js`, `anomalies-data.js`) with automated freshness & integrity gates | [ADR-0003](./adr/0003-static-generated-data-modules-and-freshness-gates.md) | `2.3` (`TICK-P02-03`), `4.1` (`TICK-P04-01`), `4.3` (`TICK-P04-03`) |
| **D4** | Strict self-hosted CSP (`script-src 'self'`), zero cookies, zero third-party runtime assets, pinned CI supply chain | [ADR-0004](./adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md) | `1.2` (`TICK-P01-02`), `3.3` (`TICK-P03-03`), `3.4` (`TICK-P03-04`) |
| **D5** | Offline-first PWA Service Worker with complete precache manifest and version-safe cache matching | [ADR-0005](./adr/0005-offline-first-pwa-service-worker-strategy.md) | `1.3` (`TICK-P01-03`), `2.3` (`TICK-P02-03`), `3.3` (`TICK-P03-03`) |
| **D6** | Data-driven multi-corridor routing (`ROUTE_META`, `alsoRoutes`, `crossFallback`, Thameslink core aliases) | [ADR-0006](./adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md) | `2.2` (`TICK-P02-02`), `4.1` (`TICK-P04-01`), `5.1`–`5.3` (`TICK-P05-01..03`) |
| **D7** | Accessible progressive-disclosure UI with modular view controllers and headless browser verification | [ADR-0001](./adr/0001-zero-dependency-static-assets-cloudflare-workers.md), [ADR-0004](./adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md) | `1.4` (`TICK-P01-04`), `2.1` (`TICK-P02-01`), `2.4` (`TICK-P02-04`), `3.1` (`TICK-P03-01`), `3.2` (`TICK-P03-02`), `3.4` (`TICK-P03-04`) |
| **D8** | Rail Data Marketplace hybrid integration (build-time ETL + single cached Worker `/api/departures`) with strict Open Licence compliance (attribution, non-endorsement, `"as is"` notice, no raw resale, secret hygiene) | [ADR-0007](./adr/0007-rdm-data-integration-and-licence-compliance.md) | `6.1` (`TICK-P06-01`), `6.2` (`TICK-P06-02`), `6.3` (`TICK-P06-03`), `6.4` (`TICK-P06-04`), `6.5` (`TICK-P06-05`) |

---

## 4. Detailed Phase & Atomic Task Breakdown

### Phase 1 — Milestone M1: Release Hardening & Critical Bug Fixes

- **Task 1.1 (`TICK-P01-01` | `P1` | Stream A — Critical Path):** Fix Senior & Disabled Persons Railcard Oyster off-peak daily cap in Option 4 (`public/js/engine.js:719-724`), align `16-17 Saver` Oyster cap behaviour, and clarify `Zone 1-2 only` vs `Heavy` add-on calculation (`engine.js:203-219`).
  - **Done when:** `npm test` exits `0` with new unit tests asserting Senior/Disabled Oyster off-peak daily caps on Watford Junction, East Croydon, and Pure Tube routes, and `npm run check` exits `0`.
- **Task 1.2 (`TICK-P01-02` | `P1` | Stream B — Critical Path):** Wire `wrangler.jsonc` and `.github/workflows/deploy.yml` to build and deploy fingerprinted `./dist` (`scripts/build-dist.mjs`), pin `wrangler` version in CI, and pin GitHub Actions to commit SHAs.
  - **Done when:** `npm run build && npm run check && npm run deploy:dry-run` exits `0` packaging `./dist` with immutable hashed asset headers and zero broken imports.
- **Task 1.3 (`TICK-P01-03` | `P1` | Stream C — Concurrent):** Add `/js/anomalies.js` to `PRECACHE_ASSETS` in `public/sw.js`, fix query-string vs bare-path cache fallback mismatch (`sw.js:79-88`), add 192x192 & 512x512 PNG icons and unified branding/`theme-color` to `public/manifest.webmanifest`, `public/index.html`, and `public/404.html`.
  - **Done when:** `npm run check` and `npm run build` exit `0`, `dist/sw.js` precaches every runtime JS/CSS bundle including `anomalies.*.js`, and `manifest.webmanifest` declares valid 192px/512px PNG icons.
- **Task 1.4 (`TICK-P01-04` | `P1` | Stream D — Concurrent):** Fix responsive `optionsDisclosure` viewport resize lock (`app.js:2415-2418`, `br.css:103-105`), sync `#calculator?<params>` URL updates & eliminate double-renders (`app.js:204,234-239,1815-1845`), and fix mobile sticky table columns & winner-row transparency (`app.css`/`br.css`).
  - **Done when:** `npm test && npm run check` exits `0` with `app.js` under the 95 KB budget and zero duplicate `renderCalculator()` invocations on route/preset transitions.

### Phase 2 — Milestone M2: Architecture Modularisation & Defect Cleanup

- **Task 2.1 (`TICK-P02-01` | `P2` | Stream D — Critical Path):** Split `public/js/app.js` (currently 94.8 KB / 95.0 KB budget) into focused ES modules (`public/js/views/calculator.js`, `fares.js`, `stations.js`, `zones.js`, `benchmark.js`) and update `scripts/check-site.mjs` size budgets and `public/sw.js` precache list.
  - **Done when:** `npm test && npm run check && npm run build` exits `0` with `public/js/app.js` <= 45 KB and all relative module imports resolving cleanly in both `public/` and `dist/`.
- **Task 2.2 (`TICK-P02-02` | `P2` | Stream A — Concurrent):** Fix `calcWeeklyCurve()` to apply BML `thameslinkOnly` season fares (`engine.js:1416-1423`) and forward `opts` (e.g. `month`), and generalize `shortStartWins` & `NRCoT 16.2` copy for non-WCML short-starts (`engine.js:974,1031-1046`).
  - **Done when:** `npm test` exits `0` with assertions proving Brighton→London Bridge weekly curve matches `thameslinkOnly` season (£130.10) and MML Luton U12 short-start emits `NRCoT 16.1`/`16.2` without MKC-hardcoded text.
- **Task 2.3 (`TICK-P02-03` | `P2` | Stream B — Concurrent):** Add verified single fare for `Luton Airport Parkway` Off-Peak U12 (`public/js/data.js:784`), update `README.md` fare count (`393`) and `#anomalies` docs, and extend `scripts/check-site.mjs` to assert `public/sw.js` precaches every runtime JS/CSS asset.
  - **Done when:** `npm test && npm run check` exits `0` and `check-site.mjs` fails when a runtime JS module is removed from `sw.js`.
- **Task 2.4 (`TICK-P02-04` | `P2` | Stream D — Concurrent):** Fix WCAG AA dark-mode contrast for `--faint` and `.anomaly-rank`, deduplicate dark-mode CSS custom properties (`public/styles/app.css:137-277`), make Stations chart subtitle corridor-aware, populate all 3 anomalies tables on error, and add `Home`/`End` keyboard support to `initDraggableSegmented`.
  - **Done when:** `npm run check` exits `0`, `--faint` on `--raised` achieves >= 4.5:1 contrast, and dark-mode tokens are defined once.

### Phase 3 — Milestone M3: Accessibility, UX Polish & Verification Automation

- **Task 3.1 (`TICK-P03-01` | `P2` | Stream E — Concurrent):** Replace `<tr>`/card click-div expanders with native `<button>` disclosures, add labels/`aria-label` to `#fares-search`/`#zones-search`, wire `aria-live` announcements for `charts.js` keyboard scrubbing, mark `header.mobile-bar` `inert` when drawer is open, fix station search `<label>` association, and close drawer on sidebar disclaimer link click.
  - **Done when:** `npm test && npm run check` exits `0` with zero unlabelled inputs, zero `<tr>` `aria-expanded` anti-patterns, and live-region output verified during chart keyboard navigation.
- **Task 3.2 (`TICK-P03-02` | `P3` | Stream D — Concurrent):** Convert `.search-hero` to a `<form>` (Enter to submit), add quick-pick corridor chips on landing, push browser history on view switches, add "Open in calculator" to Route Gaps + corridor filter on Anomalies, and allow clicking strategy chart bars to highlight/expand the matching row.
  - **Done when:** `npm test && npm run check` exits `0` and all new UI controls preserve URL hash state and keyboard accessibility.
- **Task 3.3 (`TICK-P03-03` | `P3` | Stream C — Concurrent):** Add non-intrusive SW update-ready reload banner in the UI and add a post-build `dist/` integrity verification step in `scripts/check-site.mjs` (validating hashed HTML/JS/CSS refs, `dist/sw.js`, and `dist/_headers`) run in CI.
  - **Done when:** `npm run build && npm run check -- --dist` exits `0` verifying every fingerprinted reference in `dist/`.
- **Task 3.4 (`TICK-P03-04` | `P3` | Stream F — Critical Path):** Add headless browser smoke test suite (`tests/e2e.smoke.mjs`) testing calculator search flow, URL hash restoration, saved favourites persistence, offline SW caching, and keyboard accessibility across viewports, wired into `.github/workflows/ci.yml`.
  - **Done when:** `npm test && npm run test:e2e` exits `0` in CI against a local static server serving `./dist`.

### Phase 4 — Milestone M4: Fare Engine & Coverage Expansion

- **Task 4.1 (`TICK-P04-01` | `P3` | Stream A — Critical Path):** Expand verified Zones 1–2 Tube/DLR (`NLC 0790`) fares across `WCML`, `ECML`, `BML`, `SWML`, and `WRL` in `public/js/data.js`, regenerate `public/js/anomalies-data.js`, and extend unit test coverage.
  - **Done when:** `npm run build:anomalies && npm test && npm run check` exits `0` with verified U12 fares active on all 6 contactless-capable main corridors.
- **Task 4.2 (`TICK-P04-02` | `P3` | Stream A — Concurrent):** Model Monthly (`3.84x` 7-day standard National Rail factor) and Annual (`40x` 7-day) season ticket equivalents alongside 7-Day and Flexi 8-in-28 in `engine.js` and calculator UI, plus add Advance fare guidance deep links.
  - **Done when:** `npm test && npm run check` exits `0` with unit tests verifying 7-Day, Monthly, Annual, and Flexi 8-in-28 breakevens.
- **Task 4.3 (`TICK-P04-03` | `P3` | Stream B — Concurrent):** Create `scripts/verify-fares.mjs` (dataset schema, monotonic cap/price sanity, single-fare completeness, and `FARES_META` audit) plus `docs/tariff-refresh-runbook.md` for annual March/Dec fare rounds.
  - **Done when:** `node scripts/verify-fares.mjs && npm test && npm run check` exits `0`.

### Phase 5 — Milestone M5: Next-Generation Corridors

- **Task 5.1 (`TICK-P05-01` | `P4` | Stream A — Concurrent):** Add **GWML / Elizabeth line** corridor (`London Paddington` – Slough, Maidenhead, Twyford, Reading, Didcot Parkway, Oxford) to `STATIONS`, `ROUTE_META`, `FARES_DB`, `SEASON_FARES`, and `TERMINUS_ACCESSIBILITY`, regenerating `anomalies-data.js`.
  - **Done when:** `npm run build:anomalies && npm test && npm run check` exits `0` with automated GWML completeness and routing tests passing.
- **Task 5.2 (`TICK-P05-02` | `P4` | Stream A — Concurrent):** Add **GEML** corridor (`London Liverpool Street` – Romford, Shenfield, Chelmsford, Witham, Colchester) to `STATIONS`, `ROUTE_META`, `FARES_DB`, `SEASON_FARES`, and `TERMINUS_ACCESSIBILITY`, regenerating `anomalies-data.js`.
  - **Done when:** `npm run build:anomalies && npm test && npm run check` exits `0` with automated GEML completeness and routing tests passing.
- **Task 5.3 (`TICK-P05-03` | `P4` | Stream A — Concurrent):** Add **SEML / HS1** corridor (`London St Pancras` / `London Charing Cross` – Ebbsfleet International, Ashford International, Tonbridge, Sevenoaks, Tunbridge Wells) with HS1 vs Classic route-gap comparisons, regenerating `anomalies-data.js`.
  - **Done when:** `npm run build:anomalies && npm test && npm run check` exits `0` with automated SEML/HS1 completeness and route-gap tests passing.

### Phase 6 — Milestone M6: Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding (High Priority)

- **Task 6.1 (`TICK-P06-01` | `P1` | Stream B — Critical Path):** Enforce RDM Open Licence compliance (`ADR-0007`) in `public/index.html` (National Rail & Rail Delivery Group attribution, non-endorsement, `"as is"` disclaimer), `.gitignore`/`.dev.vars.example`, and automated checks in `scripts/check-site.mjs`.
  - **Done when:** `npm test && npm run check` exits `0` and `check-site.mjs` enforces attribution, disclaimer, and zero leaked API keys.
- **Task 6.2 (`TICK-P06-02` | `P2` | Stream B — Concurrent):** Build RDM Knowledgebase Stations & Fares/Restrictions build-time ETL (`scripts/sync-rdm-knowledgebase.mjs`, `scripts/sync-rdm-fares.mjs`) compiling `public/js/rdm-stations.js` and `public/js/rdm-restrictions.js` with offline deterministic fallback and `tests/rdm-etl.test.mjs`.
  - **Done when:** `npm run sync:rdm:stations && npm run sync:rdm:fares && node --test tests/rdm-etl.test.mjs && npm test && npm run check` exits `0`.
- **Task 6.3 (`TICK-P06-03` | `P1` | Stream C — Critical Path):** Add single cached Cloudflare Worker endpoint (`src/worker.js` + `wrangler.jsonc`) for Darwin LDBWS (`GET /api/departures`) with 30s edge caching, CRS validation, `RDM_LDBWS_API_KEY` secret binding, same-origin guard, licence metadata envelope, and `tests/worker.test.mjs`.
  - **Done when:** `node --test tests/worker.test.mjs && npm test && npm run check` exits `0`.
- **Task 6.4 (`TICK-P06-04` | `P1` | Stream A — Critical Path):** Build Multi-Terminus "Next Valid Train" & Quickest Journey Planner (`public/js/journey-planner.js` + `tests/journey-planner.test.mjs`) supporting multi-origin queries such as `(STP | KGX | MOG) -> WGC` right now or at a chosen time, combining live/scheduled arrival time, restriction-code validity, and fare comparison.
  - **Done when:** `node --test tests/journey-planner.test.mjs && npm test && npm run check` exits `0`.
- **Task 6.5 (`TICK-P06-05` | `P1` | Stream A — Concurrent):** Build London multi-modal transit graph (`public/js/london-graph.js`) and multi-objective **Dijkstra's algorithm** pathfinder (`public/js/pathfinder.js` + `tests/pathfinder.test.mjs`) comparing Shortest Time vs Cheapest Cost (Zone 1 avoidance via Overground/orbital lines & Pink Card Readers, e.g. `Putney -> Euston`).
  - **Done when:** `node --test tests/pathfinder.test.mjs && npm test && npm run check` exits `0`.
