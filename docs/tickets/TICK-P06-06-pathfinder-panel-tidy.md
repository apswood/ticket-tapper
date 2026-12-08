# Ticket TICK-P06-06: Tidy the "Shortest time vs cheapest path" panel

## Metadata
- **Ticket ID:** `TICK-P06-06`
- **Priority:** `P3` (UX polish)
- **Reference:** Follow-up to [TICK-P06-05](./TICK-P06-05-cross-london-dijkstra-pathfinder.md)
- **Status:** Done locally (8 Dec 2026), not pushed

## Objectives (requested by Andrew, 8 Dec 2026)
1. Quick-pick chips are driven by the user's own history instead of four hard-coded routes: recent cross-London searches (localStorage `ticket-tapper-pathfinder-recent:v1`, newest first, max 4) then saved calculator routes whose both ends are on the London graph. The chip row is hidden when there are none.
2. Remove the subtitle "Multi-objective Dijkstra comparing Zone 1 direct routes vs Zone 1-avoiding Overground orbital links."
3. When one route is both fastest and cheapest, the single card spans the full panel width (figures and callouts left, legs right on wide screens) so there is no dead space beside or below the Railcard dropdown.

## Deliverables
- `public/index.html` (pathfinder section only), `public/styles/planner.css`, `public/js/view-cross-london.js` (`buildQuickPicks`, `pushRecentSearch`).
- Test in `tests/pathfinder.test.mjs`.

## Follow-ups
- Visual check at desktop/tablet/mobile widths was not possible in the build VM (no browser); confirm on the tablet.
