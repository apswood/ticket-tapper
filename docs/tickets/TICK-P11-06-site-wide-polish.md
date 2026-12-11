# Ticket TICK-P11-06: Site-wide polish: toolbar icons, page fades, placeholders and light theme

## Metadata
- **Ticket ID:** `TICK-P11-06`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md); [P11 polish ideas](https://claude.ai/artifact/NbzmJ9xA5JCAS9rJYbFvoH) (Andrew's picks, 11 Dec 2026)
- **Phase:** Phase 11 (UI polish and design system)
- **Milestone:** Milestone M11 (UI polish)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m11-polish-phase1`
- **Status:** In review (11 Dec 2026). Ships in 2.9.0 from `feat/m11-polish-phase1`

---

## 1. Context & Objectives
Andrew's picks from the site-wide audit of 11 Dec 2026.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P11-01`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- **D2** Icons on toolbar buttons (swap, refresh, expand, sound, copy), with text kept for screen readers.
- **D3** Smooth fades between pages using the View Transitions API, instant where unsupported or with reduced motion.
- **D4** Shimmering placeholders in place of plain "Loading…" text.
- **D5** Light theme: clearer panel edges and depth, and an AA contrast check on faint text.
- Design rules updated for icons, transitions and placeholders.

### Out-of-Scope (Explicit Non-Goals)
- Type-ahead station search (D1) and error states (D6): `TICK-P11-07`.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Follows `docs/design-rules.md`: tokens only, reduced-motion fallbacks, no sideways page scroll from 320 to 1440 px.

---

## 5. Acceptance Criteria
- [x] Light theme panels read as separate from the page; faint text passes AA.
- [x] Page fades respect `prefers-reduced-motion`.
- [x] `npm test`, `npm run check` and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
```
