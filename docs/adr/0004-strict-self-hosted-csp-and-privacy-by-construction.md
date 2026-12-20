# ADR-0004: Strict Self-Hosted CSP & Privacy-by-Construction

- **Status:** Accepted
- **Date:** 2026-12-07
- **Decision ID:** D4
- **Related Tickets:** `TICK-P01-02`, `TICK-P03-03`, `TICK-P03-04`

## Context
`ticket-tapper` is a public commuter utility with no user accounts, no cookies, and no third-party ad trackers. Accepting URL hash parameters (`#calculator?from=...`) and rendering dynamic HTML tables creates a classic DOM-XSS surface if inline scripts or arbitrary third-party resources are allowed.

## Decision
1. Ship strict HTTP security headers in `public/_headers`:
   - `Content-Security-Policy: default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; media-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
   - The sole external origin exception is Cloudflare Web Analytics (`https://static.cloudflareinsights.com` for `script-src` and `https://cloudflareinsights.com` for `connect-src`), injected only at production build time when configured (omitted via `--no-analytics` for local dev). No cookies or cross-site tracking are permitted.
   - `Strict-Transport-Security: max-age=31536000`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
2. Self-host all fonts (`SchibstedGrotesk-wght.woff2`), scripts, and stylesheets. Prohibit all other third-party `<script>`, `<link rel="stylesheet">`, CSS `@import`, and `document.cookie` usage.
3. Enforce these invariants automatically in `scripts/check-site.mjs` on every PR, alongside SHA-256 checksum-verified `gitleaks` secret scanning and `permissions: contents: read` in `.github/workflows/ci.yml`.
4. Escape all dynamic strings interpolated into HTML templates via `escapeHtml()` and validate URL query parameters against known allowlists in `readUrlState()`.

## Consequences
- **Positive:** Eliminates third-party tracking, cookie banners, and inline-script XSS vectors; zero `P0` security vulnerabilities in audit.
- **Negative:** Theme initialization requires a tiny external script (`public/js/theme-init.js`) rather than an inline `<script>`; `style-src 'unsafe-inline'` remains temporarily required for dynamic bar widths in `charts.js`/`app.js` and `404.html`.
- **Follow-up:** Pin `wrangler` and GitHub Action commit SHAs in CI (`TICK-P01-02`).
