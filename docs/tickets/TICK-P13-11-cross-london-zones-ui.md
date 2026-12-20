# Ticket TICK-P13-11: Cross-London, Zones and Planner JS polish with plain-English copy

## Metadata
- **Ticket ID:** `TICK-P13-11`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md), [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0004](../adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m13-cross-london-zones-ui`

---

## 1. Context & Objectives
`view-cross-london.js`, `view-secondary.js`, and `view-planner.js` duplicate `escapeHtml()`, leak raw railway jargon (`(${r.nlcA})`, `OSI`, `Same NLC`, `Magnetic & PAYG`, `Fast TOC`), use inline `style=""` attributes (`view-secondary.js:90-139,292-297`), interpolate numeric values without `Number.isFinite` / escaping (`view-planner.js:661,691,711`), restrict Cross-London railcards to 5 entries, keep a separate unvalidated `localStorage` recent list, and miss the upgraded Zone 1–6 pathfinder options (`maxWalkMin`, `ticketMedia`, route dedup, Thameslink/DLR/Tram).

Modernise these three JS view controllers cleanly in parallel with `TICK-P13-10` (zero file overlap — HTML markup updates happen in `TICK-P13-12`).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-04`
  - `TICK-P13-06`
  - `TICK-P13-09`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-12`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/view-cross-london.js`:
  - Delete duplicated `escapeHtml()` and import shared `escapeHtml()` from `public/js/ui-utils.js`.
  - Reuse shared `routeStripHtml()` from `public/js/line-colours.js` (delete private copy at `:196`).
  - Pass `maxWalkMin` (clamped `0..30`), `ticketMedia` (`contactless | oyster | paper`), and full `RAILCARDS` list (via `pathfinder.js` normalizer) into `findCrossLondonRoutes()`.
  - Collapse duplicate cards when Fastest == Cheapest (never render identical cards twice!).
  - Replace raw `(${r.nlcA})` / `OSI` jargon in main cards with plain English (*"Change stations outside the barriers (up to X min)"*, keeping technical NLC/OSI codes inside collapsed footnotes).
  - Validate `localStorage` recents (`RECENT_STORAGE_KEY`, `SAVED_ROUTES_KEY`) with node-ID allowlist + array cap `<= 12`.
- `public/js/view-secondary.js`:
  - Remove all inline `style=""` attributes (`:90-139,292-297`), using tokenised CSS classes.
  - Display station `qualifier`, Zone pill, CRS tag (where NR), `stepFree` indicator, and updated `nearestTube`/`nearestRail` hint across Zones 1–6 (using real dataset counts, never hard-coded `"659"` or `"73"`!).
  - Support setting `From`/`To` directly into Calculator preserving `fromTflName`/`toTflName` and exact station ID for duplicate hubs.
- `public/js/view-planner.js`:
  - Delete duplicated `escapeHtml()` (`:217-224`) and import shared `escapeHtml()` from `ui-utils.js`.
  - Guard and escape numeric interpolations (`walkMinutes`, `totalDoorToDoorMins`, `journeyMinutes` at `:661,691,711`) with `Number.isFinite()`.
  - Handle split-stop picker `<select>` change events seamlessly once `TICK-P13-12` upgrades `#planner-split-crs` in HTML (keep backward-compatible with text input until `TICK-P13-12` lands).
- `public/styles/planner.css`: tokenised styles for collapsed single-card pathfinder state, plain-English interchange disclosures, and secondary table utility classes (replacing removed inline styles; zero hard-coded colours!).
- `tests/cross-london-ui.test.mjs` (new): test duplicate-card collapsing, plain-English copy (no raw `NLC` in primary card), `maxWalkMin` & `ticketMedia` pass-through, poisoned `localStorage` recents rejection, and `view-secondary.js` duplicate `From`/`To` handoff preserving `qualifier` & `fromTflName`.

### Out-of-Scope (Explicit Non-Goals)
- Editing `public/index.html` (`TICK-P13-10` owns `#view-calculator`, `TICK-P13-12` owns `#view-cross-london` / `#view-zones` / `#planner-split-crs`).
- Editing `public/js/view-calculator.js`, `public/js/app.js`, or `public/sw.js`.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime deps; strict CSP; tokens only (`docs/design-rules.md`).
- Single shared `escapeHtml()` (all 5 chars escaped).
- No operator logos, TfL roundels, or inline `style=""` attributes.
- Plain-English copy (`docs/design-rules.md` §9): technical refs strictly inside footnotes/`<details>`.

---

## 5. Acceptance Criteria
- [ ] Zero duplicated `escapeHtml()` or `routeStripHtml()` left in `view-cross-london.js` / `view-planner.js`.
- [ ] Zero inline `style=""` attributes left in `view-secondary.js`; zero raw `NLC` codes in primary Cross-London cards.
- [ ] Identical Fastest/Cheapest paths render ONE card; `maxWalkMin` and `ticketMedia` flow cleanly to `pathfinder.js`.
- [ ] Zones view displays dynamic counts, qualifiers, and step-free flags across all Zone 1–6 stations.
- [ ] `node --test tests/cross-london-ui.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/cross-london-ui.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
