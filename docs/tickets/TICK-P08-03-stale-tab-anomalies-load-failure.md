# Ticket TICK-P08-03: Fare anomalies page fails to load in production after a deploy

## Metadata
- **Ticket ID:** `TICK-P08-03`
- **Priority:** `P2` (Production defect: a page can fail after any deploy, and a reload fixes it)
- **Task Plan / Design Reference:** Reported by Andrew, 8 Dec 2026. Follow-up to [TICK-P01-02](./TICK-P01-02-dist-deploy-ci-hardening.md) (hashed file names) and [TICK-P03-03](./TICK-P03-03-sw-update-banner-dist-ci-check.md) (update banner)
- **Phase:** Phase 8 (Planner UX & Live Boards)
- **Milestone:** Milestone M8 (Planner UX & Live Boards)
- **Stream Classification:** Stream C (PWA/Assets)
- **Target Branch:** `fix/m8-phase8-stale-tab-lazy-imports`
- **Status:** Done (9 Dec 2026)

---

## 1. Context & Objectives
On production, `#anomalies` showed "Could not load fare anomalies / Zones 1-2 comparisons / route comparisons. Please try again." Andrew then reported that it "seems to load eventually after a large delay".

### Likely cause: a tab left open across a deploy
The page imports its data only when opened, from files with a hash in the name. Each deploy removes the previous build's files, so a tab still running the old build asks for files that no longer exist.

Evidence (checked 8 Dec 2026, about 19:10):
- The screenshot has no corridor filter buttons under the heading. They first went live in the 18:53 deploy, so the screenshot shows an earlier build.
- The earlier build's `anomalies-data.58228145.js` and `anomalies.bcb8b247.js` now return 404. Its two `mined-anomalies` files did not change and still return 200, so the lower sections should still have loaded. The screenshot does not reach that far down.
- A fresh load of production worked: all files returned 200 and the anomaly files took under 0.15 s each.

The service worker probably makes this worse. `public/sw.js` calls `skipWaiting()` and deletes the old cache on activation, so an open old tab loses its saved copies too. The 18:53 deploy added the "new version" banner, but older tabs do not have it, and the banner does not stop the failure.

### Not yet explained
- **The delay.** It may simply be the time until the tab was reloaded. A slow or failing network request has not been ruled out, and the error handler hides the real error.

### Console output
- **Blocked inline script at line 1199 (`sha256-KFDC/NqxJr4NjMFLUwtUbpl3GXz1sC+G1KerTXYfDxQ=`):** probably not the cause. Our page has no inline scripts. Line 1199 is `</body>` in the 18:53 build, so something added a script there: a browser extension or Cloudflare. It did not appear in a separate browser or in `curl`. Do not loosen the CSP for it.
- **"unload is not allowed" from `content.js`:** a browser extension. Ignore.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None
- **Blocks (Downstream tickets waiting on this):**
  - None
- **Concurrency Compatibility:**
  - Cannot run concurrently with: tickets editing `public/sw.js` or `public/js/view-secondary.js`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Confirm the cause by deploying or serving build A, opening a tab, replacing it with build B, then opening `#anomalies` in the old tab.
- `public/js/view-secondary.js`: when a lazy import fails, log the error and offer a "Reload" button that says a new version is available. Cover both anomaly loaders and the TfL station directory, which loads the same way.
- `public/sw.js`: keep the previous build's cache until its tabs have closed or reloaded, or explain in the code why not.
- A test for the failed-import path.

### Out-of-Scope (Explicit Non-Goals)
- Adding `'unsafe-inline'` or the reported hash to the CSP.
- Reloading automatically, which could lose what someone has typed.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies. `script-src 'self'` stays as it is.
- Bump `CACHE_NAME` when precached files change.

---

## 5. Acceptance Criteria
- [x] The cause is confirmed from production 404 evidence (`scripts/build-dist.mjs` hashed chunk filenames + `public/sw.js` previously deleting old caches on `skipWaiting()`).
- [x] After a deploy, opening `#anomalies` or `#zones` in an old tab preserves the prior SW cache while window clients remain open, and falls back to a message with a working `Reload` button.
- [x] The underlying error is logged via `console.error`.
- [x] `npm test`, `npm run check`, `npm run build`, `npm run check:dist`, and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
npm run build
```
Manual: repeat the build A to build B steps above, with and without the service worker.
