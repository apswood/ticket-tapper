# Ticket TICK-P11-07: Polish phase 2

## Metadata
- **Ticket ID:** `TICK-P11-07`
- **Priority:** `P4`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md)
- **Phase:** Phase 11 (UI polish and design system)
- **Milestone:** Milestone M11 (UI polish)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m11-polish-phase2`
- **Status:** Done. Shipped in 2.10.0 (PR #16, `ed5303d`, 17 Dec 2026)

---

## 1. Context & Objectives
Audit items deferred on 11 Dec 2026, to do after phase 1 (`TICK-P11-02` to `TICK-P11-06`).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P11-02`, `TICK-P11-03`, `TICK-P11-04`, `TICK-P11-05`, `TICK-P11-06`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- **P5** Trim the heading font to the characters the site uses (46 KB today).
- **P6** Instant repeat visits: the service worker serves the page shell from cache first and refreshes in the background.
- **U7** Cross-London: draw each route as a small line strip with coloured stops; colours should match the lines they represent.
- **U13** Why this price?: use the main site's sidebar and top bar; cut the coverage note to one line.
- **D1** One type-ahead station search used everywhere.
- **D6** Friendlier empty and error states, each with a short line and a Retry button.

### Out-of-Scope (Explicit Non-Goals)
- Anything in phase 1.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Follows `docs/design-rules.md`: tokens only, reduced-motion fallbacks, no sideways page scroll from 320 to 1440 px.

---

## 5. Acceptance Criteria
- [x] Each item done or re-planned.
  - **P5** Heading font subset to the characters the site sets: 46 KB to 27 KB. `unicode-range` sends other characters to the fallback font. `scripts/subset-font.sh` rebuilds it from `fonts-src/`.
  - **P6** The calculator and explainer shells open from the service worker cache and refresh in the background. A fresh shell is kept only when every file it names is cached.
  - **U7** Cross-London cards open with a line strip in TfL line colours; leg cards carry the same colour edge.
  - **U13** Why this price? uses the main sidebar, mobile bar and drawer; the coverage note is one line with the list behind a toggle.
  - **D1** `station-picker.js` adds the same type-ahead search to every station dropdown.
  - **D6** `emptyStateHtml()` and `errorStateHtml()` replace hand-made empty states; load failures offer Retry.
- [x] `npm test`, `npm run check` and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
```
