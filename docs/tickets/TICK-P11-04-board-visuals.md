# Ticket TICK-P11-04: Departure board: folding split-flaps, TV mode and shortcuts

## Metadata
- **Ticket ID:** `TICK-P11-04`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md)
- **Phase:** Phase 11 (UI polish and design system)
- **Milestone:** Milestone M11 (UI polish)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m11-polish-phase1`
- **Status:** In review (11 Dec 2026). Ships in 2.9.0 from `feat/m11-polish-phase1`

---

## 1. Context & Objectives
Solari tiles swapped letters with a quick tick animation rather than folding like real split-flaps. The board had keyboard shortcuts that nothing listed, and no layout tuned for a sideways phone or a wall screen.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P11-01`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- **U5** Solari tiles fold: the top half drops over the bottom half on each step, with a reduced-motion fallback.
- **U5b** Solari word and number modules: status, arrival hour and minute, journey time and countdown each flip as one wide flap (like the ON TIME or AM/PM units on real boards), with a broader clack. Fewer DOM writes than one tile per letter.
- **U5c** Text that wrapped and broke row spacing stays on one line: journeys over an hour read "7h 09", and the next-to-go details shorten with an ellipsis so the countdown keeps its place.
- **U5d** Slats next-to-go panel is drawn as a framed slate chalkboard.
- **U6** TV mode: in landscape on small screens or full screen, bigger rows and the toolbar hidden until a tap or mouse move.
- **D7** A shortcuts panel on the `?` key (and a toolbar button) listing the board's keys.

### Out-of-Scope (Explicit Non-Goals)
- New eras or board data changes.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Follows `docs/design-rules.md`: tokens only, reduced-motion fallbacks, no sideways page scroll from 320 to 1440 px.

---

## 5. Acceptance Criteria
- [x] Tiles fold in Solari; reduced motion shows letters without movement.
- [x] Word and number modules flip as one unit; reduced motion shows them without movement.
- [x] No Arrives or Due text wraps at 412 or 1440 px in any era.
- [x] `?` opens and Esc closes the shortcuts panel; focus is trapped while open.
- [x] `npm test`, `npm run check` and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
```
