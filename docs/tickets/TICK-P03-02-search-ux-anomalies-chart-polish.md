# Ticket TICK-P03-02: Polish Search UX, View History, Anomalies Interactions & Chart Drill-Down

## Metadata
- **Ticket ID:** `TICK-P03-02`
- **Priority:** `P3`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M3, Phase 3 — Task 3.2)
- **Phase:** `Phase 3`
- **Milestone:** `M3 — Accessibility, UX Polish & Verification Automation`
- **Stream Classification:** `Concurrent (Stream D — UI/Routing)`
- **Target Branch:** `feat/m3-phase3-search-ux-anomalies-polish`

## 1. Context & Objectives
With `app.js` modularised (`TICK-P02-01`) and dark-mode/minor UI bugs resolved (`TICK-P02-04`), this ticket delivers high-value UX polish identified in the UI audit (#5, Workstreams A & D):
1. `.search-hero` (`public/index.html:173`) is a `<section>`, so pressing `Enter` in calculator inputs does not submit the landing search.
2. `updateHash()` (`public/js/app.js:234-239`) uses `history.replaceState` for view switches, so pressing the browser Back button exits the app instead of returning to the previous view; also, live journey parameter changes after searching are not reflected in the shareable URL hash.
3. On `#view-anomalies`, the 3rd table ("Same journey, different routes") lacks an "Open in calculator" action, and users cannot filter anomalies by corridor/line.
4. Clicking a bar in the calculator's "Cost by strategy" chart (`renderCalcChart`) does not drill down into/expand the matching strategy row.

Objectives:
- Make the search-first landing flow, browser history navigation, anomalies exploration, and strategy chart feel cohesive and effortless.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P02-01`, `TICK-P02-04`
- **Blocks:** None
- **Concurrency Compatibility:** Runs in Wave 3.1 in parallel with `TICK-P03-01` (accessibility) and `TICK-P03-03` (SW update banner). Strict write ownership: calculator search `<form>` wrapper, landing quick-pick chips, view-history routing, anomalies corridor filter + Route Gaps "Open in calculator" action (`public/js/anomalies.js`, `public/index.html` anomalies section), and Strategies chart `onSelect` drill-down.

## 3. Scope Boundaries & Deliverables
### In-Scope
- Wrap `.search-hero` inputs and submit button in a `<form id="calc-search-form">` so `Enter` submits cleanly (without full page reload), and add quick-pick popular corridor chips on the landing state (`data-searched="false"`).
- Use `history.pushState` on explicit sidebar view switches (while keeping `replaceState` for in-view query parameter updates) so browser Back/Forward navigates between views cleanly.
- Sync `#calculator?<params>` via `replaceState` whenever inputs change after `hasSearched === true`, so the address bar is always bookmarkable and reload-safe.
- Add an "Open in calculator" button to each row of the "Same journey, different routes" table in `public/js/anomalies.js` (and corresponding column header in `public/index.html`) plus a corridor filter control on `#view-anomalies`.
- Wire `onSelect` on the calculator's "Cost by strategy" bar chart to open `#strategies-panel`, expand the clicked strategy row's explanation, and scroll it into view.

### Out-of-Scope
- Adding new fares or corridors to `data.js` (covered by Milestone M4/M5).
- Adding automated Playwright tests (covered by `TICK-P03-04`).

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- All dynamic HTML in `anomalies.js` and view modules must continue to escape interpolated values via `escapeHtml()` (`docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`).
- Keep `anomalies-data.js` schema backward-compatible or regenerate via `npm run build:anomalies` so `tests/engine.test.mjs` freshness assertions pass (`docs/adr/0003-static-generated-data-modules-and-freshness-gates.md`).

## 5. Acceptance Criteria
1. Pressing `Enter` inside calculator selects/inputs submits `#calc-search-form` and reveals `#search-results-region` without reloading the page.
2. Navigating `Calculator -> Fares -> Anomalies` and pressing Browser Back returns to `Fares`, then `Calculator`.
3. Changing inputs after searching updates `#calculator?<params>` in the address bar; reloading the page restores the exact journey and results.
4. `#view-anomalies` supports filtering by corridor and provides working "Open in calculator" buttons on all three anomaly tables (including Route Gaps).
5. Clicking or pressing Enter on a bar in the "Cost by strategy" chart opens `#strategies-panel` and expands that strategy's breakdown.
6. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
