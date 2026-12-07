# Ticket TICK-P02-04: Fix Dark Mode Contrast, Deduplicate CSS Tokens & Minor UI Edge Cases

## Metadata
- **Ticket ID:** `TICK-P02-04`
- **Priority:** `P2`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M2, Phase 2 — Task 2.4)
- **Phase:** `Phase 2`
- **Milestone:** `M2 — Architecture Modularisation & Defect Cleanup`
- **Stream Classification:** `Concurrent (Stream D — UI/Routing)`
- **Target Branch:** `fix/m2-phase2-dark-contrast-css-tokens`

## 1. Context & Objectives
The UI/UX audit (#5) identified several P2 visual contrast, CSS maintainability, and minor UI copy/error-state bugs:
1. **Dark mode contrast below WCAG AA** (`public/styles/app.css:150, 221`): `--faint: #7b8ba5` on `--raised: #1a253b` yields ~4.05:1 contrast (< 4.5:1 AA for small text like `.th-sub`, `.strategy-na`, `.panel .meta`).
2. **Dark mode `.anomaly-rank` badge visibility** (`public/styles/app.css:1437`): `.anomaly-rank` uses `background: var(--navy)` (`#09101d`), which nearly disappears against dark `--surface` (`#131c2e`) with no border.
3. **Duplicated dark-mode token blocks** (`public/styles/app.css:137-277`): 68 lines of dark-mode custom properties are duplicated verbatim between `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and `:root[data-theme="dark"]`, risking token drift.
4. **Hardcoded Stations chart subtitle** (`public/index.html:613`): `#view-stations` hardcodes `"Stations without bars are outside TfL Contactless (MKC, Peterborough)"` even when viewing MML, BML, SWML, PDL, or WRL.
5. **Partial error state on Anomalies load failure** (`public/js/app.js:1535-1538`): If dynamic import of `anomalies-data.js` / `anomalies.js` fails, only `#anomalies-tbody` renders an error message while `#zonal-payg-tbody` and `#route-gaps-tbody` remain blank.

Objectives:
- Bring all dark-mode text/badges up to >= 4.5:1 WCAG AA contrast and eliminate dark-token duplication.
- Make the Stations chart subtitle dynamic per corridor and ensure all three Anomalies tables show clean fallback states on error.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P01-04`
- **Blocks:** `TICK-P03-02`
- **Concurrency Compatibility:** Runs in Wave 2.1 in parallel with `TICK-P02-01`, `TICK-P02-02`, and `TICK-P02-03`. Strict write ownership: `public/styles/app.css` (dark tokens lines 136–277, `.anomaly-rank` lines 1429–1446), `public/index.html:613` (`#stations-chart-meta` ID), and tiny localized updates to the stations subtitle and anomalies error handler (coordinate with `TICK-P02-01` if merged after modularisation).

## 3. Scope Boundaries & Deliverables
### In-Scope
- Raise dark-mode `--faint` in `public/styles/app.css` to a value achieving >= 4.5:1 contrast against `--surface`, `--paper`, and `--raised` (e.g. `#94a3b8` or `#8fa0bb`).
- Style `.anomaly-rank` in dark mode with clear contrast (e.g. `background: var(--accent)` or `var(--navy-3)` with a `1px solid var(--border)` ring).
- Consolidate/document dark-mode tokens in `public/styles/app.css` (e.g. via `light-dark()` or clean shared token structure without regressions in target browsers, or a single source of truth checked by `check-site.mjs`).
- Give `public/index.html:613` an ID (e.g. `id="stations-chart-meta"`) and dynamically compute the list of non-Contactless stations for the currently selected corridor in `renderStations()`.
- Populate error/empty fallback rows in `#zonal-payg-tbody` and `#route-gaps-tbody` (in addition to `#anomalies-tbody`) when `renderAnomalies()` catches a load failure.

### Out-of-Scope
- Removing inline `style="..."` attributes across `app.js` / `charts.js` to drop `'unsafe-inline'` from `style-src` (optional future CSP hardening).
- Adding corridor filters or "Open in calculator" actions to Route Gaps (covered by `TICK-P03-02`).

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- Preserve `data-theme="light"` / `data-theme="dark"` override semantics with `public/js/theme-init.js`.
- Keep all CSS changes compliant with `scripts/check-site.mjs`.

## 5. Acceptance Criteria
1. Dark-mode `--faint` achieves >= 4.5:1 contrast against `--surface` (`#131c2e`), `--paper` (`#101828`), and `--raised` (`#1a253b`).
2. `.anomaly-rank` badges are clearly legible and visually distinct in both light and dark themes.
3. Dark-mode custom properties in `public/styles/app.css` are no longer duplicated verbatim across two 68-line blocks (or are guaranteed identical).
4. Switching corridors in `#view-stations` updates the chart subtitle to list the actual outside-Contactless stations for that corridor (or confirms all stations on the corridor accept Contactless).
5. Simulating a failed import in `renderAnomalies()` renders a clear error state in all three anomaly tables (`#anomalies-tbody`, `#zonal-payg-tbody`, `#route-gaps-tbody`).
6. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
Manual visual verification:
1. Toggle Night service (dark mode) and inspect `#view-calculator`, `#view-anomalies`, and `#view-stations` in DevTools Accessibility/Contrast inspector.
2. Cycle through WCML, MML, BML, SWML, PDL, WRL, and TfL Zones 1–6 in `#view-stations` and verify the chart subtitle updates accurately.
