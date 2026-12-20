# Ticket TICK-P13-04: Design-rule tokenisation, scroll fades, XSS sinks and recent-search fix

## Metadata
- **Ticket ID:** `TICK-P13-04`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md), [ADR-0004](../adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md), [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m13-design-tokens-and-xss-hygiene`

---

## 1. Context & Objectives
Pre-Phase-13 UX and Security audits uncovered shared defects and `docs/design-rules.md` drift that must be cleared before building new UI:
- **Security (High/Medium):**
  - `public/js/ui-utils.js:15-21`: shared `escapeHtml()` omits single-quote escaping (`' -> &#39;`), causing duplicate copies across views.
  - `public/js/ui-utils.js:322`: `emptyStateHtml` inserts `action.attr` raw (must validate `/^data-[a-z0-9-]+$/`).
  - `public/js/recent-searches.js:16-23`: `loadRecent()` only checks truthy `e.from && e.to`, with no allowlist or max length cap, AND drops `fromTflName`/`toTflName` so TfL picks collapse to `TfL Zone 2` (`sameStation` bug).
  - `public/js/rail-splits.js:132`: latent XSS sink (`innerHTML` without escaping).
  - `public/js/corridor-svg.js:127-128`: `s.crs` unescaped inside `<title>`.
- **Design-rules drift:**
  - Hard-coded colours in `public/styles/planner.css:122-173` (`.osi-callout`, `.pill.osi`), `:469-494` (`.pink-reader-callout`), `:573-588` (`.mode-badge.mode-el`).
  - Wrapping chip rows (`.calc-quick-picks`, `.pathfinder-presets`, `.origin-chips`).
  - `.calc-jump` missing from `SCROLLER_SELECTOR` in `public/js/ui-utils.js:184`.
  - Leftover `?v=` query strings in `public/index.html:28-30,1345` and `public/js/calc-context-links.js:6` (violating `design-rules.md` §8b).
- **Shared visual helper:** `routeStripHtml()` lives privately inside `view-cross-london.js` instead of `public/js/line-colours.js`.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None (unblocked at `T = 0`)
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-09`
  - `TICK-P13-11`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/ui-utils.js`:
  - Update `escapeHtml()` to escape `&`, `<`, `>`, `"`, and `'` (`&#39;`).
  - Guard `emptyStateHtml()` `action.attr` against `/^data-[a-z0-9-]+$/`.
  - Add `.calc-jump` and `.chip-scroller` to `SCROLLER_SELECTOR` for `initScrollFades()`.
- `public/js/recent-searches.js`:
  - Preserve `fromTflName` and `toTflName` on save/load so TfL recent searches never collapse to `TfL Zone 2`.
  - Validate every `localStorage` entry on read (string type, length cap `<= 80`, max array cap `<= 12`, reject invalid shapes safely).
- `public/js/rail-splits.js`: escape `${text}` in `innerHTML` (or switch to `textContent` / safe DOM node) at line `132`.
- `public/js/corridor-svg.js`: escape `s.crs` inside SVG `<title>` at lines `127-128`.
- `public/js/line-colours.js`: export pure, escaped `routeStripHtml(legs, { escapeHtml })` helper for reuse across Calculator and Cross-London (TfL `--line-*` tokens only; NR stays neutral; zero logos/roundels).
- `public/styles/app.css` & `public/styles/planner.css`:
  - Add `light-dark()` tokens in `app.css` `:root` for OSI callout/pill, Pink Card Reader callout, and Elizabeth line mode badge; migrate all hard-coded colours out of `planner.css`.
  - Convert `.calc-quick-picks`, `.pathfinder-presets`, and `.origin-chips` to single-line horizontal scroll mode with edge fades (never wrapping onto multiple lines).
  - Add subtle `swap-rotate` (`160 ms`, `prefers-reduced-motion` instant) utility class.
- `public/index.html` (**`?v=` removal only**) & `public/js/calc-context-links.js` (**remove `?v=5` import suffix only**).
- `tests/ui-utils.test.mjs` updates + `tests/recent-searches.test.mjs` (new): test `'` escaping, `action.attr` rejection, `.calc-jump` scroll fades, `routeStripHtml()` escaping, and `recent-searches` `fromTflName`/`toTflName` preservation + poisoned `localStorage` rejection.
- `tests/p11-polish.test.mjs`: fix baseline Windows CRLF failure at lines `96-99` (`/\r?\n\}\r?\n/` instead of `'\n}\n'`) so `npm test` is 100% green from Wave 13.1 onward.

### Out-of-Scope (Explicit Non-Goals)
- Calculator/Cross-London/Zones layout redesigns (owned by Waves 13.4–13.5).
- Editing `public/js/view-calculator.js`, `view-cross-london.js`, `view-secondary.js`, `view-planner.js`, or `station-picker.js` (later waves).
- Editing `public/js/data.js`, `tfl-zones.js`, `london-graph.js`, or `pathfinder.js`.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime deps; strict `script-src 'self'` CSP; `docs/design-rules.md` tokens only (`light-dark()`, WCAG 2.1 AA in light & dark).
- Reduced-motion fallback for any new CSS transition (`prefers-reduced-motion: reduce`).
- No operator logos, TfL roundels, or `?v=` suffixes on local imports/assets.

---

## 5. Acceptance Criteria
- [ ] Shared `escapeHtml()` escapes all 5 HTML special chars (`& < > " '`), `emptyStateHtml()` rejects unsafe attribute names, `rail-splits.js:132` and `corridor-svg.js:127-128` are escaped.
- [ ] `recent-searches.js` preserves `fromTflName`/`toTflName` and drops malformed/oversized `localStorage` entries.
- [ ] Zero hard-coded colours remain in `.osi-callout`, `.pill.osi`, `.pink-reader-callout`, `.mode-badge.mode-el`; zero wrapping chip rows; `.calc-jump` carries scroll fades.
- [ ] Zero `?v=` query strings remain in `public/index.html` or `public/js/calc-context-links.js`.
- [ ] `tests/p11-polish.test.mjs` passes on Windows CRLF and POSIX LF alike (`npm test` green from Wave 13.1 onward).
- [ ] `node --test tests/ui-utils.test.mjs tests/recent-searches.test.mjs tests/p11-polish.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/ui-utils.test.mjs tests/recent-searches.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
