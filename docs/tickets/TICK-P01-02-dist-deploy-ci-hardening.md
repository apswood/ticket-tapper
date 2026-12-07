# Ticket TICK-P01-02: Wire Fingerprinted `dist/` Bundle into Wrangler Deployment & Harden CI Supply Chain

## Metadata
- **Ticket ID:** `TICK-P01-02`
- **Priority:** `P1`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `1.2`, Decisions `D1`, `D4`), `docs/adr/0001-zero-dependency-static-assets-cloudflare-workers.md`, `docs/adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md`
- **Phase:** `Phase 1`
- **Milestone:** `M1`
- **Stream Classification:** `Critical Path` (`Stream B — Build/CI`)
- **Target Branch:** `ci/m1-phase1-dist-deploy-ci-hardening`

## 1. Context & Objectives
`scripts/build-dist.mjs` builds a fingerprinted `./dist` directory with content-hashed JS/CSS filenames, rewritten HTML/ESM/SW references, and immutable `Cache-Control: public, max-age=31536000, immutable` rules in `dist/_headers`. However:
- `wrangler.jsonc:6` still configures `"assets": { "directory": "./public" }`, so production deploys upload unhashed `./public` directly.
- `.github/workflows/deploy.yml:26-31` does not run `npm run build` before `cloudflare/wrangler-action@v4`.
- `.github/workflows/ci.yml:33` runs `npm run deploy:dry-run` (`npx wrangler deploy --dry-run` with `npm_config_yes: "true"`), pulling unpinned latest `wrangler` from npm on every PR, and third-party GitHub Actions (`actions/checkout`, `actions/setup-node`, `cloudflare/wrangler-action`) use mutable major tags instead of pinned commit SHAs.

**Objectives:**
1. Make `./dist` the canonical Wrangler deployment artifact (`wrangler.jsonc`, `package.json`, `.github/workflows/deploy.yml`, `.gitignore`).
2. Ensure `npm run dev` / local preview remains ergonomic (either building `dist/` before `wrangler dev` or providing a `dev:public` script).
3. Pin `wrangler` version in `package.json` scripts (`npx wrangler@<pinned-version>`) and pin all GitHub Actions in `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` to immutable commit SHAs with version comments.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** None
- **Blocks:** `TICK-P02-03`, `TICK-P03-03`
- **Concurrency Compatibility:** Safe to execute in parallel with `TICK-P01-01`, `TICK-P01-03`, and `TICK-P01-04` (Wave 1.1). Write ownership is `wrangler.jsonc`, `package.json`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, and `scripts/build-dist.mjs`.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `wrangler.jsonc`: Switch `"assets.directory"` to `"./dist"`.
- `package.json`: Run `npm run build` ahead of `deploy` / `deploy:dry-run` (and `dev` or add `dev:public`); pin `wrangler@<exact-version>` in scripts.
- `.github/workflows/deploy.yml`: Add `actions/setup-node` + `npm run build` step prior to `cloudflare/wrangler-action`, and pin all `uses:` action refs to full 40-char commit SHAs.
- `.github/workflows/ci.yml`: Pin all `uses:` action refs to full 40-char commit SHAs and verify `deploy:dry-run` packages `./dist`.
- `scripts/build-dist.mjs`: Verify nested directories (e.g. future `public/js/views/` from `TICK-P02-01`) or document recursive JS hashing readiness.

### Out-of-Scope
- Editing `public/sw.js` precache entries or `public/manifest.webmanifest` (handled in `TICK-P01-03`).
- Adding post-build `dist/` integrity checks to `scripts/check-site.mjs` (handled in `TICK-P03-03`).

## 4. Technical Constraints & Governance Alignment
- Must maintain zero runtime npm dependencies in `package.json` (`ADR-0001`).
- Must preserve `permissions: contents: read` and SHA-256-verified `gitleaks` in `.github/workflows/ci.yml` (`ADR-0004`).
- `dist/` must remain untracked in git (`.gitignore`).

## 5. Acceptance Criteria
1. `wrangler.jsonc` targets `"./dist"` and `npm run build && npm run deploy:dry-run` exits `0` showing hashed `js/*.<hash>.js` and `styles/*.<hash>.css` assets.
2. `dist/_headers` preserves all security headers from `public/_headers` and appends `Cache-Control: public, max-age=31536000, immutable` for every fingerprinted asset.
3. `.github/workflows/deploy.yml` runs `npm run build` before deploying with `cloudflare/wrangler-action`.
4. Every `uses:` action in `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` is pinned to a 40-character commit SHA, and `wrangler` CLI invocations specify an exact version.
5. `npm test` and `npm run check` exit `0`.

## 6. Verification Method & Commands
```bash
npm run build
npm test
npm run check
npm run deploy:dry-run
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
