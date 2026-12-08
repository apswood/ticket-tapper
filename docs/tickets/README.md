# Ticket Tapper — Master Backlog & Progress Ledger

This document is the authoritative backlog index, priority rubric, agent execution loop, and progress ledger for `ticket-tapper`. All 18 open engineering tickets are derived from the comprehensive codebase audit (`HEAD` `69f638c`) and map 1:1 to [docs/task-plan.md](../task-plan.md) and [docs/project-delegation-and-concurrency.md](../project-delegation-and-concurrency.md).

---

## 1. Milestone Status Table

| Milestone | Name | Phase | Ticket Count | Open | Done | Status |
|---|---|---|---|---|---|---|
| **M0** | Core Multi-Corridor Calculator, Anomalies & PWA Baseline | Phase 0 (Shipped Baseline) | 0 (Baseline) | 0 | 0 | **Done** |
| **M1** | Release Hardening & Critical Bug Fixes | Phase 1: Reliability, Engine Accuracy & Asset Delivery | 4 | 0 | 4 | **Done** |
| **M2** | Architecture Modularisation & Defect Cleanup | Phase 2: Engine Polish, App Modularisation & Data Hygiene | 4 | 0 | 4 | **Done** |
| **M3** | Accessibility, UX Polish & Verification Automation | Phase 3: Accessibility, Search UX & Automated UI Testing | 5 | 0 | 5 | **Done** |
| **M4** | Fare Engine & Coverage Expansion | Phase 4: Zonal Fares, Season Modelling & Tariff Refresh | 3 | 0 | 3 | **Done** |
| **M5** | Next-Generation Corridors | Phase 5: Strategic Corridor Expansions | 4 | 0 | 4 | **Done** |
| **M6** | Live Rail Data, Multi-Terminus Planner & Cross-London Pathfinding | Phase 6: RDM Licence, Build ETL, Darwin Worker, Journey Planner & Dijkstra | 5 | 0 | 5 | **Done** |
| **M7** | Automated Split-Ticket & Anomaly Mining | Phase 7: Fares + Timetable/CIF + Routeing Guide miner | 1 | 0 | 1 | **Done** |
| **M8** | Planner UX & Live Boards | Phase 8: Next fastest expanded view & full-screen live dashboard | 1 | 1 | 0 | **Open** |
| **Total** | | **Phases 1–8** | **27** | **1** | **26** | **26 / 27 Landed** |

---

## 2. Priority Rubric

| Priority | Classification | Criteria | Current Audit Count |
|---|---|---|---|
| **P0** | Security / Critical Vulnerability | Exploitable security vulnerabilities with **CVSS v4.0 >= 4.0** (e.g., XSS, CSP bypass, secret exposure, supply-chain RCE) or catastrophic data-loss / outage defects. Must be remediated immediately before any feature work. | **0** *(0 P0 vulnerabilities confirmed in the current audit; strict `script-src 'self'` CSP, consistent `escapeHtml()` sanitisation, allowlisted URL params, and zero runtime dependencies verified)* |
| **P1** | High-Impact Functional / Release Blocker | Incorrect fare/cap math affecting commuters, broken offline PWA caching, dead/unwired deployment pipeline, or severe responsive UI/routing regressions. | **4** (`TICK-P01-01` – `TICK-P01-04`) |
| **P2** | Defect Cleanup, Modularisation & WCAG AA | Secondary calculation edge cases, architectural size-budget pressure (`app.js` at 94.8 KB / 95.0 KB), WCAG 2.1 AA accessibility/contrast defects, and minor data/doc drift. | **5** (`TICK-P02-01` – `TICK-P02-04`, `TICK-P03-01`) |
| **P3** | Feature Polish, Automation & Coverage | UX enhancements, automated headless browser smoke tests, Service Worker update UX, cross-corridor Zones 1–2 (`NLC 0790`) fare parity, Monthly/Annual season modelling, and tariff-refresh tooling. | **6** (`TICK-P03-02` – `TICK-P03-04`, `TICK-P04-01` – `TICK-P04-03`) |
| **P4** | Strategic Expansion | Net-new UK rail corridors (GWML / Elizabeth line, GEML, SEML / HS1 Kent) built atop the hardened engine and tariff-verification pipeline. | **3** (`TICK-P05-01` – `TICK-P05-03`) |

---

## 3. Agent Execution Workflow (6-Step Loop)

Every agent or contributor picking up a ticket MUST follow this deterministic 6-step loop:

1. **Select**: Choose an `Open` ticket from the next unblocked wave in [docs/project-delegation-and-concurrency.md](../project-delegation-and-concurrency.md#5-execution-order--step-by-step-sequencing-queue) whose **Input Prerequisites** are all `Done`. Verify no other agent holds write ownership of the same files.
2. **Branch**: Create and check out the exact **Target Branch** listed in the Master Ticket Inventory below (e.g., `git checkout -b fix/m1-phase1-oyster-railcard-daily-cap`). Never commit directly to `main`.
3. **Implement**: Read the full ticket specification (`./TICK-P<NN>-<MM>-*.md`) and referenced ADRs in `docs/adr/`. Implement only the **In-Scope** deliverables while respecting the **Strict Write Ownership Boundaries** and **Out-of-Scope** exclusions.
4. **Capture Findings**: If implementation uncovers new defects, follow-up debt, or data anomalies outside the ticket's scope, record them as explicit follow-up notes or new tickets rather than silently expanding scope. Regenerate derived artifacts (`npm run build:anomalies`, `npm run build:tfl-zones`, `npm run build:dist`) whenever source data or assets change.
5. **Verify**: Run the full local verification suite and confirm exit code `0` on every gate before committing:
   - `npm test` (unit & freshness tests in `tests/engine.test.mjs`)
   - `npm run check` (CSP, privacy, asset budget, and site hygiene checks in `scripts/check-site.mjs`)
   - `python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional` (backlog DAG, schema, and sequencing integrity)
   - Plus any ticket-specific verification commands listed in Section 6 of the ticket spec.
6. **Close Out**: Commit only the files owned by the ticket (`git commit -- <explicit-paths>`), update the ticket's status in the **Master Ticket Inventory**, append an entry to the **Progress Ledger** below, and check off the corresponding checkbox in Section 5 of [docs/project-delegation-and-concurrency.md](../project-delegation-and-concurrency.md).

---

## 4. Master Ticket Inventory

| Ticket ID | Title | Priority | Status | Phase | Milestone | Stream | Target Branch | Input Prerequisites | Downstream Blocked | Specification Link |
|---|---|---|---|---|---|---|---|---|---|---|
| `TICK-P01-01` | Fix Senior and Disabled Persons Railcard Oyster off-peak daily cap in Option 4 | `P1` | Done | Phase 1 | M1 | Stream A (Core/Engine) | `fix/m1-phase1-oyster-railcard-daily-cap` | None | `TICK-P02-02` | [TICK-P01-01-oyster-railcard-daily-cap.md](./TICK-P01-01-oyster-railcard-daily-cap.md) |
| `TICK-P01-02` | Wire dist asset pipeline to Wrangler deploy and pin CI tooling | `P1` | Done | Phase 1 | M1 | Stream B (Build/CI) | `ci/m1-phase1-dist-deploy-ci-hardening` | None | `TICK-P02-03`, `TICK-P03-03` | [TICK-P01-02-dist-deploy-ci-hardening.md](./TICK-P01-02-dist-deploy-ci-hardening.md) |
| `TICK-P01-03` | Fix Service Worker precache gap, stale cache fallback, and PWA manifest branding | `P1` | Done | Phase 1 | M1 | Stream C (PWA/Assets) | `fix/m1-phase1-sw-precache-pwa-manifest` | None | `TICK-P02-03`, `TICK-P03-03` | [TICK-P01-03-sw-precache-and-pwa-manifest.md](./TICK-P01-03-sw-precache-and-pwa-manifest.md) |
| `TICK-P01-04` | Fix responsive Journey options disclosure, URL hash sync, double renders, and mobile sticky columns | `P1` | Done | Phase 1 | M1 | Stream D (UI/Routing) | `fix/m1-phase1-responsive-options-routing-sticky` | None | `TICK-P02-01`, `TICK-P02-04` | [TICK-P01-04-responsive-options-routing-sticky-cols.md](./TICK-P01-04-responsive-options-routing-sticky-cols.md) |
| `TICK-P02-01` | Modularise `public/js/app.js` into focused view modules to restore size-budget headroom | `P2` | Done | Phase 2 | M2 | Stream D (UI/Routing) | `refactor/m2-phase2-modularise-app-js-views` | `TICK-P01-04` | `TICK-P03-01`, `TICK-P03-02`, `TICK-P03-04`, `TICK-P03-05`, `TICK-P04-02` | [TICK-P02-01-modularise-app-js-views.md](./TICK-P02-01-modularise-app-js-views.md) |
| `TICK-P02-02` | Fix `calcWeeklyCurve()` Thameslink season override, non-WCML short-start copy, and Zone 1-2 add-on clarity | `P2` | Done | Phase 2 | M2 | Stream A (Core/Engine) | `fix/m2-phase2-weekly-curve-short-start-copy` | `TICK-P01-01` | `TICK-P04-01`, `TICK-P04-02` | [TICK-P02-02-engine-weekly-curve-short-start-copy.md](./TICK-P02-02-engine-weekly-curve-short-start-copy.md) |
| `TICK-P02-03` | Add LTN Off-Peak U12 single fare, update README stats, and automate SW precache hygiene check | `P2` | Done | Phase 2 | M2 | Stream B (Build/CI) | `chore/m2-phase2-ltn-fare-docs-sw-check` | `TICK-P01-02`, `TICK-P01-03` | `TICK-P04-01`, `TICK-P04-03` | [TICK-P02-03-ltn-single-fare-docs-sw-check.md](./TICK-P02-03-ltn-single-fare-docs-sw-check.md) |
| `TICK-P02-04` | Fix dark-mode WCAG AA contrast, deduplicate CSS tokens, and resolve minor UI state edge cases | `P2` | Done | Phase 2 | M2 | Stream D (UI/Routing) | `fix/m2-phase2-dark-contrast-css-tokens` | `TICK-P01-04` | `TICK-P03-02` | [TICK-P02-04-dark-contrast-css-tokens-minor-ui.md](./TICK-P02-04-dark-contrast-css-tokens-minor-ui.md) |
| `TICK-P03-01` | Remediate ARIA roles, search labels, chart `aria-live` scrubbing, drawer focus trap, and segmented keys | `P2` | Done | Phase 3 | M3 | Stream E (Accessibility) | `fix/m3-phase3-accessibility-keyboard-aria` | `TICK-P02-01` | `TICK-P03-04` | [TICK-P03-01-accessibility-keyboard-aria-live.md](./TICK-P03-01-accessibility-keyboard-aria-live.md) |
| `TICK-P03-02` | Add search-hero form submit, quick-pick corridor chips, interactive chart bars, and anomalies route links | `P3` | Done | Phase 3 | M3 | Stream D (UI/Routing) | `feat/m3-phase3-search-ux-anomalies-polish` | `TICK-P02-01`, `TICK-P02-04` | None | [TICK-P03-02-search-ux-anomalies-chart-polish.md](./TICK-P03-02-search-ux-anomalies-chart-polish.md) |
| `TICK-P03-03` | Add Service Worker update-ready reload banner and CI `build:dist` verification gate | `P3` | Done | Phase 3 | M3 | Stream C (PWA/Assets) | `feat/m3-phase3-sw-update-banner-dist-check` | `TICK-P01-02`, `TICK-P01-03` | None | [TICK-P03-03-sw-update-banner-dist-check.md](./TICK-P03-03-sw-update-banner-dist-check.md) |
| `TICK-P03-04` | Add headless browser smoke test suite for routing, saved routes, accessibility, and offline PWA | `P3` | Done | Phase 3 | M3 | Stream F (QA/Testing) | `test/m3-phase3-headless-browser-smoke-tests` | `TICK-P02-01`, `TICK-P03-01` | None | [TICK-P03-04-headless-browser-smoke-tests.md](./TICK-P03-04-headless-browser-smoke-tests.md) |
| `TICK-P03-05` | Fix calculator contextual links fallback (`Putney to Euston`) and allow any NR CRS station for `Next trains to...` | `P2` | Done | Phase 3 | M3 | Stream D (UI/Routing) | `fix/m3-phase3-calc-contextual-links` | `TICK-P02-01` | None | [TICK-P03-05-fix-calc-contextual-links-planner-cross-london.md](./TICK-P03-05-fix-calc-contextual-links-planner-cross-london.md) |
| `TICK-P04-01` | Expand Zones 1-2 Tube/DLR (`NLC 0790`) fares across WCML, ECML, BML, SWML, and WRL corridors | `P3` | Done | Phase 4 | M4 | Stream A (Core/Engine) | `feat/m4-phase4-expand-z12-nlc0790-fares` | `TICK-P02-02`, `TICK-P02-03` | `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03` | [TICK-P04-01-expand-z12-nlc0790-fares-all-corridors.md](./TICK-P04-01-expand-z12-nlc0790-fares-all-corridors.md) |
| `TICK-P04-02` | Model Monthly and Annual season equivalents alongside 7-Day/Flexi and add Advance fare guidance | `P3` | Done | Phase 4 | M4 | Stream A (Core/Engine) | `feat/m4-phase4-monthly-annual-seasons` | `TICK-P02-02`, `TICK-P02-01` | None | [TICK-P04-02-monthly-annual-seasons-advance-links.md](./TICK-P04-02-monthly-annual-seasons-advance-links.md) |
| `TICK-P04-03` | Build repeatable BR Fares/TfL tariff verification script and annual fare-round refresh runbook | `P3` | Done | Phase 4 | M4 | Stream B (Build/CI) | `feat/m4-phase4-fare-verification-runbook` | `TICK-P02-03` | `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03` | [TICK-P04-03-fare-verification-script-tariff-runbook.md](./TICK-P04-03-fare-verification-script-tariff-runbook.md) |
| `TICK-P05-01` | Add GWML & Elizabeth line corridor (Paddington–Reading/Oxford) fares and routing | `P4` | Done | Phase 5 | M5 | Stream A (Core/Engine) | `feat/m5-phase5-corridor-gwml` | `TICK-P04-01`, `TICK-P04-03` | None | [TICK-P05-01-corridor-gwml-elizabeth-line.md](./TICK-P05-01-corridor-gwml-elizabeth-line.md) |
| `TICK-P05-02` | Add GEML corridor (Liverpool Street–Shenfield/Chelmsford/Colchester) fares and routing | `P4` | Done | Phase 5 | M5 | Stream A (Core/Engine) | `feat/m5-phase5-corridor-geml` | `TICK-P04-01`, `TICK-P04-03` | None | [TICK-P05-02-corridor-geml-liverpool-st.md](./TICK-P05-02-corridor-geml-liverpool-st.md) |
| `TICK-P05-03` | Add SEML & HS1 Kent corridor (St Pancras/Charing Cross–Ashford/Kent) fares and routing | `P4` | Done | Phase 5 | M5 | Stream A (Core/Engine) | `feat/m5-phase5-corridor-seml-hs1` | `TICK-P04-01`, `TICK-P04-03` | None | [TICK-P05-03-corridor-seml-hs1-kent.md](./TICK-P05-03-corridor-seml-hs1-kent.md) |
| `TICK-P05-04` | Add station-to-station and Thameslink / Elizabeth line through fares from the RDM feed | `P3` | Done | Phase 5 | M5 | Stream A (Core/Engine) | `feat/m5-phase5-station-to-station-fares` | None | None | [TICK-P05-04-station-to-station-and-through-fares.md](./TICK-P05-04-station-to-station-and-through-fares.md) |
| `TICK-P06-01` | Enforce RDM Open Licence compliance gate, attribution, and secret hygiene | `P1` | Done | Phase 6 | M6 | Stream B (Build/CI) | `chore/m6-phase6-rdm-licence-compliance` | None | `TICK-P06-02`, `TICK-P06-03` | [TICK-P06-01-rdm-licence-compliance-gate.md](./TICK-P06-01-rdm-licence-compliance-gate.md) |
| `TICK-P06-02` | Build-time RDM Knowledgebase Stations & Fares/Restrictions ETL pipeline | `P2` | Done | Phase 6 | M6 | Stream B (Build/CI) | `feat/m6-phase6-rdm-build-etl` | `TICK-P06-01` | `TICK-P06-04` | [TICK-P06-02-rdm-build-time-stations-fares-etl.md](./TICK-P06-02-rdm-build-time-stations-fares-etl.md) |
| `TICK-P06-03` | Add cached Cloudflare Worker endpoint (`/api/departures`) for Darwin LDBWS | `P1` | Done | Phase 6 | M6 | Stream C (PWA/Assets) | `feat/m6-phase6-darwin-ldbws-worker` | `TICK-P06-01` | `TICK-P06-04` | [TICK-P06-03-cached-darwin-ldbws-worker-endpoint.md](./TICK-P06-03-cached-darwin-ldbws-worker-endpoint.md) |
| `TICK-P06-04` | Build Multi-Terminus "Next Valid Train" & Quickest Journey Planner (e.g. `(STP\|KGX\|MOG) -> WGC`) | `P1` | Done | Phase 6 | M6 | Stream A (Core/Engine) | `feat/m6-phase6-multi-terminus-journey-planner` | `TICK-P06-02`, `TICK-P06-03` | `TICK-P08-01` | [TICK-P06-04-multi-terminus-journey-planner.md](./TICK-P06-04-multi-terminus-journey-planner.md) |
| `TICK-P06-05` | Build Cross-London multi-objective Dijkstra pathfinder (Shortest Time vs Cheapest Zone 1 avoidance) | `P1` | Done | Phase 6 | M6 | Stream A (Core/Engine) | `feat/m6-phase6-cross-london-dijkstra-pathfinder` | None | None | [TICK-P06-05-cross-london-dijkstra-pathfinder.md](./TICK-P06-05-cross-london-dijkstra-pathfinder.md) |
| `TICK-P07-01` | Automated National Split-Ticket & Short-Start Anomaly Miner (Fares + Timetable/CIF + Routeing Guide) | `P3` | Done | Phase 7 | M7 | Stream B (Build/Data) | `feat/m7-phase7-split-ticket-anomaly-miner` | None | None | [TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md) |
| `TICK-P08-01` | "Next fastest" expanded view & full-screen live departures dashboard with live clock | `P3` | Open | Phase 8 | M8 | Stream D (UI/Routing) | `feat/m8-phase8-next-fastest-dashboard` | `TICK-P06-04` | None | [TICK-P08-01-next-fastest-live-dashboard-mode.md](./TICK-P08-01-next-fastest-live-dashboard-mode.md) |

---

## 5. Progress Ledger

| Ticket | Status | Commit or Note |
|---|---|---|
| `M0-BASE-01` | **Done** | `3c97588` — Initial commit: Ticket Fares Tapper core calculator, WCML/ECML corridors, exact `floorTo5p` math, Cloudflare Workers Static Assets setup, strict CSP headers, and CI/Deploy workflows. |
| `M0-BASE-02` | **Done** | `a0fd2de` — UI polish and extended fare database adding Midland Mainline (MML), Brighton Mainline (BML), Thameslink core cross-London routing, and 659-station lazy-loaded TfL Zone Lookup. |
| `M0-BASE-03` | **Done** | `38dc8ea` — Added South Western lines from Waterloo (`SWML`, `PDL`, `WRL`), precomputed Fare Anomalies view (`#anomalies`), and `anomalies-data.js` freshness test gate (383 fares across 73 stations). |
| `M0-BASE-04` | **Done** | `69f638c` (audited working-tree workstream landed on `main`) — Expanded database to **393 fares** (+10 MML Zones 1–2 `NLC 0790` fares), added MML U12 zonal anomalies table (`computeZonalBeatsPayg`), LU paper-ticket rules (`requiresPaper`, `luOriginBlocked`, `digitalAlternative`), Advanced options (`ticketFormat`, `avoidShortStart`, `stepFree`), search-first landing UI with `<details>` progressive disclosure, Cool Slate / Rail Blue / Emerald theme refresh, and 54/54 passing unit tests. |
| `M0-GOV-01` | **Done** | `9dbe8d9`, `65c6a3a` — Planning governance bootstrap (`2026-12-07`): authored `docs/task-plan.md`, `docs/adr/0001`–`0007`, `docs/tickets/README.md`, `docs/project-delegation-and-concurrency.md`, 23 atomic ticket specs (`TICK-P01-01` – `TICK-P06-05`), and `scripts/verify-ticket-queue.py`. |
| `TICK-P06-01` | **Done** | `0600b68` — Enforced RDM Open Licence compliance (`ADR-0007`): National Rail & Rail Delivery Group attribution, non-endorsement, `"as is"` notice in `public/index.html`, `.gitignore`/`.dev.vars.example`, and automated `scripts/check-site.mjs` compliance & secret-hygiene gate. |
| `TICK-P06-02` | **Done** | `b352408` — Added build-time `scripts/sync-rdm-knowledgebase.mjs` & `scripts/sync-rdm-fares.mjs` generating `public/js/rdm-stations.js` (42 CRS hubs) and `public/js/rdm-restrictions.js` (9 restriction codes with `isRestrictionValidAt()`), verified by `tests/rdm-etl.test.mjs`. |
| `TICK-P06-03` | **Done** | `eb3f2ed` — Added `src/worker.js` & updated `wrangler.jsonc` for 30s edge-cached `GET /api/departures` (single + multi-origin Darwin LDBWS), strict CRS validation, same-origin anti-resale guard, RDM licence envelope, and `tests/worker.test.mjs`. |
| `TICK-P06-04` | **Done** | `164c8ea` — Built `public/js/journey-planner.js` Multi-Terminus "Next Valid Train" & Quickest Journey Planner (`(STP|KGX|MOG) -> WGC` live & scheduled modes, restriction-code crossover, NRCoT 14.2 split-stop verification), verified by `tests/journey-planner.test.mjs`. |
| `TICK-P06-05` | **Done** | `f4785c8` — Built `public/js/london-graph.js` & `public/js/pathfinder.js` multi-objective Dijkstra pathfinder comparing Fastest vs Cheapest Zone 1 avoidance via Overground orbital links & Pink Card Readers (`Putney -> Euston`, `Richmond -> Stratford`, `Wimbledon -> Highbury & Islington`), verified by `tests/pathfinder.test.mjs` (72/72 total tests pass). |
| `TICK-P01-01` | **Done** | `3e496fa` — Applied Senior and Disabled Persons Railcard Oyster off-peak daily cap in Option 4 (`public/js/engine.js`) with regression coverage in `tests/engine.test.mjs`. |
| `TICK-P01-02` | **Done** | `99694a1` — Wired fingerprinted `dist/` build output to Wrangler deployment (`wrangler.jsonc`, `scripts/build-dist.mjs`, `package.json`) and pinned CI/deploy tooling versions (`.github/workflows/ci.yml`, `.github/workflows/deploy.yml`). |
| `TICK-P01-04` | **Done** | `aaf3992` — Resolved M1 responsive Journey options disclosure, URL hash sync, double renders, and mobile sticky columns (`public/js/app.js`, `public/styles/app.css`, `public/styles/br.css`). |
| `TICK-P02-01` | **Done** | `aaf3992` — Modularised `public/js/app.js` into focused ES modules (`public/js/ui-utils.js`, `public/js/view-calculator.js`, `public/js/view-secondary.js`), restoring size-budget headroom. |
| `M6-UI-01` | **Done** | `cedf386` — Wired Multi-Terminus Next Valid Train and Cross-London Dijkstra UI panels into `public/index.html`, `public/js/view-planner.js`, and `public/styles/planner.css`. |
| `TICK-P01-03` | **Done** | `1bc34bb` — Completed Service Worker precache coverage, gated bare-path fallback (`public/sw.js`, `public/404.html`), and updated PWA manifest branding and icons (`public/manifest.webmanifest`, `public/icon-192.png`, `public/icon-512.png`). |
| `TICK-P07-01` | **Done** | `c343d9e` — Added the build-time fare anomaly miner (`scripts/mine-fare-anomalies.mjs`, `scripts/miner/`) over the official fares, timetable and routeing files, four new `#anomalies` sections, and tests. Weekday direct trains, adult fares, no Railcard. |
| `TICK-P02-02` | **Done** | `ecaffe1` — Fixed BML `thameslinkOnly` weekly curve season override, generalized non-WCML short-start copy, and clarified Zone 1–2 add-on in `public/js/engine.js` with tests in `tests/engine.test.mjs`. |
| `TICK-P02-03` | **Done** | `31fcf72` — Added LTN Off-Peak U12 single fare (`21.7`) to `public/js/data.js`, regenerated `public/js/anomalies-data.js`, synced `README.md` stats (393 fares), and enforced SW precache coverage in `scripts/check-site.mjs`. |
| `TICK-P02-04` | **Done** | `7aa2868` — Improved dark-mode WCAG AA contrast (`--faint`, `.anomaly-rank`), deduplicated CSS custom properties in `public/styles/app.css`, and fixed corridor-aware Stations chart subtitle (`public/index.html`) and Anomalies error states (`public/js/view-secondary.js`). |
| `M2-REL-2.0` | **Done** | `v2.0.0` (`f332a0b` + M2 close-out) — Bumped `package.json` to `2.0.0`, closed out Milestone M2 (`14 / 24` tickets landed; Milestones M0, M1, M2, M6, and M7 complete), and prepared release PR to `main`. |
| `TICK-P04-01` | **Done** | `0535cae` — Appended 31 verified `TfL Zone 2` (`NLC 0790`) fares across WCML, ECML, BML, SWML, and WRL corridors in `public/js/data.js` (`424` total fares), regenerated `public/js/anomalies-data.js`, and synced `README.md`. |
| `TICK-P04-02` | **Done** | `f5317d8` — Added Monthly (`3.84x`) and Annual (`40x`, Gold Card eligible) season equivalents and Advance fare guidance links in `public/js/engine.js`, extracted `public/js/season-callout.js`, updated `public/sw.js` (`v19`), and added tests in `tests/engine.test.mjs`. |
| `TICK-P04-03` | **Done** | `e9c42d1` — Added `scripts/verify-fares.mjs`, wired `npm run verify:fares` into `package.json` and `.github/workflows/ci.yml`, and authored `docs/tariff-refresh-runbook.md`. |
| `TICK-P03-05` | **Done** | `f1aa597` — Extracted `public/js/calc-context-links.js` to fix calculator contextual links fallback (`Putney to Euston`), allowed any NR CRS station for `Next trains to...` in `public/js/journey-planner.js` & `public/js/view-planner.js`, and added unit tests in `tests/journey-planner.test.mjs`. |
| `TICK-P03-01` / `TICK-P03-02` | **Done** | `278b54d` — Remediated WCAG ARIA roles, search labels, chart `aria-live` scrubbing, mobile drawer focus trap, and segmented Home/End keys (`TICK-P03-01`), plus search-hero form submit, quick-pick corridor chips, interactive chart drill-down, and anomalies route links (`TICK-P03-02`) across `public/index.html`, `public/js/app.js`, `public/js/charts.js`, `public/js/ui-utils.js`, `public/js/view-calculator.js`, `public/js/view-secondary.js`, and `public/js/anomalies.js`. |
| `TICK-P03-03` | **Done** | `e4a2c42` — Added Service Worker update-ready reload banner (`public/js/sw-register.js`, `public/styles/app.css`), updated `public/sw.js`, and added `check:dist` bundle integrity verification in `scripts/check-site.mjs`. |
| `TICK-P03-04` | **Done** | `78578b5` — Added zero-dependency Node 22 + CDP headless browser smoke and accessibility test suite in `tests/ui.smoke.mjs`, wired `test:ui` in `package.json`, and enabled it in `.github/workflows/ci.yml`. |
