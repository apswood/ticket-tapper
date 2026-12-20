# Ticket TICK-P13-10: Redesign Calculator view with unified modes, walk presets and storage hardening

## Metadata
- **Ticket ID:** `TICK-P13-10`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md), [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0004](../adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m13-calculator-ux-redesign`

---

## 1. Context & Objectives
Per UX and Security audits, the Calculator view currently buries the answer on phones, drops `fromTflName`/`toTflName` on recents, swallows `singleLegWarning` behind `nearbyTubeTip`, lacks user-configurable max walk time, duplicates `station-picker.js`, leaves inline `style=""` attributes, and contains High-severity security issues:
- `public/js/app.js:87-120`: `loadSavedRoutes()` never allowlists `daysLabel`, `railcard`, `travelWindow`, `londonZones`, `journeyType`, `ticketFormat`, or `travelDate`, nor caps array/string lengths; `view-calculator.js:509` interpolates `res.input.daysLabel` unescaped into `innerHTML`!
- `public/js/app.js:207-208`, `view-calculator.js:40-43`: `cleanTflName()` accepts arbitrary unbounded `fn`/`tn` URL params (spoofing / storage bloat).
- `public/js/view-calculator.js:426,693`: assigns external `lk.url` without checking `https:` + allowlisted host (`www.brfares.com`, `www.nationalrail.co.uk`) and `rel="noopener noreferrer"`.
- `public/js/view-calculator.js:480-485`: unescaped numeric interpolations (`tip.distM`, `tip.walkMin`).

Redesign the Calculator for the **08:12 phone commuter** and desktop comparer while remediating every one of those defects.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-08`
  - `TICK-P13-09`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-12`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/app.js`:
  - Strictly allowlist every field of `loadSavedRoutes()` and URL hash params (`from`, `to`, `fn`, `tn`, `rc`, `win`, `z`, `d`, `t`, `fmt`, `noss`, `sf`, `dt`, `w`); slice hash at `indexOf('?')`; validate real calendar dates; cap array/string lengths.
  - Persist `maxWalkMin` in `localStorage` (clamped integer `0..30`, default `10`; presets `0|5|10|15|20`) and sync URL param `w` (omit when default `10` or validate on load).
  - Validate `fn`/`tn` through `isValidTflStationName()` (`TICK-P13-05`) once TfL data loads (never store or render spoofed strings).
  - Preserve `fromTflName`/`toTflName` when restoring recent searches (`TICK-P13-04` companion fix in `app.js:704-720`).
  - Dynamic sidebar station count (replace hard-coded `"659 stations"` string in `app.js:363`!).
  - Lazy-load `cross-corridor.js`, `nearby-stations.js`, `walk-barriers.js`, and `pathfinder.js` on demand via dynamic `import()` (zero boot budget growth!).
- `public/js/view-calculator.js` & `public/index.html` (`#view-calculator` section & sidebar count only):
  - **Search-first hero:** wire unified `station-picker.js` (`TICK-P13-09`), deleting the duplicated inline picker code. Add subtle `From ⇄ To` swap rotation (`160 ms`, reduced-motion safe).
  - **Collapsed-by-default options on mobile** showing single summary row (`Adult · Off-Peak · 1 day · Walk 10 min`). One primary `Compare fares` CTA on landing; demote/auto-update once searched so verdict stays above the fold.
  - **Max walk time control:** `.segmented` presets **`0 | 5 | 10 | 15 | 20 min`** (default `10`, no sliders!), linked with **Step-free & slower pace** toggle (`80 -> 50 m/min`, warning when candidate step-free status is missing/unknown).
  - **Verdict biggest & honest provenance:** `#calc-kpis` verdict sits ABOVE `season-callout` (move Season below verdict/splits unless `cheaperThanDaily && days >= 2`). Show **1 calm provenance pill**: `Verified fare`, `Zone estimate`, or `Check contactless`.
  - **Compact 2–3 option comparison cards** (collapse identical cards into ONE!): **Fastest** | **Cheapest** | **With walk**, using shared `routeStripHtml()` from `line-colours.js` (NR neutral, no roundels).
  - **Smart walking suggestion card** (only worthwhile savings `>= £0.50` & `>= £5/hr`, hidden at `0 min`): e.g. `"Walk 8 min to save £1.40"` · `"£10.50/hr Convenience Cost"` + 2-word outline button **`Use station`** + quick **`Undo`** link! Minor savings stay inside collapsed `"Nearby stations checked"` `<details>`.
  - **Non-swallowing stacked notices:** replace `if/else if` chain (`:463-492`) so `singleLegWarning` is NEVER hidden by a walking tip; preserve `walkingEgg` dry British charm.
  - **Security & hygiene:** escape `res.input.daysLabel` (`:509`) and `Number.isFinite`-guard + escape all numbers (`:480-485`); route all external links (`:426,693`) through `buildSafeExternalUrl()` with `rel="noopener noreferrer"`; replace inline `style=""` (`:593,604,683`) and duplicated desktop/mobile table markup with one responsive card-table.
  - Plain-English copy (no `NLC`, `CCST`, `NRCoT`, `TOC`, `LU`, `RC`, or `PAYG Cap` in primary prose — move refs into collapsed `"Rules & sources"` `<details>`).
- `public/js/calc-context-links.js`: elevate contextual links cleanly and align state handoff (`from`, `to`, `window`, `rc`, `w`).
- `public/styles/br.css`: option cards, provenance pills, Undo link, and single responsive card-table styles using tokens only (`light-dark()`, `>= 44×44 px` coarse targets, zero sideways scroll from `320 px`).
- `tests/calculator-ux.test.mjs` (new): verify poisoned `localStorage` rejection, spoofed `fn`/`tn` stripping, `w` clamping, `buildSafeExternalUrl` link guard, `daysLabel` XSS escaping, `singleLegWarning` + walk tip coexistence, and Undo state restoration.

### Out-of-Scope (Explicit Non-Goals)
- Editing `#view-cross-london`, `#view-zones`, or `#planner-split-crs` in `public/index.html` (`TICK-P13-12`).
- Editing `public/js/view-cross-london.js`, `view-secondary.js`, or `view-planner.js` (`TICK-P13-11`).
- Editing `public/sw.js` or `scripts/check-site.mjs` (`TICK-P13-12` / `TICK-P13-14`).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime deps; strict `script-src 'self'` CSP; **boot budget `<= 30 req / <= 220 KB gz`** (all new engines stay dynamic `import()`ed).
- No `navigator.geolocation`, no Leaflet/map embeds, no sliders for walk time, no toast spam.
- Strict `docs/design-rules.md` compliance: max 1 `.btn.primary` per panel, 2-word verb labels, tokens only, zero inline `style=""`, `aria-live="polite"` on recalculation/swap/Undo.

---

## 5. Acceptance Criteria
- [ ] **5-second commuter flow (360–412 px):** pick `Stratford -> Canary Wharf` in `<= 3` taps, see verdict + provenance pill above the fold, zero `MISMATCH` dead-end on cross-corridor journeys.
- [ ] Max walk presets (`0/5/10/15/20`) persist in `localStorage`, sync clamped URL param `w`, hide walk suggestions at `0`, keep minor savings out of the verdict, and offer `Undo` after `Use station`.
- [ ] Poisoned `localStorage` (HTML in `daysLabel`), spoofed `fn`/`tn` (`100 KB` / phishing string), and non-allowlisted external URLs are safely rejected/escaped.
- [ ] `singleLegWarning` renders even when a walking tip is active; zero inline `style=""` left in `view-calculator.js`; zero duplicate picker code.
- [ ] `node --test tests/calculator-ux.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/calculator-ux.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
