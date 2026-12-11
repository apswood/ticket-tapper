# Ticket TICK-P11-03: Departure board sound that matches what you see

## Metadata
- **Ticket ID:** `TICK-P11-03`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md); [P11 polish ideas](https://claude.ai/artifact/NbzmJ9xA5JCAS9rJYbFvoH) (Andrew's picks, 11 Dec 2026)
- **Phase:** Phase 11 (UI polish and design system)
- **Milestone:** Milestone M11 (UI polish)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m11-polish-phase1`
- **Status:** In review (11 Dec 2026). Ships in 2.9.0 from `feat/m11-polish-phase1`

---

## 1. Context & Objectives
The Solari era played the same burst of 6 clicks on every page turn, whatever text changed. Every other era played one 3-note chime every 12 seconds. There was no shared volume, no start sound, and Sound on was forgotten between visits.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P11-01`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- New `public/js/nf-sound.js`: one audio graph with a master volume and limiter (**S5**), synthesised in the browser (no audio files).
- **S1** Solari: a clack for each tile flip, scheduled from the same timings as the animation, with a firmer clack as each letter settles; flips close together are grouped so a full page never overloads.
- **S2** Start ping: switch click, then a bell-like ping, when sound is turned on or the board opens with sound on.
- **S3** Page-turn sound per era: Slats wooden clack, Lightboxes relay click with a flicker of hum, CRT soft blip, Dot-matrix quiet relay tick, Modern a gentler chime.
- **S4** A two-tone station ding-dong when the next train to go changes or turns to Due.
- **S6** Sound on/off is remembered; audio starts on the first tap after load, as browsers require.
- **S7** CRT backlit sign: switching it on plays fluorescent-tube start-up, a rapid run of metallic ticks and a faint crackle, then a hum, timed with the sign's switch-on effect (Andrew's addition).

### Out-of-Scope (Explicit Non-Goals)
- Recorded audio samples.
- Sound on the main site outside the board.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Follows `docs/design-rules.md`: tokens only, reduced-motion fallbacks, no sideways page scroll from 320 to 1440 px.

---

## 5. Acceptance Criteria
- [x] On Solari, a short word sounds short and a full page ripples; nothing distorts.
- [x] Each era has its own page-turn sound; the CRT sign switch-on sound matches its flicker.
- [x] Unit tests cover flip grouping and the remembered setting.
- [x] `npm test`, `npm run check` and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
```
