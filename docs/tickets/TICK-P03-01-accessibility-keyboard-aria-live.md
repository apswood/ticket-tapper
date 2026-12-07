# Ticket TICK-P03-01: Remediate Accessibility Gaps (ARIA Disclosures, Chart Scrubbing Live Readout & Drawer Focus Trap)

## Metadata
- **Ticket ID:** `TICK-P03-01`
- **Priority:** `P2`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M3, Phase 3 — Task 3.1)
- **Phase:** `Phase 3`
- **Milestone:** `M3 — Accessibility, UX Polish & Verification Automation`
- **Stream Classification:** `Concurrent (Stream E — Accessibility)`
- **Target Branch:** `fix/m3-phase3-accessibility-keyboard-aria`

## 1. Context & Objectives
The UI/Accessibility audit (#5) found six concrete WCAG 2.1 AA / ARIA 1.2 defects across interactive controls, charts, and mobile navigation:
1. **Invalid ARIA on expandable strategy rows/cards** (`public/js/app.js:940-943, 973, 983`): Desktop `<tr>` elements carry `tabindex="0"` and `aria-expanded` without an interactive role or native `<button>`, and mobile strategy cards apply `role="button"` to the entire multi-line card container, flattening child semantics.
2. **Unlabelled search inputs** (`public/index.html:534, 749`): `#fares-search` and `#zones-search` rely only on `placeholder`, lacking a `<label>` or `aria-label`.
3. **Silent keyboard scrubbing in SVG charts** (`public/js/charts.js:77, 153-164, 398, 462`): Chart SVGs advertise `"Use Left and Right arrow keys to inspect points/bars"` in `aria-label`, but `.chart-tip` is `aria-hidden="true"` and arrow-key scrubbing never announces the focused datum via a live region.
4. **Incomplete mobile drawer focus trap** (`public/js/app.js:1572-1588`): Opening `#app-sidebar` sets `canvas.inert = true`, but sibling `header.mobile-bar` remains focusable behind the backdrop so Tab escapes the drawer.
5. **Disconnected `<label>` in station search mode** (`public/index.html:176-179, 203-206`, `public/js/app.js:1419`): `<label for="in-from">` / `<label for="in-to">` stay bound to the hidden `<select>` when `<input id="search-from">` / `<input id="search-to">` are visible.
6. **Missing `Home`/`End` keys in draggable segmented controls** (`public/js/app.js:1707-1719`): `initDraggableSegmented` only handles `ArrowLeft`/`ArrowRight`, unlike `initSegmentedKeyboard` (`:1724-1742`).

Objectives:
- Bring keyboard navigation, ARIA semantics, form labelling, and screen-reader announcements across all views and SVG charts to full WCAG 2.1 AA compliance.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P02-01`
- **Blocks:** `TICK-P03-04`
- **Concurrency Compatibility:** Runs in Wave 3.1 in parallel with `TICK-P03-02` (search/anomalies UX) and `TICK-P03-03` (SW update banner). Strict write ownership: `public/js/charts.js`, accessibility attributes in `public/index.html` (lines 176–206, 534, 749), strategy disclosure button markup in the modularised calculator view, and keyboard/drawer focus helpers in `public/js/ui-utils.js` / `public/js/app.js`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- Replace `tabindex="0"` / `aria-expanded` on `<tr>` and `role="button"` on `.strategy-card` with a native `<button type="button" class="strategy-toggle" aria-expanded="..." aria-controls="...">` inside each strategy header (while preserving click-anywhere-on-row convenience when not selecting text).
- Add explicit `aria-label` (or visually hidden `<label>`) to `#fares-search` (`public/index.html:534`) and `#zones-search` (`public/index.html:749`).
- Enhance `public/js/charts.js` so keyboard-scrubbing (`showAt` while `kbActive === true`) updates an `aria-live="polite"` visually hidden readout node (or invokes an optional `onAnnounce` callback wired to `#sr-status`) with the current point/bar label and formatted values.
- In `toggleMobileNav(open)`, toggle `inert` on `header.mobile-bar` as well as `.canvas` so keyboard focus stays trapped inside `#app-sidebar` while open.
- Dynamically update `<label for="in-from">` / `<label for="in-to">` to `search-from` / `search-to` when station search mode opens (and restore on close).
- Add `Home` and `End` key support (and `document.activeElement`-aware navigation) to `initDraggableSegmented`.

### Out-of-Scope
- Automated Playwright/axe accessibility assertions (covered by `TICK-P03-04`).
- Search form `<form>` conversion or new chart interactions (covered by `TICK-P03-02`).

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- No inline event handlers or unsafe DOM injection (`docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`).
- Must preserve reduced-motion (`prefers-reduced-motion: reduce`) and 44px touch target rules (`@media (pointer: coarse)`).

## 5. Acceptance Criteria
1. Every expandable strategy row (desktop) and card (mobile) exposes a native `<button type="button" aria-expanded="true|false">` with valid ARIA hierarchy (zero `aria-expanded` on `<tr>` or `role="button"` wrapping entire cards).
2. `#fares-search` and `#zones-search` have programmatically associated accessible names.
3. Focusing any `charts.js` bar or line SVG and pressing `ArrowLeft`/`ArrowRight`/`Home`/`End` populates a polite live region with the active label and value(s).
4. Opening the mobile drawer marks both `.canvas` and `header.mobile-bar` `inert`, keeping Tab focus strictly within `#app-sidebar` until closed via `Escape` or `#menu-close`.
5. Clicking the visible "From" or "To" `<label>` focuses `#search-from` / `#search-to` when search mode is active, and `#in-from` / `#in-to` otherwise.
6. Pressing `Home` / `End` on `#in-days`, `#in-type`, and `#chart-mode-toggle` jumps to the first/last option.
7. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
Manual keyboard & screen-reader check:
1. Tab through `#view-calculator`, `#view-fares`, `#view-zones`, and the mobile drawer at `390px` width using keyboard only.
2. Focus a chart SVG, press ArrowRight/ArrowLeft, and verify `#sr-status` (or chart live region) text updates on each step.
