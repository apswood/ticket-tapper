# Ticket Tapper — Project Delegation & Concurrency Plan

This document defines specialist stream ownership, milestone dependency topology, file-level write boundaries, shared-resource lock protocols, integration checkpoints, and the verified step-by-step execution queue for `ticket-tapper`.

---

## 1. Executive Summary

`ticket-tapper` has completed its **M0 Baseline** (`3c97588` -> `a0fd2de` -> `38dc8ea` -> `69f638c`): a zero-dependency vanilla ESM web application deployed on Cloudflare Workers Static Assets covering 73 core stations across 7 rail corridors, 659 lazily loaded TfL stations, 393 fares, 4-strategy journey comparisons, precomputed fare anomalies, and 54 passing unit tests (`npm test` and `npm run check` green).

The remaining 18 tickets across **Milestones M1–M5** separate cleanly into a **Critical Path** and **6 Decoupled Concurrent Streams (A–F)**:

- **Critical Path**:
  - `TICK-P01-04` (UI responsive/routing fixes) -> `TICK-P02-01` (`app.js` modularisation, unblocking size-budget headroom) -> `TICK-P03-01` (WCAG AA accessibility & keyboard ARIA) -> `TICK-P03-04` (headless browser smoke test suite).
  - Parallel core/data critical branch: `TICK-P01-01` (Oyster railcard cap fix) -> `TICK-P02-02` (weekly curve & short-start copy) -> `TICK-P04-01` (cross-corridor Z1–2 `NLC 0790` fares) -> `TICK-P05-01`/`02`/`03` (new corridors).
  - Parallel build/CI critical branch: `TICK-P01-02` (`dist/` deploy & pinned CI) -> `TICK-P02-03` (LTN single fare, README & SW precache hygiene check) -> `TICK-P04-03` (tariff verification script & runbook) -> `TICK-P05-01`/`02`/`03`.
- **Decoupled Concurrent Streams**:
  - **Stream A (Core/Engine)**: `public/js/engine.js`, `public/js/data.js`, `public/js/anomalies.js`, `public/js/anomalies-data.js`, `tests/engine.test.mjs`.
  - **Stream B (Build/CI)**: `scripts/`, `.github/workflows/`, `wrangler.jsonc`, `package.json`, `README.md`.
  - **Stream C (PWA/Assets)**: `public/sw.js`, `public/manifest.webmanifest`, `public/icons/`, `public/404.html`.
  - **Stream D (UI/Routing)**: `public/js/app.js` (and post-M2 modular view files under `public/js/views/`), `public/styles/app.css`, `public/styles/br.css`, `public/index.html`.
  - **Stream E (Accessibility)**: Semantic HTML/ARIA remediation in `public/index.html`, `public/js/charts.js`, and modularised view components.
  - **Stream F (QA/Testing)**: Headless browser smoke test harness under `tests/smoke/` and CI smoke-test integration.

---

## 2. Operational Delegation Matrix

| Stream | Specialist Role | Primary Codebase Modules | Assigned Tickets |
|---|---|---|---|
| **Stream A** | Core & Fare Engine Engineer | `public/js/engine.js`, `public/js/data.js`, `public/js/anomalies.js`, `public/js/anomalies-data.js`, `tests/engine.test.mjs` | `TICK-P01-01`, `TICK-P02-02`, `TICK-P04-01`, `TICK-P04-02`, `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03` |
| **Stream B** | Build, CI & Tooling Engineer | `scripts/build-dist.mjs`, `scripts/check-site.mjs`, `scripts/verify-fares.mjs`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `wrangler.jsonc`, `package.json`, `README.md`, `docs/runbooks/` | `TICK-P01-02`, `TICK-P02-03`, `TICK-P04-03` |
| **Stream C** | PWA & Static Asset Engineer | `public/sw.js`, `public/manifest.webmanifest`, `public/icons/*`, `public/404.html`, SW update-banner module | `TICK-P01-03`, `TICK-P03-03` |
| **Stream D** | Frontend UI & Routing Engineer | `public/js/app.js`, `public/js/views/*`, `public/index.html`, `public/styles/app.css`, `public/styles/br.css` | `TICK-P01-04`, `TICK-P02-01`, `TICK-P02-04`, `TICK-P03-02` |
| **Stream E** | Accessibility & Keyboard UX Engineer | `public/js/charts.js`, `public/index.html` (ARIA/labels), `public/js/views/*` (disclosure buttons, drawer focus trap, segmented keys) | `TICK-P03-01` |
| **Stream F** | QA & Browser Automation Engineer | `tests/smoke/*`, `package.json` (`test:smoke` script), `.github/workflows/ci.yml` (smoke job) | `TICK-P03-04` |

---

## 3. Milestone & Stream Dependency Diagram

```text
                       [ M0 Baseline: 3c97588 -> 69f638c (Done) ]
                                           |
     +-------------------+-----------------+-----------------+-------------------+
     |                   |                                   |                   |
     v                   v                                   v                   v
[Stream A]          [Stream B]                          [Stream C]          [Stream D]
TICK-P01-01         TICK-P01-02                         TICK-P01-03         TICK-P01-04
(Oyster cap)        (dist/ + CI pin)                    (SW + manifest)     (UI/hash/sticky)
     |                   |                                   |                   |
     +===================+======== Checkpoint M1 ============+===================+
     |                   |                 |                 |                   |
     v                   |                 v                 |          +--------+--------+
TICK-P02-02              +---------> TICK-P02-03 <-----------+          v                 v
(Weekly curve &          |           (LTN + SW check)       |      TICK-P02-01       TICK-P02-04
 short-start copy)       |                 |                |      (Modularise       (Dark WCAG
     |                   |                 |                |       app.js)           & tokens)
     +===================+======== Checkpoint M2 ===========+==========+=================+
     |                   |                 |                |          |                 |
     |                   |                 |                v          |                 |
     |                   |                 |           TICK-P03-03     +--------+--------+
     |                   |                 |           (SW banner &    |        |        |
     |                   |                 |            dist check)    v        |        v
     |                   |                 |                      TICK-P03-01   |   TICK-P03-02
     |                   |                 |                      (ARIA/a11y)   |   (Search UX &
     |                   |                 |                           |        |    chart polish)
     |                   |                 |                           v        |
     |                   |                 |                      TICK-P03-04 <-+
     |                   |                 |                      (Smoke tests)
     |                   |                 |                           |
     |                   |                 |               === Checkpoint M3 ===
     |                   |                 |
     +---------+---------+                 +-------------------+
     |         |                                               |
     v         +------------------------+                      v
TICK-P04-01 <-- (from P02-03)           v                 TICK-P04-03
(All-corridor                      TICK-P04-02            (Fare verify script
 Z1-2 NLC 0790)                    (Monthly/Annual         & tariff runbook)
     |                              seasons + Advance)         |
     +=================== Checkpoint M4 =======================+
     |                                                         |
     +-----------------------+---------------------------------+
     |                       |                                 |
     v                       v                                 v
TICK-P05-01             TICK-P05-02                       TICK-P05-03
(GWML / Elizabeth)      (GEML Liverpool St)               (SEML / HS1 Kent)
     |                       |                                 |
     +=================== Checkpoint M5 =======================+
```

---

## 4. Concurrency Map & File Write Boundaries

> **Progress Summary (`2026-12-07`):** `M0` baseline is **Done** (`69f638c`, 54/54 unit tests passing, `npm run check` passing). **0 / 18** Open backlog tickets have landed yet. All 4 Wave 1.1 tickets are immediately unblocked at `T = 0`.

### 4.1 Immediately Unblocked Tickets at `T = 0`

Four tickets across four disjoint streams can execute in parallel immediately with zero blocking prerequisites:

1. **`TICK-P01-01`** — Stream A (`public/js/engine.js`, `tests/engine.test.mjs`)
2. **`TICK-P01-02`** — Stream B (`wrangler.jsonc`, `scripts/build-dist.mjs`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `package.json`)
3. **`TICK-P01-03`** — Stream C (`public/sw.js`, `public/manifest.webmanifest`, `public/icons/*`, `public/404.html`, and `<meta name="theme-color">` / `twitter:title` head lines in `public/index.html`)
4. **`TICK-P01-04`** — Stream D (`public/js/app.js`, `public/styles/br.css`, `public/styles/app.css`)

### 4.2 File Ownership & Write Boundaries Matrix

| Work Stream | Assigned Tickets | Strict Write Ownership Boundaries | Read-Only Inbound Seams |
|---|---|---|---|
| **Stream A (Core/Engine)** | `TICK-P01-01`, `TICK-P02-02`, `TICK-P04-01`, `TICK-P04-02`, `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03` | `public/js/engine.js`, `public/js/data.js`, `public/js/anomalies.js`, `public/js/anomalies-data.js`, `tests/engine.test.mjs` *(plus season-card view fragment in `TICK-P04-02` after `TICK-P02-01` splits `app.js`)* | `public/js/tfl-zones.js`, `scripts/build-anomalies.mjs`, `scripts/verify-fares.mjs` |
| **Stream B (Build/CI)** | `TICK-P01-02`, `TICK-P02-03`, `TICK-P04-03` | `scripts/build-dist.mjs`, `scripts/check-site.mjs`, `scripts/verify-fares.mjs`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `wrangler.jsonc`, `package.json`, `README.md`, `docs/runbooks/*` *(and the single LTN U12 row in `public/js/data.js` during `TICK-P02-03`)* | `public/sw.js`, `public/index.html`, `public/js/data.js`, `public/js/anomalies-data.js` |
| **Stream C (PWA/Assets)** | `TICK-P01-03`, `TICK-P03-03` | `public/sw.js`, `public/manifest.webmanifest`, `public/icons/*`, `public/404.html`, `public/js/sw-update.js` (new in `TICK-P03-03`), head meta tags (`theme-color`, `twitter:title`, icon `<link>`s) in `public/index.html` | `scripts/build-dist.mjs`, `scripts/check-site.mjs`, `public/js/app.js` |
| **Stream D (UI/Routing)** | `TICK-P01-04`, `TICK-P02-01`, `TICK-P02-04`, `TICK-P03-02` | `public/js/app.js`, `public/js/views/*` (created in `TICK-P02-01`), `public/styles/app.css`, `public/styles/br.css`, body markup of `public/index.html` | `public/js/engine.js`, `public/js/data.js`, `public/js/charts.js`, `public/js/anomalies.js`, `public/js/tfl-lookup.js` |
| **Stream E (Accessibility)** | `TICK-P03-01` | `public/js/charts.js`, ARIA/label attributes in `public/index.html`, disclosure/focus-trap/keyboard handlers in `public/js/views/*` | `public/js/app.js`, `public/styles/app.css` |
| **Stream F (QA/Testing)** | `TICK-P03-04` | `tests/smoke/*`, `test:smoke` script in `package.json`, smoke-test job in `.github/workflows/ci.yml` | `public/**`, `dist/**`, `scripts/check-site.mjs` |

### 4.3 Shared-File Collision Protocols

Six hot files are touched by more than one stream across the roadmap. Agents MUST follow these collision protocols:

1. **`public/index.html`**:
   - **Wave 1.1**: Stream C (`TICK-P01-03`) owns `<head>` metadata lines (`theme-color`, `twitter:title`, manifest/icon `<link>` tags) only. Stream D (`TICK-P01-04`) does not modify `<head>` tags.
   - **Wave 3.1**: Stream E (`TICK-P03-01`) owns ARIA attributes, `<label>` associations, and `aria-live` containers; Stream D (`TICK-P03-02`) owns search-hero `<form>` wrapper and quick-pick chip containers. Coordinate via rebase if both PRs are open simultaneously; merge `TICK-P03-01` first or isolate to disjoint HTML sections.
2. **`public/js/app.js`**:
   - Exclusive to Stream D through `TICK-P02-01`. No other stream may edit `public/js/app.js` before `TICK-P02-01` lands and splits view logic into `public/js/views/*` (which also resolves the 94.8 KB / 95.0 KB budget ceiling).
3. **`public/styles/app.css` and `public/styles/br.css`**:
   - Exclusive to Stream D (`TICK-P01-04` -> `TICK-P02-04` -> `TICK-P03-02`). Stream C (`TICK-P03-03`) and Stream E (`TICK-P03-01`) append isolated utility rules (e.g., `.sw-update-banner`, `.sr-only` / focus rings) at the bottom of `public/styles/app.css` only after `TICK-P02-04` has deduplicated the CSS custom properties.
4. **`public/js/data.js`**:
   - Primary owner is Stream A. The sole cross-stream edit is `TICK-P02-03` (Stream B) adding the missing 15th-column LTN Off-Peak U12 single fare; this runs in Wave 2.1 while Stream A (`TICK-P02-02`) edits `public/js/engine.js` and `tests/engine.test.mjs` only (zero overlap).
   - In Wave 5.1 (`TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03`), all three corridor tickets append to `public/js/data.js` and regenerate `public/js/anomalies-data.js`. Each corridor MUST be developed on its own branch and merged sequentially to `main`, regenerating `anomalies-data.js` on each merge.
5. **`docs/tickets/README.md` & `docs/project-delegation-and-concurrency.md`**:
   - Updated strictly during Step 6 (Close Out) of a ticket's merge to `main`. Never bundle speculative edits to unrelated tickets' rows or checkboxes.

### 4.4 Shared-Resource Lock Rules

- **Explicit-path commits only**: Always stage and commit only your ticket's owned paths (`git add -- <paths>` and `git commit -- <paths>`). Never run `git add -A` or `git commit -a` in a shared working tree.
- **`dist/` build lock**: `npm run build:dist` wipes and recreates `./dist`. Do not run `npm run build:dist` concurrently across two agents in the same working copy; use isolated git worktrees or serialize builds.
- **`npm run build:anomalies` lock**: Overwrites `public/js/anomalies-data.js`. Only the ticket currently modifying `public/js/data.js` or `public/js/anomalies.js` may invoke it, and it MUST re-run `npm test` immediately afterward to pass the freshness assertion.
- **`wrangler dev` / local preview server port lock**: Bind explicit non-conflicting ports (`--port 8787`, `--port 8788`, etc.) when running local preview servers or headless browser smoke tests (`TICK-P03-04`), and always tear down the server before exiting.

### 4.5 Handoff Points & Integration Checkpoints

| Checkpoint | Gate After | Required Completed Tickets | Quantitative Exit-0 Verification Gates |
|---|---|---|---|
| **Checkpoint M1** | Wave 1.1 | `TICK-P01-01`, `TICK-P01-02`, `TICK-P01-03`, `TICK-P01-04` | `npm test` (0 failures, including Senior/Disabled Oyster cap tests); `npm run check` (exit 0); `npm run build:dist` (exit 0); `npx wrangler deploy --dry-run` targeting `./dist` (exit 0); `python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional` (exit 0). |
| **Checkpoint M2** | Wave 2.1 | `TICK-P02-01`, `TICK-P02-02`, `TICK-P02-03`, `TICK-P02-04` | `npm test` (0 failures, including BML `thameslinkOnly` weekly curve & non-WCML short-start tests); `npm run check` (exit 0, with `public/js/app.js` < 60 KB and automated `sw.js` `PRECACHE_ASSETS` coverage check active); zero duplicated dark-mode token blocks in `public/styles/app.css`. |
| **Checkpoint M3** | Wave 3.2 | `TICK-P03-01`, `TICK-P03-02`, `TICK-P03-03`, `TICK-P03-04` | `npm test` (exit 0); `npm run check` (exit 0); `npm run build:dist` (exit 0); `npm run test:smoke` (100% pass across routing, saved routes, keyboard/ARIA accessibility, and offline PWA SW tests); CI workflow green on PR dry-run. |
| **Checkpoint M4** | Wave 4.1 | `TICK-P04-01`, `TICK-P04-02`, `TICK-P04-03` | `npm run build:anomalies` + `npm test` (0 failures, including Z1–2 `NLC 0790` fares across all 6 corridors and Monthly/Annual season math); `node scripts/verify-fares.mjs` (exit 0); `npm run check` (exit 0). |
| **Checkpoint M5** | Wave 5.1 | `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03` | `npm run build:anomalies` + `npm test` (0 failures across all 10 corridors including GWML, GEML, SEML/HS1); `node scripts/verify-fares.mjs` (exit 0); `npm run check` (exit 0); `npm run test:smoke` (exit 0); `npm run build:dist` (exit 0). |
| **Checkpoint M6** | Wave 6.3 | `TICK-P06-01`, `TICK-P06-02`, `TICK-P06-03`, `TICK-P06-04`, `TICK-P06-05` | `npm run check` (enforcing RDM National Rail/RDG attribution, non-endorsement, `"as is"` notice, and zero leaked keys); `npm run sync:rdm:stations && npm run sync:rdm:fares`; `npm test` + `node --test tests/rdm-etl.test.mjs tests/worker.test.mjs tests/journey-planner.test.mjs tests/pathfinder.test.mjs` (0 failures); `python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional` (exit 0). |
| **Checkpoint M13** | Wave 13.6 | `TICK-P13-01` – `TICK-P13-14` | `node scripts/audit-zone-coverage.mjs`; `npm run verify:fares`; `npm run build:anomalies`; `npm test` (incl. fixed CRLF `p11-polish.test.mjs` & `m13-regression.test.mjs` `< 50 ms` bounds); `npm run check` (expanded CSP/inline-script/`on*=`/`javascript:`/SSOT checks); `npm run build && BUDGET_REPORT=1 npm run check:dist` (`index.html <= 30 req / <= 220 KB gz`, `why-this-price.html <= 10 req / <= 60 KB gz`); `npm run test:ui` (360/412/768/1024/1440 px, light & dark, zero sideways scroll). |

---

## 5. Execution Order & Step-by-Step Sequencing Queue

Every open ticket appears exactly once below, ordered so that every ticket's prerequisites land in a strictly earlier wave. Verified by `python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional`.

### Queue Batch 1 — Milestone M1: Release Hardening & Critical Bug Fixes

#### Wave 1.1 — Immediately Unblocked Critical Fixes (`T = 0`, 4-way parallel)

- [x] **Stream A (`P1`):** `TICK-P01-01` (Fix Senior & Disabled Persons Railcard Oyster off-peak daily cap in Option 4)
- [x] **Stream B (`P1`):** `TICK-P01-02` (Wire `dist/` asset pipeline to Wrangler deploy and pin CI tooling versions)
- [x] **Stream C (`P1`):** `TICK-P01-03` (Add `/js/anomalies.js` to SW precache, fix stale cache fallback, and align PWA manifest/icons/branding)
- [x] **Stream D (`P1`):** `TICK-P01-04` (Fix responsive Journey options disclosure resize, URL hash sync, double renders, and mobile sticky columns)

### Queue Batch 2 — Milestone M2: Architecture Modularisation & Defect Cleanup

#### Wave 2.1 — App Modularisation, Engine Polish & Hygiene Automation (4-way parallel)

- [x] **Stream D (`P2`):** `TICK-P02-01` (Modularise `public/js/app.js` into focused view modules to restore size-budget headroom)
- [x] **Stream A (`P2`):** `TICK-P02-02` (Fix `calcWeeklyCurve()` Thameslink season override, generalize non-WCML short-start copy, and clarify Zone 1-2 add-on)
- [x] **Stream B (`P2`):** `TICK-P02-03` (Add missing LTN Off-Peak U12 single fare, update README stats, and automate SW precache hygiene check)
- [x] **Stream D (`P2`):** `TICK-P02-04` (Fix dark-mode WCAG AA contrast, deduplicate CSS tokens, and resolve minor UI state edge cases)

### Queue Batch 3 — Milestone M3: Accessibility, UX Polish & Verification Automation

#### Wave 3.1 — Accessibility Remediation, Search/Chart UX & SW Update Banner (3-way parallel)

- [x] **Stream E (`P2`):** `TICK-P03-01` (Remediate expandable row ARIA roles, search labels, chart `aria-live` scrubbing, drawer focus trap, and segmented Home/End keys)
- [x] **Stream D (`P3`):** `TICK-P03-02` (Add search-hero form submit, quick-pick corridor chips, interactive chart bars, and Route Gaps calculator links)
- [x] **Stream C (`P3`):** `TICK-P03-03` (Add Service Worker update-ready reload banner and CI `build:dist` verification gate)
- [x] **Stream D (`P2`):** `TICK-P03-05` (Fix calculator contextual links fallback (`Putney to Euston`) and allow any NR CRS station for `Next trains to...`)

#### Wave 3.2 — Automated Headless Browser Verification

- [x] **Stream F (`P3`):** `TICK-P03-04` (Add headless browser smoke test suite covering URL routing, saved routes, accessibility, and offline PWA caching)

### Queue Batch 4 — Milestone M4: Fare Engine & Coverage Expansion

#### Wave 4.1 — Cross-Corridor Zonal Fares, Season Modelling & Tariff Tooling (3-way parallel)

- [x] **Stream A (`P3`):** `TICK-P04-01` (Expand Zones 1-2 Tube/DLR `NLC 0790` fares across WCML, ECML, BML, SWML, and WRL corridors)
- [x] **Stream A (`P3`):** `TICK-P04-02` (Model Monthly and Annual season equivalents alongside 7-Day/Flexi and add Advance fare guidance links)
- [x] **Stream B (`P3`):** `TICK-P04-03` (Build repeatable BR Fares/TfL tariff verification script and annual fare-round refresh runbook)

### Queue Batch 5 — Milestone M5: Next-Generation Corridors

#### Wave 5.1 — Strategic Corridor Expansions (3-way parallel dev, sequential merge to `data.js`)

- [x] **Stream A (`P4`):** `TICK-P05-01` (Add GWML & Elizabeth line corridor Paddington–Reading/Oxford fares, routing, and tests)
- [x] **Stream A (`P4`):** `TICK-P05-02` (Add GEML corridor Liverpool Street–Shenfield/Chelmsford/Colchester fares, routing, and tests)
- [x] **Stream A (`P4`):** `TICK-P05-03` (Add SEML & HS1 Kent corridor St Pancras/Charing Cross–Ashford/Kent fares, routing, and tests)

#### Wave 5.2 — Direct fare coverage

- [x] **Stream A (`P3`):** `TICK-P05-04` (Add station-to-station and cross-London through fares from the RDM feed)

### Queue Batch 6 — Milestone M6: Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding

#### Wave 6.1 — RDM Open Licence Gate & Cross-London Dijkstra Pathfinding (2-way parallel)

- [x] **Stream B (`P1`):** `TICK-P06-01` (Enforce RDM Open Licence compliance gate, National Rail/RDG attribution, `"as is"` notice, and secret hygiene)
- [x] **Stream A (`P1`):** `TICK-P06-05` (Build London multi-modal graph & multi-objective Dijkstra pathfinder for Shortest Time vs Cheapest Zone 1 avoidance e.g. `Putney -> Euston`)

#### Wave 6.2 — Build-Time RDM ETL & Cached Darwin LDBWS Worker Endpoint (2-way parallel)

- [x] **Stream B (`P2`):** `TICK-P06-02` (Build-time RDM Knowledgebase Stations & Fares/Restrictions ETL compiling static `rdm-stations.js` & `rdm-restrictions.js`)
- [x] **Stream C (`P1`):** `TICK-P06-03` (Add single 30s-cached Cloudflare Worker endpoint `/api/departures` for Darwin LDBWS with `x-apikey` secret & licence metadata)

#### Wave 6.3 — Multi-Terminus "Next Valid Train" & Quickest Journey Planner

- [x] **Stream A (`P1`):** `TICK-P06-04` (Build Multi-Terminus Quickest vs Cheapest Valid Train planner supporting `(STP | KGX | MOG) -> WGC` live or at a chosen time)

#### Wave 6.4 — Cross-London pathfinder panel tidy

- [x] **Stream D (`P3`):** `TICK-P06-06` (History-driven quick picks, subtitle removed, full-width single card on the Shortest time vs cheapest path panel)

### Queue Batch 7 — Milestone M7: Automated Split-Ticket & Anomaly Mining

#### Wave 7.1 — National Split-Ticket & Short-Start Anomaly Miner

- [x] **Stream B (`P3`):** `TICK-P07-01` (Build-time Fares + Timetable/CIF + Routeing Guide miner for short-starts with Break of Journey checks, NR-to-NR splits at real calling points, TOC-only vs Any Permitted gaps, and a super-split optimiser)

### Queue Batch 8 — Milestone M8: Planner UX & Live Boards

#### Wave 8.1 — Next fastest expanded view & live dashboard

- [x] **Stream D (`P3`):** `TICK-P08-01` (Expand the Next fastest board and add a full-screen live departures dashboard with a live clock, paging, Calling-at ticker and wake lock)
- [x] **Stream D (`P3`):** `TICK-P08-02` (Calculator "Next trains to" link follows the To station; Cheapest crossover hint spells out the station name)
- [x] **Stream D (`P3`):** `TICK-P08-03` (Fix the fare anomalies page failing to load in a stale tab after a deploy)

#### Wave 8.2 — Dashboard themes and main-page handoff

- [x] **Stream D (`P3`):** `TICK-P08-04` (Dashboard themes: Modern LED and Classic NSE split-flap; dashboard follows the main page selection and filter; Live dashboard button beside Refresh)

### Queue Batch 9 - Milestone M9: Super-Split

#### Wave 9.1 - Benchmark against other split-ticket sites

- [x] **Stream F (`P2`):** `TICK-P09-01` (Benchmark our splits against other split-ticket sites)

#### Wave 9.2 - Calculator rail splits and coverage (2-way parallel)

- [x] **Stream A (`P1`):** `TICK-P09-02` (Show every rail split in the calculator)
- [x] **Stream B (`P3`):** `TICK-P09-05` (More stations, more journeys and journeys with a change)

#### Wave 9.3 - Mixed-day, Railcard, and one-change splits (3-way parallel)

- [x] **Stream B (`P2`):** `TICK-P09-03` (Mixed-time days, weekends and different splits each way)
- [x] **Stream A (`P2`):** `TICK-P09-04` (Price splits with a Railcard)
- [x] **Stream B (`P3`):** `TICK-P09-09` (Journeys with a change in the miner, and the restriction codes they surface)

#### Wave 9.4 - Calculator follow-ups and mined stations (4-way parallel)

- [x] **Stream A (`P2`):** `TICK-P09-07` (Mixed-time days in the calculator)
- [x] **Stream B (`P2`):** `TICK-P09-08` (Railcard validity per ticket from the official discount records)
- [x] **Stream A (`P2`):** `TICK-P09-10` (Suggest an open return when it beats two singles on different days)
- [x] **Stream A (`P3`):** `TICK-P09-11` (Mined-only stations and journeys with a change in the calculator)

#### Wave 9.5 - Full super-split

- [x] **Stream A (`P2`):** `TICK-P09-06` (One search for the full super-split)

#### Wave 9.6 - Contactless, Day Travelcards, and daily caps

- [x] **Stream A (`P3`):** `TICK-P09-12` (Contactless, Day Travelcards and daily caps in the super-split)

### Queue Batch 10 - Milestone M10: Convenience Cost explainer

#### Wave 10.1 - Spike

- [x] **Stream F (`P2`):** `TICK-P10-01` (ADR-0008, fixtures and data sizing)

#### Wave 10.2 - Explain data

- [x] **Stream B (`P2`):** `TICK-P10-02` (Explain data build: feed fares, routes and restrictions per pair, including Lumo-only fares)

#### Wave 10.3 - Decoder engine

- [x] **Stream A (`P2`):** `TICK-P10-03` (Decoder engine with match states, restriction bars and railcards)

#### Wave 10.4 - View

- [x] **Stream D (`P2`):** `TICK-P10-04` (The /why-this-price view and traffic path)

#### Wave 10.5 - Coverage and ladder (2-way parallel)

- [x] **Stream B (`P2`):** `TICK-P10-05` (All-pairs coverage across the 95 core stations)
- [x] **Stream A (`P2`):** `TICK-P10-06` (Savings ladder)

#### Wave 10.6 - Refresh runbook and write-up

- [x] **Stream B (`P3`):** `TICK-P10-07` (Refresh runbook and Convenience Cost write-up)

#### Wave 10.7 - Launch

- [x] **Stream D (`P3`):** `TICK-P10-08` (Launch - Done in `v2.11.0`, `62/62` landed)

### Queue Batch 11 - Milestone M11: UI Polish

#### Wave 11.1 - Declutter crowded pages and adopt design rules

- [x] **Stream D (`P3`):** `TICK-P11-01` (Declutter crowded pages and adopt design rules)

#### Wave 11.2 - Polish phase 1 (5-way parallel)

- [x] **Stream D (`P2`):** `TICK-P11-02` (Faster first load and repeat visits)
- [x] **Stream D (`P3`):** `TICK-P11-03` (Departure board sound that matches what you see)
- [x] **Stream D (`P3`):** `TICK-P11-04` (Departure board: folding split-flaps, TV mode and shortcuts)
- [x] **Stream D (`P3`):** `TICK-P11-05` (Page polish: calculator, Next train, anomalies, fares, stations and zones)
- [x] **Stream D (`P3`):** `TICK-P11-06` (Site-wide polish: toolbar icons, page fades, placeholders and light theme)

#### Wave 11.3 - Polish phase 2

- [x] **Stream D (`P4`):** `TICK-P11-07` (Polish phase 2)

### Queue Batch 12 — Milestone M12: SWR London Commuter Expansion

#### Wave 12.1 — Waterloo to Windsor & Eton Riverside & SWR Planner Patterns

- [x] **Stream A (`P1`):** `TICK-P12-01` (Add Waterloo - Windsor & Eton Riverside (`WNR`) fares and SWR commuter planner routes)

#### Wave 12.2 — SWR Suburban & Outer Commuter Fares

- [x] **Stream A (`P2`):** `TICK-P12-02` (Add SWR Kingston Loop, Shepperton, Hampton Court & Chessington calculator fares)
- [x] **Stream A (`P2`):** `TICK-P12-03` (Add SWR Epsom, Dorking, Cobham & outer Surrey/Hants calculator fares)

#### Wave 12.3 — Derived Datasets, Benchmark & Boot Budget

- [x] **Stream B (`P3`):** `TICK-P12-04` (Refresh SWR commuter miner splits, anomalies, explainer & benchmark)

### Queue Batch 13 — Milestone M13: London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking

> **Note:** All Zone 1–6 / cross-corridor / walking work uses `M13` / `TICK-P13-01`–`14`.
>
> **Critical Path (6 hops):** `TICK-P13-01`/`02`/`03` → `TICK-P13-05`/`06`/`07` → `TICK-P13-08` → `TICK-P13-10` → `TICK-P13-12` → `TICK-P13-13`/`14`.

```text
[Wave 13.1 — Foundations (4-way parallel, 0 file overlap)]
  P13-01 (B: tfl-zones, rdm-stations, audit/build/sync scripts)
  P13-02 (A: data.js, pathfinder pricing, verify-fares.mjs)
  P13-03 (B: london-graph.js, build-osi-data.mjs, osi-data.js)
  P13-04 (D: app.css, planner.css, ui-utils, recent-searches, rail-splits, corridor-svg, line-colours, ?v= cleanup, p11-polish CRLF)
          |
          +--> [Wave 13.2 — Lookup, Pathfinder & Walking (3-way parallel)]
          |      P13-05 (A: tfl-lookup.js)  <-- P13-01, P13-02
          |      P13-06 (A: pathfinder.js)  <-- P13-02, P13-03
          |      P13-07 (A: nearby-stations.js, walk-barriers.js) <-- P13-01, P13-02, P13-03
          |             |
          +-------------+--> [Wave 13.3 — Composition & Unified Picker (2-way parallel)]
                             P13-08 (A: engine.js, cross-corridor.js) <-- P13-05, P13-06, P13-07
                             P13-09 (E: station-picker.js, app.css)   <-- P13-04, P13-05
                                    |
                                    +--> [Wave 13.4 — View Redesigns (2-way parallel, 0 file overlap)]
                                           P13-10 (D: view-calculator, calc-context-links, app.js, index#calc, br.css) <-- P13-08, P13-09
                                           P13-11 (D: view-cross-london, view-secondary, view-planner, planner.css)    <-- P13-04, P13-06, P13-09
                                                  |
                                                  +--> [Wave 13.5 — Integration, SW & Artifacts]
                                                         P13-12 (C: index#other, sw.js, anomalies-data, README) <-- P13-10, P13-11
                                                                |
                                                                +--> [Wave 13.6 — Parallel Sign-Off Gates (2-way parallel)]
                                                                       P13-13 (F: ui.smoke.mjs, z16-journeys.json, m13-regression)
                                                                       P13-14 (B: src/departures.js, check-site.mjs, security-privacy.test)
```

#### Wave 13.1 — Foundations, Data Audit, Tariff SSOT & Design/XSS Hygiene (4-way parallel, `T = 0`)

- [x] **Stream B (`P1`):** `TICK-P13-01` (Audit & complete London Zone 1–6 station database, Thameslink tags, `Battersea Power Station` fix, Z4–6 `nearestTube`, qualifiers, ETL comment/endpoint hardening)
- [x] **Stream A (`P1`):** `TICK-P13-02` (Unify Zone 1–6 tariff SSOT, canonical `floorTo5p`, `NR_MIXED_TARIFFS` Z1–6 + dual-zone keys, `clampWalkMinutes`, `buildSafeExternalUrl`)
- [x] **Stream B (`P1`):** `TICK-P13-03` (Expand London multi-modal graph to Zones 1–6 incl. Thameslink/DLR/Tram/EL, memoized adjacency, full 152-rule OSI mapping & `paperAllowed` precedence fix)
- [x] **Stream D (`P2`):** `TICK-P13-04` (Design-rule tokenisation, scroll fades, shared `escapeHtml` `'`, `rail-splits`/`corridor-svg` XSS fixes, `recent-searches` TfL name preservation, `routeStripHtml`, `?v=` removal, `p11-polish.test.mjs` CRLF fix)

#### Wave 13.2 — Lookup, Pathfinder v2 & Smart Walking Engine (3-way parallel)

- [x] **Stream A (`P1`):** `TICK-P13-05` (Expand `tfl-lookup.js` to all Zone 1–6 NR stops, CRS codes, apostrophe-free query folding, duplicate qualifiers & `isValidTflStationName`)
- [x] **Stream A (`P1`):** `TICK-P13-06` (Pathfinder v2: binary min-heap Dijkstra, cached adjacency, `O(E)` summary, `isChangeOfTrain` fix, `maxWalkMin`, `ticketMedia` OSI rules, route dedup)
- [x] **Stream A (`P1`):** `TICK-P13-07` (Nearby cheaper stations & Convenience Cost engine `nearby-stations.js` + `walk-barriers.js` Thames/barrier detours, accessible pace, `<= 10` candidate cap)

#### Wave 13.3 — Cross-Corridor Composition & Unified Station Picker (2-way parallel)

- [x] **Stream A (`P1`):** `TICK-P13-08` (Cross-corridor hub composer `cross-corridor.js`, `FARES_DB` pre-index in `engine.js`, remove `'Putney'` hardcode, `provenance` enum, `buildSafeExternalUrl` encoding)
- [x] **Stream E (`P2`):** `TICK-P13-09` (Unified accessible search-first `station-picker.js`: zero-query recents/hubs, shimmer preload, line dots, Zone pills, qualifiers, `12`-of-`N` footer)

#### Wave 13.4 — Calculator, Cross-London & Zones View Redesigns (2-way parallel)

- [x] **Stream D (`P1`):** `TICK-P13-10` (Calculator UX redesign: verdict biggest + provenance pill, 2–3 diff cards, `0/5/10/15/20` walk presets + step-free pace, Undo switch, stacked notices, `localStorage`/`fn`/`tn`/`w` hardening)
- [x] **Stream D (`P2`):** `TICK-P13-11` (Cross-London, Zones & Planner JS polish: remove duplicate `escapeHtml`/`routeStripHtml`, eliminate inline `style=""`, plain-English copy, dynamic counts, finite numeric escaping)

#### Wave 13.5 — HTML Integration, SW Precache, CRLF Fix & Derived Artifacts

- [x] **Stream C (`P1`):** `TICK-P13-12` (Wire `#view-cross-london`, `#view-zones`, `#planner-split-crs` picker, plain-English labels, `sw.js` precache & cache hardening, `build:anomalies`, `README.md`)

#### Wave 13.6 — Independent QA, Security, Privacy & Performance Sign-Off Gates (2-way parallel)

- [x] **Stream F (`P1`):** `TICK-P13-13` (End-to-end headless smoke, `z16-journeys.json` regression matrix, 360/412/768/1024/1440 px light & dark screenshots, WCAG AA & plain-English audit)
- [x] **Stream B (`P2`):** `TICK-P13-14` (Security, privacy, `src/departures.js` CRS/Origin hardening, expanded `check-site.mjs` CSP/inline-script/`on*=`/SSOT gates & `< 50 ms` DoS regression tests)
