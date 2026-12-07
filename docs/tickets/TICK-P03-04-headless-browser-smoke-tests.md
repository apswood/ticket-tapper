# Ticket TICK-P03-04: Add Headless Browser Smoke & Accessibility Regression Tests

## Metadata
- **Ticket ID:** `TICK-P03-04`
- **Priority:** `P3`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M3, Phase 3 — Task 3.4)
- **Phase:** `Phase 3`
- **Milestone:** `M3 — Accessibility, UX Polish & Verification Automation`
- **Stream Classification:** `Critical Path (Stream F — QA/Testing)`
- **Target Branch:** `test/m3-phase3-headless-browser-smoke-tests`

## 1. Context & Objectives
`tests/engine.test.mjs` provides strong unit coverage (54/54 tests) for the fare engine and `tfl-lookup.js`, and `scripts/check-site.mjs` validates static HTML/CSP/budget hygiene, but there is currently **zero automated browser/DOM test coverage** for UI interactions (#6, Workstream C). Regressions in URL hash state restoration, saved favourites (`localStorage`), station search combobox, view switching, mobile drawer focus trapping, dark mode toggle, or offline SW caching can currently only be caught manually.

Objectives:
- Add a fast, deterministic headless browser smoke test suite covering core user journeys, responsive breakpoints, accessibility basics, and URL/state persistence, runnable locally and in GitHub Actions CI.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P02-01`, `TICK-P03-01`
- **Blocks:** None
- **Concurrency Compatibility:** Runs in Wave 3.2 (after `TICK-P03-01` accessibility fixes land, so assertions lock in the remediated ARIA/focus behaviour). Strict write ownership: `tests/ui.smoke.mjs` (or `tests/browser/`), `package.json` test script (`test:ui`), and a dedicated CI job/step in `.github/workflows/ci.yml`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- Add an automated headless browser smoke test suite (e.g. Playwright via an optional/CI-invoked test runner or zero-runtime-dep test script; keep `public/` strictly zero-dependency) serving `./public` (or `./dist`) on a local HTTP server.
- Cover core end-to-end UI flows:
  1. Landing state (`data-searched="false"`) -> select/search stations -> submit -> verdict KPIs, strategies table, and corridor SVG render with zero `console.error` / `pageerror`.
  2. Deep-link URL hash restoration (`#calculator?from=MKC&to=EUS&rc=Network%20Railcard&fmt=digital&noss=1&sf=1`) and "Copy journey link" round-trip.
  3. Saving/removing a favourite route in `localStorage` and reloading to verify persistence.
  4. Switching across all 6 views (`calculator`, `anomalies`, `fares`, `stations`, `zones`, `benchmark`), verifying lazy-loaded `anomalies` and `zones` tables populate.
  5. Responsive & accessibility checks: `900px` -> `1100px` resize reopens `#calc-options-disclosure`; mobile drawer sets `inert` on `.canvas` and `.mobile-bar`; expandable strategies expose native `<button aria-expanded>`; `#fares-search` and `#zones-search` have accessible names; dark-mode toggle persists across reload.
- Wire the smoke suite into `.github/workflows/ci.yml` as a gated CI step.

### Out-of-Scope
- Modifying production runtime code under `public/` (except minor `data-testid` hooks only if strictly necessary; prefer semantic roles/labels/existing IDs).
- Visual screenshot diffing infrastructure.

## 4. Technical Constraints & Governance Alignment
- Production bundle (`public/` and `./dist`) MUST remain strictly zero-dependency (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- Smoke tests must run hermetically against a local static server with zero external network calls (verify no third-party requests are made, aligning with `docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`).
- Keep CI runtime fast (< 60s for the smoke job) and deterministic (no arbitrary `sleep` waits; wait on visible DOM states).

## 5. Acceptance Criteria
1. Smoke test suite runs locally and in `.github/workflows/ci.yml`, covering all 5 core scenarios above with zero `console.error` or uncaught `pageerror` exceptions.
2. Tests assert zero external/third-party network requests during page load and navigation across all 6 views.
3. Tests assert the `TICK-P01-04` responsive options resize fix and `TICK-P03-01` ARIA/focus-trap fixes to prevent regressions.
4. `npm test`, `npm run check`, and the new UI smoke test command all exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run test:ui
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
