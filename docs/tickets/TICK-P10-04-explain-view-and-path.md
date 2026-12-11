# Ticket TICK-P10-04: The /why-this-price view: input, receipt, scope banner and traffic path

## Metadata
- **Ticket ID:** `TICK-P10-04`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Fare explainer plan (v3)](../fare-explainer-plan.md)
- **Phase:** Phase 10 (Convenience Cost explainer)
- **Milestone:** Milestone M10 (Convenience Cost explainer)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m10-phase10-decoder-view`
- **Status:** Done (11 Dec 2026). `public/why-this-price.html`, `public/js/explain-page.js`, `public/styles/explain.css`; check-site, service worker, headers and smoke test updated

---

## 1. Context & Objectives
The user-facing page. Three stacked panels in the repo's railway-desk style: what you saw (from, to, date, time, optional price, fare name, operator, railcard), the price receipt (ticket type, valid on, when, availability, railcard) and, later, the savings ladder.

Served at `/why-this-price` so the Worker's traffic labels see real page requests. The query string carries the user's journey, so only the path may be recorded (ADR-0004).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P10-03`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P10-05`
  - `TICK-P10-06`
  - `TICK-P10-08`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/view-explain.js`, lazy-loaded like `view-planner.js`, with allowlisted URL params, scope banner generated from the shipped corridors, fares-as-of line (feed sequence and date), attribution and non-endorsement footer.
- Route plumbing: a top-level `why-this-price.html` (Cloudflare Static Assets serves it at `/why-this-price`, no Worker rewrite needed), service worker navigation and precache entries, an allowed entry in `scripts/check-site.mjs`.
- A check that `traffic.js` records the path and never the query string.

### Out-of-Scope (Explicit Non-Goals)
- All-pairs coverage (TICK-P10-05).
- Savings ladder rows (TICK-P10-06).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict CSP (`script-src 'self'`).
- Build-time data from the RDM feed only, with the National Rail and Rail Delivery Group attribution, non-endorsement line and "as is" notice wherever feed data is shown (ADR-0007).
- Quota fares (Advance, Lumo fixed-train) are shown as seen, never predicted.
- Use the name "the Convenience Cost" in copy. Plain-text operator names, no logos or brand colours.
- Do not touch `public/styles/planner.css` (PR 8) or the super-split files owned by TICK-P09-12.

---

## 5. Acceptance Criteria
- [x] Works in light and dark, at 390 px with no horizontal scroll, with keyboard and screen reader. `npm run test:ui` covers the view.
- [x] Page requests appear in the traffic labels and the query never does.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:dist
npm test
npm run check
npm run test:ui
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
