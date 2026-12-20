# Ticket TICK-P13-14: Security, privacy, stability and CI hygiene gate

## Metadata
- **Ticket ID:** `TICK-P13-14`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [ADR-0004](../adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md), [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md), [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream B (Build/CI)
- **Target Branch:** `chore/m13-security-privacy-ci-gate`

---

## 1. Context & Objectives
Independent security, privacy, Worker hardening, and CI hygiene gate running in parallel with `TICK-P13-13` (zero file overlap). Closes the remaining High/Medium AppSec findings from the M13 pre-audit:
- **`src/departures.js:147-201` (High):** `isAllowedOrigin` allows absent `Origin` headers and any port/scheme on `localhost`/`127.0.0.1` in prod; neither Worker nor UI validates `[A-Z]{3}` codes against a real UK CRS allowlist or rate-limits `/api/departures` (allowing cache-busting RDM quota exhaustion).
- **`scripts/check-site.mjs` (Medium):** inline `<script>` is only banned in `why-this-price.html` (`:304`), NOT `index.html` or `404.html`; missing checks for `on*=` handlers, `javascript:` hrefs, `rel="noopener noreferrer"` on `target="_blank"`, `\r?$` in `.gitignore` check, `fonts/` + `manifest.webmanifest` in `PRECACHE_ASSETS`, and external precache URLs.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-12`
- **Blocks (Downstream tickets waiting on this):**
  - None (Milestone M13 release gate)

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `src/departures.js`:
  - Tighten `isAllowedOrigin()` for production (reject missing `Origin` / arbitrary `localhost` ports unless explicit dev flag/env is set; preserve same-origin browser requests and existing tests!).
  - Validate every CRS code in single/multi-origin requests against a verified UK/app CRS allowlist (bounded set, max `6` origins), rejecting unknown/random 3-letter codes with `400` before hitting the 30 s cache or upstream RDM API!
  - Document and/or enforce lightweight per-IP/edge rate-limiting hook compatibility for Cloudflare Workers.
- `scripts/check-site.mjs`:
  - Ban inline `<script>` tags across **ALL** `*.html` files (`index.html`, `404.html`, `why-this-price.html`).
  - Ban inline event-handler attributes (`on*=`) and `javascript:` / `data:` hrefs across all HTML/JS templates.
  - Require `rel="noopener noreferrer"` on every `target="_blank"` link.
  - Fix `\r?$` line-ending handling in `.gitignore` hygiene check.
  - Verify `fonts/` and `manifest.webmanifest` are present in `sw.js` `PRECACHE_ASSETS` with zero external URLs.
  - Verify `public/_headers` retains `geolocation=()`, `frame-ancestors 'none'`, `object-src 'none'`, and zero widened `script-src`/`connect-src`.
  - Verify zero duplicated TfL fare literals or `floorTo5p` outside canonical modules.
  - Verify `dist/` boot budget report (`BUDGET_REPORT=1`: `index.html <= 30 req / <= 220 KB gz`, `why-this-price.html <= 10 req / <= 60 KB gz`).
- `tests/worker.test.mjs` updates + `tests/security-privacy.test.mjs` (new):
  - Reject random/cache-busting CRS tuples (`ZZZ`, `QQQ`) and disallowed origins in `/api/departures`.
  - Assert zero `navigator.geolocation`, zero third-party routing/geocoding/map hosts in `public/js/`, zero `?v=` query strings in `public/index.html` & imports, single shared `escapeHtml()` (all 5 chars), `buildSafeExternalUrl()` allowlist enforcement, and `700`-node / Central-London algorithmic DoS timing bounds (`< 50 ms`).

### Out-of-Scope (Explicit Non-Goals)
- Editing `tests/ui.smoke.mjs` or `tests/fixtures/z16-journeys.json` (`TICK-P13-13`).
- Editing `public/_headers` to weaken CSP (strictly forbidden without owner-signed ADR).
- Adding third-party security SaaS or runtime dependencies.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies; preserve exact RDM licence envelope in `/api/departures` responses (`ADR-0007`).
- Preserve privacy-by-construction (`ADR-0004`): `src/traffic.js` records `pathname` only (never query strings or user journeys).
- Confirm `public/_headers` keeps `Permissions-Policy: geolocation=()`, `frame-ancestors 'none'`, `object-src 'none'`.

---

## 5. Acceptance Criteria
- [ ] `src/departures.js` rejects invalid/unknown CRS codes and tightened cross-origin requests in production without breaking legitimate same-origin UI requests.
- [ ] `scripts/check-site.mjs` enforces all expanded CSP, inline-script, `on*=`, `javascript:`, `noopener noreferrer`, CRLF `.gitignore`, `PRECACHE_ASSETS`, and fare-SSOT checks.
- [ ] `tests/security-privacy.test.mjs` verifies zero geolocation/external-API leaks and `< 50 ms` worst-case algorithmic bounds.
- [ ] `node --test tests/worker.test.mjs tests/security-privacy.test.mjs`, `npm test`, `npm run check`, and `BUDGET_REPORT=1 npm run check:dist` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/worker.test.mjs tests/security-privacy.test.mjs
npm test
npm run check
BUDGET_REPORT=1 npm run check:dist
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
