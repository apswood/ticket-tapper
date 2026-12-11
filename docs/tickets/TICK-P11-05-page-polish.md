# Ticket TICK-P11-05: Page polish: calculator, Next train, anomalies, fares, stations and zones

## Metadata
- **Ticket ID:** `TICK-P11-05`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md); [P11 polish ideas](https://claude.ai/artifact/NbzmJ9xA5JCAS9rJYbFvoH) (Andrew's picks, 11 Dec 2026)
- **Phase:** Phase 11 (UI polish and design system)
- **Milestone:** Milestone M11 (UI polish)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m11-polish-phase1`
- **Status:** In review (11 Dec 2026). Ships in 2.9.0 from `feat/m11-polish-phase1`

---

## 1. Context & Objectives
Andrew's picks from the page-by-page audit of 11 Dec 2026.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P11-01`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- **U1** Calculator: a summary strip at the top of the results with jump links (Best fare, Season, Split tickets, Breakdown).
- **U2** Calculator: the last 5 searches as chips under the form.
- **U3** Next train: "Updated 20 s ago" beside Refresh, with auto-refresh every minute while live.
- **U4** Next train: shimmering placeholder rows while trains load.
- **U8** Fare anomalies: heading "Fare anomalies", with a subtitle that follows the tab.
- **U9** Fare anomalies: a short bar beside each saving.
- **U10** Fares database: Railcard notes folded into a Details line per row; filter bar and table head stay in view.
- **U11** Stations: the cap chart's bars are clear in dark mode.
- **U12** Stations and TfL zones: card layout on phones, like the anomalies.

### Out-of-Scope (Explicit Non-Goals)
- Cross-London line strips (U7) and Why this price? navigation (U13): `TICK-P11-07`.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Follows `docs/design-rules.md`: tokens only, reduced-motion fallbacks, no sideways page scroll from 320 to 1440 px.

---

## 5. Acceptance Criteria
- [x] No table is cut off at 412 px on Stations or TfL zones.
- [x] Before and after screenshots at 412 and 1440 px in the PR.
- [x] `npm test`, `npm run check` and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
```
