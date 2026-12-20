# Ticket TICK-P06-06: Tidy the "Shortest time vs cheapest path" panel

## Metadata
- **Ticket ID:** `TICK-P06-06`
- **Priority:** `P3` (UX polish)
- **Task Plan / Design Reference:** Follow-up to [TICK-P06-05](./TICK-P06-05-cross-london-dijkstra-pathfinder.md) (requested by Andrew, 8 Dec 2026)
- **Phase:** Phase 6 (Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding)
- **Milestone:** Milestone M6 (Live Rail Data, Multi-Terminus Planner & Cross-London Pathfinding)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m6-phase6-pathfinder-panel-tidy`
- **Status:** Done (merged to `main`; manual tablet visual spot-check remains)

---

## 1. Context & Objectives
1. Quick-pick chips are driven by the user's own history instead of four hard-coded routes: recent cross-London searches (localStorage `ticket-tapper-pathfinder-recent:v1`, newest first, max 4) then saved calculator routes whose both ends are on the London graph. The chip row is hidden when there are none.
2. Remove the subtitle "Multi-objective Dijkstra comparing Zone 1 direct routes vs Zone 1-avoiding Overground orbital links."
3. When one route is both fastest and cheapest, the single card spans the full panel width (figures and callouts left, legs right on wide screens) so there is no dead space beside or below the Railcard dropdown.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P06-05`
- **Blocks (Downstream tickets waiting on this):**
  - None
- **Concurrency Compatibility:**
  - Cannot run concurrently with: tickets editing the pathfinder section of `public/index.html` or `public/js/view-cross-london.js`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/index.html` (pathfinder section only), `public/styles/planner.css`, `public/js/view-cross-london.js` (`buildQuickPicks`, `pushRecentSearch`).
- Test in `tests/pathfinder.test.mjs`.

### Out-of-Scope (Explicit Non-Goals)
- Changes to the pathfinder algorithm or fares.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies; `escapeHtml()` on rendered strings.

---

## 5. Acceptance Criteria
- [x] Quick-pick chips come from recent searches then saved routes, and hide when empty.
- [x] The Dijkstra subtitle is removed.
- [x] A route that is both fastest and cheapest spans the full panel width.
- [ ] Visual check at desktop, tablet and mobile widths (the build VM had no browser): confirm on the tablet.

---

## 6. Verification Method & Commands
```bash
node --test tests/pathfinder.test.mjs
npm test
npm run check
```
