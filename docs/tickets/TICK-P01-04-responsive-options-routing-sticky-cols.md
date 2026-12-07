# Ticket TICK-P01-04: Fix Responsive Options Disclosure, URL Hash Routing, Double-Renders & Mobile Sticky Columns

## Metadata
- **Ticket ID:** `TICK-P01-04`
- **Priority:** `P1`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M1, Phase 1 — Task 1.4)
- **Phase:** `Phase 1`
- **Milestone:** `M1 — Release Hardening & Critical Bug Fixes`
- **Stream Classification:** `Concurrent (Stream D — UI/Routing)`
- **Target Branch:** `fix/m1-phase1-responsive-options-routing-sticky`

## 1. Context & Objectives
The UI/UX audit (#5) uncovered four P1 functional and responsive layout defects in the current calculator and table views:
1. **Inaccessible Journey options after viewport resize** (`public/js/app.js:2415-2418`, `public/styles/br.css:103-105`): At `<= 960px`, boot closes `<details id="calc-options-disclosure">`. Above `960px`, `.calc-options-summary` is `display: none`. Rotating a tablet or widening a browser window past `960px` leaves Journey options permanently collapsed with no visible summary toggle to reopen them.
2. **Stale URL query params & double-renders** (`public/js/app.js:204, 234-239, 1547-1570, 1815-1845, 2304-2336`):
   - `updateHash()` only compares `window.location.hash.split('?')[0]`, so changing inputs or loading a saved route after opening a shared `#calculator?from=...` URL leaves stale query parameters in the address bar.
   - `readUrlState()`, saved routes, starter presets, anomalies "Open in calculator", and TfL Zone "From/To" call both `switchView('calculator')` and `setSearched(true)`, causing `renderCalculator()` to execute twice per action.
   - On `data-searched="false"`, changing inputs runs `renderCalculator()` invisibly behind `#search-results-region[hidden]`.
3. **Mobile sticky first-column defects (`<= 768px`)** (`public/styles/app.css:1338-1363`, `public/styles/br.css:1046-1049`):
   - Because `br.css` loads after `app.css`, `.strategy-table tr.is-winner td:first-child { background: transparent }` overrides `app.css:1361`, making the sticky column transparent at `641–768px` so scrolled text bleeds behind column 1.
   - In `#view-anomalies` and `#view-stations`, pinning `first-child` freezes the narrow `#` rank / `Stop` column rather than the Journey / Station column.
4. **Sidebar disclaimer link leaves mobile drawer open** (`public/index.html:135`, `public/js/app.js:2334-2337`): Clicking `<a href="#anomalies">see the disclaimer</a>` fires `hashchange` -> `switchView(state.view, false)`, leaving the mobile navigation drawer open over `#anomalies`.

Objectives:
- Guarantee Journey options are always visible on desktop viewports across resizes.
- Eliminate stale URL query parameters and duplicate `renderCalculator()` calls.
- Fix mobile sticky table column contrast/pinning and close the mobile drawer when navigating via the sidebar disclaimer link.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** None
- **Blocks:** `TICK-P02-01`, `TICK-P02-04`
- **Concurrency Compatibility:** Runs in Wave 1.1 in parallel with `TICK-P01-01`, `TICK-P01-02`, and `TICK-P01-03`. Strict write ownership: `public/js/app.js`, `public/styles/app.css` (mobile sticky table rules lines 1327–1364), `public/styles/br.css` (options disclosure & winner row sticky rules lines 99–106, 1041–1050), and `public/index.html` body only (line 135 if adding a data-attribute or anchor handling; do not touch `<head>` lines 1–30 owned by `TICK-P01-03`).

## 3. Scope Boundaries & Deliverables
### In-Scope
- Add a `matchMedia('(max-width: 960px)')` change listener in `public/js/app.js` that forces `calc-options-disclosure.open = true` whenever the viewport crosses above `960px` (and resyncs segmented thumbs).
- Fix `updateHash()` and calculator input/preset/saved-route flows so stale `?from=...` query parameters are cleared (or kept in sync) when inputs change or a saved/preset route loads, and eliminate double `renderCalculator()` invocations across boot, `hashchange`, presets, anomalies, and zones actions.
- Avoid running full result DOM rendering when `state.hasSearched === false` (only sync inputs/summary pills until search is triggered).
- Fix mobile sticky column CSS in `public/styles/app.css` and `public/styles/br.css`: ensure `.strategy-table tr.is-winner td:first-child` has an opaque background on `<= 768px`, and scope sticky first-column pinning to tables where column 1 is the primary label (or exclude `#view-anomalies` / `#view-stations` rank/stop columns).
- Close the mobile drawer and scroll to `#anomalies-disclaimer` when clicking the sidebar disclaimer link (`public/index.html:135`).

### Out-of-Scope
- Splitting `public/js/app.js` into separate view modules (covered by `TICK-P02-01`; keep net byte growth minimal so `public/js/app.js` stays under the 95 KB `check-site.mjs` budget!).
- Converting `.search-hero` to a `<form>` or adding browser `pushState` view history (covered by `TICK-P03-02`).
- Dark mode colour token deduplication and contrast tweaks (covered by `TICK-P02-04`).

## 4. Technical Constraints & Governance Alignment
- **CRITICAL SIZE BUDGET:** `public/js/app.js` is currently 94.8 KB against a 95.0 KB hard limit in `scripts/check-site.mjs:152`. Keep changes in `app.js` concise (removing duplicate render calls and simplifying guards should be size-neutral or net-negative).
- Zero runtime dependencies (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- No inline event handlers or inline scripts (`docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`).

## 5. Acceptance Criteria
1. Loading at `<= 960px` width (options collapsed) and resizing to `> 960px` automatically opens `#calc-options-disclosure` so all Journey options are visible and interactive.
2. Loading a shared `#calculator?from=MKC&to=EUS...` URL and then changing any input or clicking a saved route clears/updates the stale query string in `window.location.hash`.
3. Clicking a starter preset, saved route, anomaly "Open in calculator", or TfL Zone "From/To" invokes `renderCalculator()` exactly once.
4. At `641–768px` viewport width, scrolling `.strategy-table` horizontally keeps the winner row's sticky first cell opaque with no text bleed-through; `#view-anomalies` and `#view-stations` do not pin only the `#` / `Stop` column.
5. Clicking "see the disclaimer" in the mobile sidebar closes the drawer, switches to `#anomalies`, and brings `#anomalies-disclaimer` into view.
6. `npm test` and `npm run check` exit `0` (including the `app.js` 95 KB budget check).

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
Manual responsive check:
1. Test `900px` -> `1100px` resize in DevTools Device Toolbar to confirm Journey options reopen cleanly.
2. Test `700px` horizontal table scroll on `.strategy-table`, `#view-anomalies`, and `#view-stations`.
3. Open `#calculator?from=MKC&to=EUS&rc=None`, change origin station, and verify stale query params are cleared.
