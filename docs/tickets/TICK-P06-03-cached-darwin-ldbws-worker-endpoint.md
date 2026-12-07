# Ticket TICK-P06-03: Cached Cloudflare Worker Endpoint for Darwin LDBWS

## Metadata
- **Ticket ID:** `TICK-P06-03`
- **Priority:** `P1` (Core live-data backbone required for "Next Valid Train" and Multi-Terminus Quickest Journey Planner)
- **Task Plan / Design Reference:** Task 6.3 / [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)
- **Phase:** Phase 6 (Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding)
- **Milestone:** Milestone M6 (Live Rail Data, Multi-Terminus Planner & Cross-London Pathfinding)
- **Stream Classification:** Critical Path
- **Target Branch:** `feat/m6-phase6-darwin-ldbws-worker`

---

## 1. Context & Objectives
Add a single, edge-cached Cloudflare Worker API endpoint (`GET /api/departures`) that queries the Rail Data Marketplace **Live Departure Board (Darwin LDBWS JSON API)** using a server-side `x-apikey` secret (`env.RDM_LDBWS_API_KEY`). The endpoint must strictly comply with the attached RDM Data Sharing Agreement (Open Licence `P-d81d6eaf-8060-4467-a339-1c833e50cbbe`), return normalised value-added departure data with `generatedAt` freshness timestamps and mandatory National Rail / Rail Delivery Group attribution, and fall through cleanly to `env.ASSETS.fetch(request)` for all static routes.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P06-01`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P06-04`
- **Concurrency Compatibility:**
  - Can run concurrently with: `TICK-P06-02`, `TICK-P06-05`
  - Cannot run concurrently with: tickets modifying `wrangler.jsonc`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `src/worker.js`: Cloudflare Worker module handling `GET /api/departures?from=<CRS>&to=<CRS>&rows=<N>` (and multi-origin batch support `origins=STP,KGX,MOG&to=WGC`, max 5 origins), validating CRS codes (`^[A-Z]{3}$`), enforcing same-origin / non-resale guard, caching responses for `30s` via `caches.default`, calling `https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120/GetDepBoardWithDetails/<CRS>` with `x-apikey: env.RDM_LDBWS_API_KEY`, normalising services (scheduled/estimated departure, platform, operator, calling points, cancellation/delay reason), and embedding licence `attribution`, `nonEndorsement`, and `disclaimer` fields.
- `wrangler.jsonc`: Add `"main": "src/worker.js"` and `"assets": { "directory": "./public", "binding": "ASSETS" }` so static assets and `/api/departures` coexist seamlessly.
- `tests/worker.test.mjs`: Unit tests mocking `fetch` and `caches.default` to verify CRS validation, cache hit/miss TTL headers, multi-origin aggregation, missing-key graceful `503` response, static asset fallthrough, and mandatory RDM licence metadata in every response.

### Out-of-Scope (Explicit Non-Goals)
- Frontend UI panels (`TICK-P06-04`).
- Exposing raw unmodified Darwin payloads to arbitrary third-party cross-origin callers (Schedule 1 §10).

---

## 4. Technical Constraints & Governance Alignment
- Must obey [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md): never leak `env.RDM_LDBWS_API_KEY`, always emit `attribution` (`National Rail` & `Rail Delivery Group`), `nonEndorsement`, `"as is"` `disclaimer`, and `generatedAt` timestamp.
- Zero runtime dependencies; standard Cloudflare Workers Fetch API (`export default { async fetch(request, env, ctx) }`).
- Set `Cache-Control: public, max-age=30, stale-while-revalidate=30` on successful `/api/departures` responses.

---

## 5. Acceptance Criteria
- [ ] `src/worker.js` serves `/api/departures` for single (`from=MKC&to=EUS`) and multi-origin (`origins=STP,KGX,MOG&to=WGC`) queries with strict input validation (`400` on invalid CRS).
- [ ] Responses are cached for 30s in Cloudflare edge cache (`caches.default`) and include `X-Cache: HIT|MISS`, `generatedAt`, and full RDM licence metadata (`attribution`, `nonEndorsement`, `disclaimer`).
- [ ] When `RDM_LDBWS_API_KEY` is unset, `/api/departures` returns a structured `503` JSON payload with `mode: "unconfigured"` so the UI degrades gracefully.
- [ ] Non-`/api/` requests pass through to `env.ASSETS.fetch(request)`.
- [ ] `node --test tests/worker.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/worker.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
