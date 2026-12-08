# Ticket TICK-P03-05: Fix Calculator Contextual Links (`#calc-context-links`) Fallback & Station Coverage

## Metadata
- **Ticket ID:** `TICK-P03-05`
- **Priority:** `P2`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M3, Phase 3)
- **Phase:** `Phase 3`
- **Milestone:** `M3 — Accessibility, UX Polish & Verification Automation`
- **Stream Classification:** `Concurrent (Stream D — UI/Routing)`
- **Target Branch:** `fix/m3-phase3-calc-contextual-links`

## 1. Context & Objectives
Visual inspection of the calculator results "Live & routing tools" bar (`#calc-context-links` in `public/js/view-calculator.js:703-774`) revealed two functional UX defects:
1. **Misleading `Cross-London routes (Putney to Euston)` fallback (`view-calculator.js:729-745`):** When `res.isCrossLondon || res.isPureTube || res.input.londonZones !== 'None'` is true, `crossFrom` and `crossTo` unconditionally default to `'PUT'` and `'EUS'` whenever `from` or `to` is not in the 30-node `LONDON_NODES` graph (for example `TfL Zone 5 -> BSH · Bushey` or `TfL Zone 2/3 -> HML · Hemel Hempstead`). Users therefore see **"Cross-London routes (Putney to Euston)"** on unrelated commuter journeys.
2. **"Next trains to..." link missing outside the 50-station `RDM_STATIONS` snapshot (`view-calculator.js:715-725`):** `resolveRdmDestCrs()` only returns a CRS when it exists in `MULTI_TERMINUS_GROUPS` or `RDM_STATIONS`. Valid National Rail stations such as `BSH` (`Bushey`), `KGL`, `APS`, `HPD`, or `HAT` that are not in `RDM_STATIONS` receive no `"Next trains to <Station> (<CRS>)"` link, while stations that happen to be in `RDM_STATIONS` (like `HML`) do. Furthermore, `buildScheduledBoards()` and `applyPlannerParams()` in `public/js/journey-planner.js` / `public/js/view-planner.js` only accept destinations already listed in `MULTI_TERMINUS_GROUPS` or `RDM_STATIONS`.

Objectives:
- Stop fabricating `"Putney to Euston"` labels/links on journeys whose endpoints are not resolved in `LONDON_NODES`.
- Support `"Next trains to <Station> (<CRS>)"` links for any valid 3-letter National Rail CRS station across all calculator corridors (`WCML`, `ECML`, `MML`, `BML`, `SWML`, `PDL`, `WRL`, etc.) with appropriate corridor default origin(s).

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P02-01`
- **Blocks:** None
- **Concurrency Compatibility:** Runs in Wave 3.1 alongside `TICK-P03-01`, `TICK-P03-02`, and `TICK-P03-03`. Write ownership is `public/js/view-calculator.js` (`renderContextualLinks` only), `public/js/view-planner.js`, `public/js/journey-planner.js`, and tests (`tests/journey-planner.test.mjs` / `tests/engine.test.mjs`). Note module size budgets (< 46,080 bytes) must be preserved.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/view-calculator.js` (`renderContextualLinks`):
  - Only show `"Cross-London routes (<From> to <To>)"` when BOTH `nFrom` and `nTo` resolve to distinct `LONDON_NODES` IDs (or when one endpoint resolves to a `LONDON_NODES` ID on a genuine cross-London London-zone journey and the other is inferred from `res.corridor?.defaultTerminal`, never silently fabricating `PUT -> EUS`). For generic TfL Zone journeys without mapped `LONDON_NODES`, either show a neutral `"Explore cross-London routes"` link (`#cross-london?window=...&rc=...`) without fake station names or omit the route-specific label.
  - Resolve `plannerDest` for ANY valid 3-letter National Rail CRS (`^[A-Z]{3}$`, excluding synthetic `Z1`–`Z6` zone codes and non-NR pseudo-CRS values) prioritizing `toStn` / `outerStation` / `fromStn`, and pass corridor-appropriate default `?origins=...` (e.g. `EUS` for WCML, `STP,KGX,MOG` for ECML, `STP` for MML, `VIC,LBG` for BML, `WAT` for SWML/PDL/WRL) in the `#planner?to=<CRS>&origins=...` link.
- `public/js/journey-planner.js` & `public/js/view-planner.js`:
  - Allow `buildScheduledBoards()` and `applyPlannerParams()` to accept any valid 3-letter NR CRS (`^[A-Z]{3}$`), dynamically adding/selecting an `<option>` in `#planner-destination` when the destination is not already in `MULTI_TERMINUS_GROUPS` or `RDM_STATIONS`.
- Regression tests covering `TfL Zone 5 -> Bushey (BSH)`, `TfL Zone 2/3 -> Hemel Hempstead (HML)`, and genuine `LONDON_NODES` pairs (`Putney -> Euston`).

### Out-of-Scope
- Expanding `LONDON_NODES` to all 659 TfL stations (covered by separate future graph expansion work).

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- Keep `public/js/view-calculator.js` and `public/js/view-planner.js` strictly under `46,080` bytes (`scripts/check-site.mjs` / modular budgets).
- Strict `escapeHtml()` sanitisation and CSP compliance (`docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`).

## 5. Acceptance Criteria
1. Selecting `TfL Zone 5 -> BSH · Bushey` displays **"Next trains to Bushey (BSH)"** and does NOT display `"Cross-London routes (Putney to Euston)"`.
2. Selecting `TfL Zone 2/3 -> HML · Hemel Hempstead` displays **"Next trains to Hemel Hempstead (HML)"** and does NOT display `"Cross-London routes (Putney to Euston)"`.
3. Selecting two stations that genuinely map to distinct `LONDON_NODES` IDs (e.g. `NR:Putney -> London Euston`) displays `"Cross-London routes (Putney to Euston)"` with the exact mapped nodes, window, and railcard.
4. Clicking `"Next trains to Bushey (BSH)"` opens `#planner?to=BSH&origins=...` and successfully loads live/scheduled departures for `BSH`.
5. `npm test`, `npm run check`, `npm run build`, and `python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional` exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run build
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
