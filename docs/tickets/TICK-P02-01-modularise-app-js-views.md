# Ticket TICK-P02-01: Modularise `public/js/app.js` into Focused View & State Modules

## Metadata
- **Ticket ID:** `TICK-P02-01`
- **Priority:** `P2`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M2, Phase 2 — Task 2.1), `docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`
- **Phase:** `Phase 2`
- **Milestone:** `M2 — Architecture Modularisation & Defect Cleanup`
- **Stream Classification:** `Critical Path (Stream D — UI/Routing)`
- **Target Branch:** `refactor/m2-phase2-modularise-app-js-views`

## 1. Context & Objectives
`public/js/app.js` has grown to 2,425 lines (94.8 KB), sitting ~200 bytes below the 95.0 KB per-file size gate in `scripts/check-site.mjs:152` (#6). Every upcoming UI, accessibility, and feature ticket (`TICK-P03-01`, `TICK-P03-02`, `TICK-P03-04`, `TICK-P04-02`) is blocked from safely extending the frontend until `app.js` is decomposed into cohesive ES modules.

Objectives:
- Split `public/js/app.js` into a lean shell/router/state orchestrator plus focused ES modules for secondary views and shared UI helpers, with zero behavioural regressions.
- Restore >35 KB of headroom under the `check-site.mjs` file-size budget and keep all new modules registered in `public/sw.js` `PRECACHE_ASSETS`.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P01-04`
- **Blocks:** `TICK-P03-01`, `TICK-P03-02`, `TICK-P03-04`, `TICK-P03-05`, `TICK-P04-02`
- **Concurrency Compatibility:** Critical path for Milestone M2 -> M3/M4. Runs in Wave 2.1 in parallel with `TICK-P02-02` (engine), `TICK-P02-03` (data/docs/check-site), and `TICK-P02-04` (CSS tokens). Strict write ownership: `public/js/app.js`, new `public/js/views/*.js` (or `public/js/ui-*.js`) modules, and appending those new module paths to `PRECACHE_ASSETS` in `public/sw.js`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- Extract clean, dependency-free native ES modules from `public/js/app.js`, for example:
  - `public/js/ui-utils.js` (`$`, `escapeHtml`, `announceStatus`, `tok`, `replay`, `initDraggableSegmented`, `initSegmentedKeyboard`, `syncSegmentedThumb`)
  - `public/js/views/calculator.js` (`renderCorridor`, `renderCalcChart`, `renderCalculator`, station search combobox)
  - `public/js/views/secondary.js` (or per-view modules for `benchmark`, `fares`, `stations`, `zones`)
- Keep `public/js/app.js` as the thin entry point owning `state`, URL hash serialization, saved routes, theme toggle, view switching, and service worker registration.
- Add all newly created JS module paths to `PRECACHE_ASSETS` in `public/sw.js` and bump `CACHE_NAME`.
- Preserve all existing DOM IDs, `data-*` attributes, CSS classes, URL hash parameters, and `localStorage` keys.

### Out-of-Scope
- Functional UX changes, accessibility refactors, or new features (deferred to `TICK-P03-01`, `TICK-P03-02`, `TICK-P04-02`).
- Introducing a JS bundler or third-party packages.

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, native browser ESM only (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- Every module must be strictly self-hosted under `public/js/` (`docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`).
- Offline precache completeness must be preserved (`docs/adr/0005-offline-first-pwa-service-worker-strategy.md`).
- Every JS module under `public/js/` must remain well below the 95 KB `check-site.mjs` limit (target: `app.js` < 40 KB, each extracted module < 40 KB).

## 5. Acceptance Criteria
1. `public/js/app.js` is reduced to < 45 KB (from 94.8 KB), and no newly created module exceeds 45 KB.
2. All 6 views (`calculator`, `anomalies`, `fares`, `stations`, `zones`, `benchmark`), URL sharing, saved routes, theme toggle, draggable segmented controls, and mobile drawer work identically to before the refactor.
3. Every new ES module created under `public/js/` is listed in `public/sw.js` `PRECACHE_ASSETS`.
4. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
node -e "const fs=require('fs'); const sz=fs.statSync('public/js/app.js').size; if (sz >= 46080) { console.error('app.js too large:', sz); process.exit(1); } console.log('app.js bytes:', sz);"
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
