# ADR-0001: Zero-Dependency Vanilla ESM on Cloudflare Workers Static Assets

- **Status:** Accepted
- **Date:** 2026-12-07
- **Decision ID:** D1
- **Related Tickets:** `TICK-P01-02`, `TICK-P02-01`, `TICK-P03-03`

## Context
`ticket-tapper` (`fares.apswood.uk`) is a client-side UK rail fare calculator and commuter comparison desk. Commuters often access it on mobile networks with intermittent connectivity and expect near-instant startup, deterministic offline behaviour, and minimal operational maintenance. Adding a JavaScript framework, transpiler, or npm dependency tree would introduce supply-chain surface area, build fragility, and bundle bloat for a primarily tabular and mathematical web application.

## Decision
1. Author the application in **zero-dependency vanilla ES Modules** (`"type": "module"` in `package.json`, no runtime `dependencies` or `devDependencies`) using native Node.js (`node --test`) for unit testing and custom Node scripts (`scripts/*.mjs`) for hygiene and asset fingerprinting.
2. Host the application exclusively on **Cloudflare Workers Static Assets** (`wrangler.jsonc`) with `"not_found_handling": "404-page"` and no server-side runtime code.
3. Enforce explicit file-size budgets in `scripts/check-site.mjs` and keep views modularized into small ES modules rather than introducing a bundler.
4. Wire `scripts/build-dist.mjs` (content-hashed JS/CSS filenames + immutable `Cache-Control` headers in `dist/_headers`) as the canonical deployment artifact for Wrangler (`TICK-P01-02`) to eliminate manual `?v=N` cache-busting drift.

## Consequences
- **Positive:** Zero npm supply-chain vulnerabilities at runtime; sub-second cold loads; `node --test` runs in ~2 seconds with zero install step; trivial long-term maintenance.
- **Negative:** UI rendering uses template strings with explicit `escapeHtml()` discipline instead of a virtual DOM; module decomposition (`TICK-P02-01`) must be managed deliberately to stay within size budgets.
- **Compliance:** `scripts/check-site.mjs` validates all local `<script>`, `<link>`, and relative ES `import` targets, and enforces size budgets on every PR.
