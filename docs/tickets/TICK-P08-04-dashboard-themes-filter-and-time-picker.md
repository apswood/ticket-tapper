# Ticket TICK-P08-04: Live departures dashboard themes (Classic split-flap / Modern dot-matrix), filter handoff, and inline time picker

## Metadata
- **Ticket ID:** `TICK-P08-04`
- **Priority:** `P3` (Feature polish & UX consistency for the Next fastest live departures dashboard)
- **Task Plan / Design Reference:** Follow-up to [TICK-P08-01](./TICK-P08-01-next-fastest-live-dashboard-mode.md) (full-screen live departures dashboard) / [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md) (attribution)
- **Phase:** Phase 8 (Planner UX & Live Boards)
- **Milestone:** Milestone M8 (Planner UX & Live Boards)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m8-phase8-dashboard-themes-filter-time`
- **Status:** Open

---

## 1. Context & Objectives
The full-screen **Next fastest** live departures dashboard (`#nf-dashboard` in `public/js/nf-dashboard.js`) currently renders a single visual style, duplicates the `Live now | Choose time` selector inside its own toolbar instead of following the main page selection, and ignores the destination filter active before entering full screen. Meanwhile, on the main planner page, revealing the `Choose time` picker (`#planner-time-field`) can wrap onto a new line, and the **Live dashboard** button should sit to the left of the **Refresh** button.

This ticket delivers three focused upgrades:

1. **Board Theme Option (`Modern` / `Classic`)**:
   - Present a **Theme** segmented toggle in `#nfd-toolbar` (persisted in `localStorage`):
     - **`Modern`** (default): UK station dot-matrix departure board style (black bezel frame, white column headers, amber `#ffb000` LED rows on `#1c160d` bands behind a 3px radial dot-matrix mask, `container-type: inline-size` fluid sizing, scrolling `Calling at:` sub-line, `Page n of N` + live UK clock footer).
     - **`Classic`**: Toggles the Solari **split-flap** display mode (`.board-dm.is-flap` character tiles `.sf-wrap` / `.sf-ch` with horizontal split line, staggered `rotateX` flip keyframe `sf-tick`, and `prefers-reduced-motion: reduce` static fallback). Only cells whose text actually changes on a page turn or 60 s refresh should flap, avoiding distracting full-board re-flapping.
   - Both themes preserve real Darwin `std` departure times in column 1 (`--dm-cols: 3.3em minmax(0, 1fr) 2.4em 5.4em`), status wording (`On time`, `Exp HH:MM`, `Delayed`, `Cancelled`), and the RDM Open Licence attribution below the board frame.

2. **Follow Main-Page Selection & Filter (Remove Duplicate Dashboard Source Controls)**:
   - Remove the `Live now | Choose time` segmented control and `#nfd-time` input from `#nfd-toolbar` — the dashboard does not need its own time/source picker.
   - Instead, opening the dashboard inherits whatever is already selected on the main page: origins, `Live now` vs `Choose time` (and the chosen time), and the active destination filter.
   - Show a compact indicator in the dashboard header/sub-bar when a filter is active (e.g. `Filtered: "Watford"`), and keep that filter applied across 60 s live refreshes.

3. **Main-Page Control Placement & Inline `Choose time` Picker**:
   - Move the **Live dashboard** trigger button so it sits **to the left of the Refresh button** on the main page.
   - On the main page, selecting **Choose time** must **not** cause a line wrap / new line: the time picker (`#planner-depart-time`) must appear **to the left of** the `Live now | Choose time` button group on the same horizontal row.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P08-01`
- **Blocks (Downstream tickets waiting on this):**
  - None
- **Concurrency Compatibility:**
  - Can run concurrently with: Phase 9 (`TICK-P09-*`) fare/miner work
  - Cannot run concurrently with: tickets editing `public/js/nf-dashboard.js`, `public/js/view-planner.js`, `public/styles/planner.css`, or `#nf-dashboard` in `public/index.html`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/board-display.js` (new, pure ESM, or helpers in `public/js/nf-dashboard.js`):
  - Split-flap engine (`flapTo`, `clearFlapTimers`, `renderStatic`) with `aria-label` preservation, `aria-hidden="true"` on `.sf-wrap`, and `prefers-reduced-motion: reduce` fallback.
  - Sub-line overflow measurement helper (`syncSubScroll`) for smooth/stepped `Calling at:` marquee scrolling.
- `public/js/nf-dashboard.js`:
  - Theme state (`modern` | `classic`), persisted in `localStorage`, wired to the Theme toggle in `#nfd-toolbar`.
  - Cell-diffing in `Classic` mode so only changed cells flap on 60 s refreshes, and `clearFlapTimers()` on page turn or dashboard close.
  - Accept and apply the active destination filter from `nfState` on open and on every `update()` call.
- `public/js/view-planner.js`:
  - Pass the current Next fastest filter query into `nfState.dashboard.update(...)` and `open(...)`.
- `public/index.html`:
  - Remove `.nfd-source` (`Live now | Choose time`) and `#nfd-time` from `#nfd-toolbar`, and add the `Modern | Classic` theme segmented control in `#nfd-toolbar`.
  - Place the **Live dashboard** button to the left of the **Refresh** button on the main planner page.
  - Position `#planner-time-field` / `#planner-depart-time` to the left of the `Live now | Choose time` segmented control so revealing it stays inline without wrapping.
- `public/styles/planner.css`:
  - Modern UK station dot-matrix board styles (`.board-dm`, `.dm-head`, `.dm-screen`, `.dm-matrix::after`, `.dm-row`, `.dm-sub` / `.dm-subtx` marquee, `.dm-foot`).
  - Classic Solari split-flap tile styles (`.board-dm.is-flap .sf-wrap`, `.sf-ch`, `.sf-sp`, `.sf-flip`, `@keyframes sf-tick`).
  - Toolbar layout rules ensuring `#nfd-time` appearing to the left of `.nfd-source` does not wrap `#nfd-toolbar` onto a new line.
- `public/sw.js`:
  - Precache `public/js/board-display.js` (if added as a separate module) and bump `CACHE_NAME`.
- `tests/nf-dashboard.test.mjs`:
  - Unit tests covering theme state/helpers, filtered row handoff, and split-flap reduced-motion / static rendering behavior.

### Out-of-Scope (Explicit Non-Goals)
- Web Audio concourse chimes or mechanical flap sound effects (keep the board silent by default unless explicitly requested in a future ticket).
- Changes to `/api/departures` worker caching or Darwin LDBWS normalization.
- Operator-specific logos or proprietary typefaces.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, strict `script-src 'self'` CSP (no inline scripts or dynamically injected `<style>` tags; all CSS lives in `public/styles/planner.css`), `escapeHtml()` on every rendered string.
- National Rail / Rail Delivery Group attribution and the "as is" notice must remain visible below the board frame in both `Modern` and `Classic` themes ([ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)).
- `prefers-reduced-motion: reduce` must disable split-flap `rotateX` animations (rendering static text immediately) and switch scrolling sub-lines to stepped transitions.

---

## 5. Acceptance Criteria
- [ ] `#nfd-toolbar` includes a **Theme** segmented control with **Modern** (dot-matrix, default) and **Classic** (split-flap) options, persisted across sessions, and no duplicate `Live now | Choose time` picker.
- [ ] **Modern** renders the UK station dot-matrix board style (black frame, white column headers, amber LED rows on banded glass with 3px dot-matrix overlay, fluid `cqi` sizing, `Page n of N` + live UK clock footer).
- [ ] **Classic** renders Solari split-flap character tiles with staggered `rotateX` flip animations on page turns and changed cells only, and falls back to static text under `prefers-reduced-motion: reduce`.
- [ ] Entering the full-screen dashboard inherits the main page's active selection (origins, `Live now` vs `Choose time` + time, and destination filter) and preserves the filter across 60 s live refreshes.
- [ ] On the main page, the **Live dashboard** button sits to the left of the **Refresh** button, and selecting **Choose time** reveals the time picker to the left of the `Choose time` button without wrapping onto a new line.
- [ ] RDM Open Licence attribution and `generatedAt` freshness indicator remain visible in both themes.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Commands
```powershell
npm test
npm run check
npm run build
npm run check:dist
```
