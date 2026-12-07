# Ticket TICK-P03-03: Add Service Worker Update-Ready Toast Banner & `dist/` CI Build Verification

## Metadata
- **Ticket ID:** `TICK-P03-03`
- **Priority:** `P3`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M3, Phase 3 — Task 3.3), `docs/adr/0005-offline-first-pwa-service-worker-strategy.md`
- **Phase:** `Phase 3`
- **Milestone:** `M3 — Accessibility, UX Polish & Verification Automation`
- **Stream Classification:** `Concurrent (Stream C — PWA/Assets)`
- **Target Branch:** `feat/m3-phase3-sw-update-banner-dist-check`

## 1. Context & Objectives
`public/sw.js:27, 42` currently calls `self.skipWaiting()` and `self.clients.claim()` immediately on update without notifying an already-open tab that a newer version of the app/fares database has activated (#5, Workstream C). Additionally, once `TICK-P01-02` wires `./dist` into deployment, CI should explicitly verify the built `./dist` output (no broken asset references, valid SW precache list, valid CSP headers).

Objectives:
- Surface a non-intrusive, accessible "New fares & app version available — Reload" toast when a newer service worker takes control or waits to activate.
- Add a CI verification step checking the generated `./dist` bundle integrity.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P01-02`, `TICK-P01-03`
- **Blocks:** None
- **Concurrency Compatibility:** Runs in Wave 3.1 in parallel with `TICK-P03-01` (accessibility) and `TICK-P03-02` (search/anomalies UX). Strict write ownership: SW lifecycle registration + update banner in `public/sw.js` and a dedicated small helper (e.g. `public/js/sw-register.js` or registration block in `app.js`), toast CSS in `public/styles/app.css`, and `dist/` verification in `scripts/check-site.mjs` / `.github/workflows/ci.yml`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- Listen for `updatefound` / `controllerchange` on `navigator.serviceWorker.register('./sw.js')` (guarded so first-ever install does not show a spurious banner).
- Render a polite, dismissible, keyboard-accessible toast banner (`role="status"`) with a "Reload" button (`window.location.reload()`) and "Dismiss" button styled using existing design tokens in `public/styles/app.css`.
- Extend `npm run check` / `.github/workflows/ci.yml` to run `npm run build` and verify that `./dist` contains all referenced HTML/CSS/JS/font/manifest/SW assets with zero missing paths.

### Out-of-Scope
- Push notifications or background sync APIs.
- Headless browser E2E suite (covered by `TICK-P03-04`).

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- Toast must use CSS classes (no inline `<script>` or inline event handlers) to comply with `docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`.
- Must respect `prefers-reduced-motion: reduce` and work in both light and dark modes (`docs/adr/0005-offline-first-pwa-service-worker-strategy.md`).

## 5. Acceptance Criteria
1. First-time visitors installing the service worker do **not** see an update toast.
2. Returning visitors whose tab receives a newly installed/activated service worker see an accessible toast banner offering "Reload" and "Dismiss".
3. Clicking "Reload" reloads the page onto the updated version; clicking "Dismiss" hides the banner cleanly.
4. `npm run build` followed by the `dist/` integrity check exits `0` in CI and fails non-zero if a referenced asset is missing from `./dist`.
5. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm run build
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
Manual SW update test:
1. Load app locally, bump `CACHE_NAME` in `sw.js`, trigger Update in DevTools Application -> Service Workers, and confirm the reload toast appears and reloads cleanly.
