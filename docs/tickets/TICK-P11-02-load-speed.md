# Ticket TICK-P11-02: Faster first load and repeat visits

## Metadata
- **Ticket ID:** `TICK-P11-02`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md); [P11 polish ideas](https://claude.ai/artifact/NbzmJ9xA5JCAS9rJYbFvoH) (Andrew's picks, 11 Dec 2026)
- **Phase:** Phase 11 (UI polish and design system)
- **Milestone:** Milestone M11 (UI polish)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m11-polish-phase1`
- **Status:** In progress (11 Dec 2026). Ships in 2.9.0 on `feat/m11-polish-phase1`

---

## 1. Context & Objectives
A cold load of the calculator on a throttled phone (1.6 Mbps, 150 ms latency, CPU 4x slower) took 36 requests and 259 KB, with first paint at 1.25 s and load at 3.3 s. Modules were found one level at a time, the calculator downloaded code for pages it doesn't show, and hashed files were re-checked on every visit.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P11-01`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- **P1** Hashed JS and CSS in `dist/` are cached for a year (`immutable`) via `_headers`; HTML and `sw.js` stay `max-age=0`.
- **P2** `build-dist.mjs` adds `<link rel="modulepreload">` for the boot module graph to each built HTML page.
- **P3** The planner and cross-London views load the first time their page is opened (warmed in idle time after first paint). `planner.css` stays eager because the calculator uses its context-link styles. The departure board was already lazy.
- **P4** `charts.js` loads only when a chart is about to be drawn.
- **P7** One import URL per module (no mixed `?v=` queries), so local runs don't load `data.js` several times.
- **P8** A load budget check in `scripts/check-site.mjs --dist` (boot requests and compressed bytes) so this can't quietly regress.

### Out-of-Scope (Explicit Non-Goals)
- Font subsetting (P5) and cache-first page shell (P6): moved to `TICK-P11-07`.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Follows `docs/design-rules.md`: tokens only, reduced-motion fallbacks, no sideways page scroll from 320 to 1440 px.

---

## 5. Acceptance Criteria
- [ ] Calculator cold load on the same throttled phone: fewer requests and bytes than 36 / 259 KB, with numbers recorded in the PR.
- [ ] Opening Next train, the board and Cross-London still works from a cold load and from a deep link.
- [ ] `npm test`, `npm run check` and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
```
