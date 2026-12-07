# Ticket TICK-P01-03: Fix Service Worker Precache, Query-String Cache Fallback & PWA Manifest

## Metadata
- **Ticket ID:** `TICK-P01-03`
- **Priority:** `P1`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Milestone M1, Phase 1 — Task 1.3), `docs/adr/0005-offline-first-pwa-service-worker-strategy.md`
- **Phase:** `Phase 1`
- **Milestone:** `M1 — Release Hardening & Critical Bug Fixes`
- **Stream Classification:** `Concurrent (Stream C — PWA/Assets)`
- **Target Branch:** `fix/m1-phase1-sw-precache-pwa-manifest`

## 1. Context & Objectives
The UI & Core audits (#5, #6) identified two high-impact PWA/offline reliability defects and branding/installability drift across the static shell:
1. `public/sw.js` (`PRECACHE_ASSETS`, lines 3–20) omits `/js/anomalies.js` even though `public/js/app.js:1531` dynamically imports `./anomalies.js?v=3` (while `/js/anomalies-data.js` is precached). A first-time offline visit to `#anomalies` therefore fails.
2. `public/sw.js:79-88` resolves static assets with `cache.match(request).then((cached) => cached || cache.match(url.pathname))`. Because `PRECACHE_ASSETS` caches bare paths (`/js/app.js`, `/styles/app.css`) while `public/index.html` and ES modules request query-busted URLs (`?v=23`, `?v=6`), a new version can miss `cache.match(request)`, fall back to the stale bare-path precache entry, and serve mixed-version JS/CSS whenever `CACHE_NAME` is not bumped in lockstep.
3. `public/manifest.webmanifest:2-3, 8, 10-23` still uses the legacy brand name `"Ticket Fares Tapper"` (`short_name: "Fares Tapper"`), lacks 192x192 and 512x512 raster PNG icons (including maskable) required for Chromium/Android installability, and disagrees on `theme_color` (`#0b132b`) with `public/index.html:10` (`#0f172a`) and `public/styles/app.css:42` (`--navy: #0b1220`).
4. `public/index.html:23` (`twitter:title`) still says `"Ticket Fares Tapper"`, and `public/404.html:276` copy still lists only `"WCML, ECML, and London Zones 1-3"`.

Objectives:
- Make the offline precache complete and eliminate stale bare-path fallbacks for versioned assets.
- Standardize PWA manifest icons, branding, `theme-color`, and 404 copy.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** None
- **Blocks:** `TICK-P02-03`, `TICK-P03-03`
- **Concurrency Compatibility:** Runs in Wave 1.1 in parallel with `TICK-P01-01` (engine), `TICK-P01-02` (build/CI), and `TICK-P01-04` (UI/routing). Strict write ownership is limited to `public/sw.js`, `public/manifest.webmanifest`, `public/404.html`, icon assets (`public/icon-192.png`, `public/icon-512.png`), and metadata `<head>` tags in `public/index.html` (lines 1–30 only; coordinate with `TICK-P01-04` if touching `public/index.html`).

## 3. Scope Boundaries & Deliverables
### In-Scope
- Add `/js/anomalies.js` (and any new PNG icons) to `PRECACHE_ASSETS` in `public/sw.js`, bump `CACHE_NAME`, and remove or gate the unsafe bare-path fallback (`cache.match(url.pathname)`) so versioned query-string requests do not silently serve stale bare precache entries (only fall back to bare path offline when network fetch fails, or precache exact versioned URLs).
- Update `public/manifest.webmanifest` to `"name": "Ticket Tapper Fares"`, `"short_name": "Ticket Tapper"`, add 192x192 and 512x512 PNG icons (with `any` and `maskable` purposes), and align `theme_color` with `public/index.html:10` and `public/404.html:8`.
- Fix `twitter:title` in `public/index.html:23` to `"Ticket Tapper Fares | UK Rail Fare Comparison Desk"` and unify `<meta name="theme-color">`.
- Update `public/404.html:276` copy to reflect all supported corridors (WCML, ECML, MML, Thameslink, BML, SWML, PDL, WRL, and TfL Zones 1–6).

### Out-of-Scope
- Automated CI validation of `PRECACHE_ASSETS` (covered by `TICK-P02-03`).
- Service worker update-ready toast/banner UI (covered by `TICK-P03-03`).
- Deploying `./dist` via Wrangler (covered by `TICK-P01-02`).

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies (`docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`).
- Must preserve strict self-hosted CSP in `public/_headers` (`docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`).
- Must maintain offline-first navigation fallback and same-origin `GET` guard in `public/sw.js` (`docs/adr/0005-offline-first-pwa-service-worker-strategy.md`).
- Must keep all site hygiene checks (`scripts/check-site.mjs`) passing without exceeding file size budgets.

## 5. Acceptance Criteria
1. `public/sw.js` includes `/js/anomalies.js` in `PRECACHE_ASSETS` and bumps `CACHE_NAME`.
2. In `public/sw.js`, a query-versioned static asset request (e.g. `/js/app.js?v=99`) does not serve a stale bare-path precached response when online; bare-path fallback is used only when the network request fails (offline).
3. `public/manifest.webmanifest` uses `"name": "Ticket Tapper Fares"`, `"short_name": "Ticket Tapper"`, references valid 192x192 and 512x512 PNG icons present under `public/`, and matches `<meta name="theme-color">` in `public/index.html` and `public/404.html`.
4. `public/index.html:23` `twitter:title` reads `"Ticket Tapper Fares | UK Rail Fare Comparison Desk"`.
5. `public/404.html` body copy accurately lists all supported corridors and TfL Zones 1–6.
6. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
Manual PWA verification (via `npx wrangler dev` or local static server):
1. Load `/`, wait for SW activation, toggle DevTools Network to Offline, navigate to `#anomalies`, and confirm all 3 tables render without network errors.
2. Inspect DevTools Application -> Manifest and confirm zero icon/installability warnings.
