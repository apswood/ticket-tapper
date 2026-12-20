# Ticket TICK-P13-12: Integrate HTML views, SW precache, CRLF test fix and derived artifacts

## Metadata
- **Ticket ID:** `TICK-P13-12`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md), [ADR-0005](../adr/0005-offline-first-pwa-service-worker-strategy.md), [ADR-0003](../adr/0003-static-generated-data-modules-and-freshness-gates.md), [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream C (PWA/Assets)
- **Target Branch:** `feat/m13-integration-sw-artifacts`

---

## 1. Context & Objectives
After `TICK-P13-10` and `TICK-P13-11` land, this integration ticket wires the remaining `public/index.html` views, hardens `public/sw.js` (plus adds every new lazy module to `PRECACHE_ASSETS`), regenerates `public/js/anomalies-data.js`, and updates `README.md` with verified Zone 1–6 counts. *(Note: the baseline Windows CRLF fix in `tests/p11-polish.test.mjs:96-99` moved to `TICK-P13-04` so `npm test` is green from Wave 13.1.)*

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-10`
  - `TICK-P13-11`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-13`
  - `TICK-P13-14`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/index.html` (`#view-cross-london`, `#view-zones`, `#view-planner`, `#view-stations`, `#view-anomalies` only):
  - Replace `#planner-split-crs` raw CRS text input (`:569`) with `<select data-station-picker>` powered by unified `station-picker.js`.
  - Add max walk time + payment media (`Contactless / Oyster / Paper`) controls inside `#view-cross-london` (`<= 4` concise controls, `.segmented`).
  - Remove hard-coded `"659 stations"` (`:1251,1282`) and `"All 73"` (`:965`) — populate dynamically from dataset counts.
  - Replace railway jargon in HTML labels/headings (`(NLC 0790)`, `(CCST)`, `Allow (NRCoT 16.2)`, `no LU printing`, `OSIs`/`Same NLC`/`Magnetic & PAYG`, `Fast TOC`) with plain English (keeping technical codes strictly inside collapsed footnotes / disclaimer!).
  - Preserve all RDM attribution, non-endorsement, and `"as is"` notices (`ADR-0007`).
- `public/sw.js`:
  - Bump `CACHE_NAME` (e.g. `ticket-tapper-v43`).
  - Add all new M13 modules to `PRECACHE_ASSETS` (`cross-corridor.js`, `nearby-stations.js`, `walk-barriers.js`, plus any newly generated static files).
  - Verify `fonts/SchibstedGrotesk-wght.woff2` and `manifest.webmanifest` remain precached, with zero external URLs.
  - Harden runtime caching: skip caching arbitrary query-string variants and retain the **newest** previous `ticket-tapper-*` cache deterministically (sort by version number or keep order deterministic).
- Regenerate `public/js/anomalies-data.js` (`npm run build:anomalies`) and verify freshness assertion passes.
- `README.md`: update exact station/mode/corridor/fare counts, Zone 1–6 coverage summary, max walk time feature note, and local build/test commands (zero em dashes per `check-site.mjs`).

### Out-of-Scope (Explicit Non-Goals)
- Modifying `src/departures.js` or `scripts/check-site.mjs` (`TICK-P13-14`).
- Modifying `tests/ui.smoke.mjs` (`TICK-P13-13`).
- Editing core fare/graph math (`engine.js`, `data.js`, `pathfinder.js`).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime deps; strict CSP; **zero em dashes** in `index.html`, CSS, and `README.md`.
- Offline-first PWA (`ADR-0005`): every static & dynamic JS module imported in `public/js/` is listed in `PRECACHE_ASSETS`.
- Run `npm run build` + `BUDGET_REPORT=1 npm run check:dist` and confirm `dist/index.html` `<= 30 req` & `<= 220 KB gz` and `why-this-price.html` `<= 10 req` & `<= 60 KB gz`.

---

## 5. Acceptance Criteria
- [ ] `#planner-split-crs` uses `data-station-picker`; zero stale hard-coded station counts (`"659"`, `"All 73"`); plain-English copy across all views.
- [ ] `public/sw.js` precaches every new M13 module, skips arbitrary query-string runtime caching, and keeps the newest previous cache deterministically.
- [ ] `npm run build:anomalies`, `npm test`, `npm run check`, `npm run build`, and `BUDGET_REPORT=1 npm run check:dist` all exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm test
npm run check
npm run build
BUDGET_REPORT=1 npm run check:dist
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
