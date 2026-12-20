# Ticket TICK-P11-01: Declutter crowded pages and adopt design rules

## Metadata
- **Ticket ID:** `TICK-P11-01`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md)
- **Phase:** Phase 11 (UI polish and design system)
- **Milestone:** Milestone M11 (UI polish)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m11-ui-declutter`
- **Status:** Done. Merged in PR #12 (`ecd2de6`) and released as 2.8.0 on 11 Dec 2026

---

## 1. Context & Objectives
Several pages had become cluttered as routes and features were added (reported by Andrew, 11 Dec 2026, with screenshots):

1. **Station guide and Fare oddities headers.** The title and a very long intro were squeezed into a narrow left column, while the route filter (13 options) sat far right and ran off screen ("All 100" and "Thameslink" cut off), leaving a large empty area.
2. **Full-screen "Fastest train to every stop" board on phones (412 px).** The board was wider than the screen: era pills, the Effects / Sound / Full screen buttons, the next-to-go destination and the right-hand times were all cut off.
3. **"Fastest train to every stop" panel.** Eight quick-pick chips wrapped onto two lines on desktop and six lines on a phone, above the selected-station chips and two inputs, so the board started far down the page. The intro was three sentences.
4. **Fare oddities tab row** overflowed with no sign that more tabs existed.
5. A sweep of the other pages found the same pattern elsewhere: multi-sentence ledes (Next train & termini, Station guide), arrival times wrapping "18 / min" on phones, and a technical label ("Live Darwin LDBWS") in the UI.

Objective: fix these, and write down the rules that stop it happening again, so future work stays clean, modern and easy to use.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None (builds on v2.7.0, already on `main`)
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P11-02`
  - `TICK-P11-03`
  - `TICK-P11-04`
  - `TICK-P11-05`
  - `TICK-P11-06`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `docs/design-rules.md`: principles, tokens, type, layout, components, responsive, motion, copy and accessibility rules, and a PR review checklist.
- Page header: a `.segmented` filter inside `.title-row` moves to its own row under the title (`public/styles/app.css`).
- Scroll mode for every long pill or tab row: one line, hidden scrollbar, faded cut edge, selected option scrolled into view (`initScrollFades()`, `scrollFadeState()`, `revealInScroller()` in `public/js/ui-utils.js`; CSS in `app.css`).
- Full-screen board fits phones: overlay grid capped with `minmax(0, 1fr)`, smaller clock and title, era pills scroll, toolbar buttons share one row, long next-to-go destination truncates (`public/styles/planner.css`).
- Fastest-train panel: quick picks become one labelled scrolling row; intro cut to one sentence; arrival times never wrap; mobile columns widened (`public/index.html`, `planner.css`).
- Copy: one-sentence ledes for Next train & termini and Station guide (`index.html`, `public/js/view-secondary.js`); "Live Darwin LDBWS" badge renamed "Live departures" (`public/js/view-planner.js`).
- Round 2 (Andrew asked for more polish before merging, 11 Dec 2026):
  - Fare anomaly tables become labelled cards at 820 px and below instead of scrolling sideways (`initResponsiveTables()` / `labelTableCells()` in `ui-utils.js`, CSS in `app.css`).
  - Sidebar brand: the outdated route list (missing GWML, GEML, SEML, HS1) replaced with "UK rail fares, splits and TfL caps".
  - "Verify on BR Fares" is an outline button, so "Search fares" is the one primary action.
  - Why this price?: Explain and Clear sit on one row; the scope note uses a new neutral `.notice-banner.info` instead of the amber warning style.
  - Cross-London: Swap is a small centred button on phones, not a full-width bar.
  - Fares database rows use classes instead of inline styles; the notes column has a sensible width.
  - Going-to panel intro cut to one sentence; month stamp hidden in the phone top bar.
- Unit test for the fade state (`tests/ui-utils.test.mjs`); `sw.js` cache `v38`; `package.json` 2.8.0.

### Out-of-Scope (Explicit Non-Goals)
- Changing what any page calculates or shows.
- A restyle of the Fares database table or the calculator (no clutter found worth changing now).
- Light-theme colour changes.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Uses existing tokens only; no new colours.
- Reduced motion: reveal scrolling is instant under `prefers-reduced-motion: reduce`.
- Follows `docs/design-rules.md` (adopted by this ticket).

---

## 5. Acceptance Criteria
- [x] Station guide and Fare oddities: title and lede use the full width; route filter on its own row, fully visible at 1440 px.
- [x] At 412 px the full-screen board has no cut-off controls, destinations or times.
- [x] Quick picks take one line at every width.
- [x] Every long pill or tab row shows a fade where it is cut and keeps the selected option visible.
- [x] No page scrolls sideways at 412, 768 or 1440 px, light or dark.
- [x] Fare anomaly rows read as cards on tablets and phones.
- [x] Before and after screenshots at 412 and 1440 px attached to the PR.
- [x] `npm test`, `npm run check` and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
