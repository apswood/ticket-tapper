# Ticket TICK-P06-02: Build-Time RDM Knowledgebase Stations & Fares ETL Pipeline

> **Superseded in part:** `sync-rdm-fares.mjs` and `rdm-restrictions.js` are gone. `npm run build:planner-fares` now builds `public/js/planner-fares.js` from the official fares and timetable files.

## Metadata
- **Ticket ID:** `TICK-P06-02`
- **Priority:** `P2` (Eliminates manual station facility & fare maintenance while keeping the app 100% static and offline-capable)
- **Task Plan / Design Reference:** Task 6.2 / [ADR-0003](../adr/0003-static-generated-data-modules-and-freshness-gates.md), [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)
- **Phase:** Phase 6 (Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding)
- **Milestone:** Milestone M6 (Live Rail Data, Multi-Terminus Planner & Cross-London Pathfinding)
- **Stream Classification:** Concurrent (Stream B — Build/CI)
- **Target Branch:** `feat/m6-phase6-rdm-build-etl`

---

## 1. Context & Objectives
Build repeatable, zero-dependency Node.js build-time scripts to ingest Rail Data Marketplace **Knowledgebase Stations** (step-free access, Ticket Vending Machines / ToD printing, ticket office & smartcard metadata) and **RDM Fares / Restriction Codes** into compact static ES modules (`public/js/rdm-stations.js` and restriction metadata) with offline deterministic snapshot fallback when no live API key is set in CI.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P06-01`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P06-04`
- **Concurrency Compatibility:**
  - Can run concurrently with: `TICK-P06-03`, `TICK-P06-05`
  - Cannot run concurrently with: tickets editing `package.json` scripts simultaneously without coordination

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `scripts/sync-rdm-knowledgebase.mjs`: Fetches Knowledgebase Stations data when `RDM_KB_API_KEY` is configured (or validates/compiles from curated offline snapshot), emitting `public/js/rdm-stations.js` with CRS-indexed step-free access, TVM/ToD printing availability, e-ticket gate flags, `generatedAt`, and RDM/National Rail attribution metadata.
- `scripts/sync-rdm-fares.mjs`: Parses RDM Fares / Restriction Code JSON/CSV snapshots (or live RDM Fares API when `RDM_FARES_API_KEY` is set) into normalised restriction-code time windows (`public/js/rdm-restrictions.js`) used by the "Next Valid Train" checker.
- `public/js/rdm-stations.js` & `public/js/rdm-restrictions.js`: Generated static modules with licence attribution headers and deterministic output.
- `package.json`: Add `sync:rdm:stations` and `sync:rdm:fares` npm scripts.
- `tests/rdm-etl.test.mjs`: Unit tests verifying station facility normalisation, restriction-code window evaluation, attribution metadata, and deterministic output.

### Out-of-Scope (Explicit Non-Goals)
- Live per-request Cloudflare Worker endpoints (`TICK-P06-03`).
- Committing any live RDM API keys or raw unaugmented bulk dumps.

---

## 4. Technical Constraints & Governance Alignment
- Strictly zero runtime npm dependencies (Node 22 built-in `fetch`, `fs`, `node:test`).
- Must include Rail Delivery Group & National Rail attribution, non-endorsement, and `"as is"` notice in generated metadata per [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md).
- Must work deterministically offline in CI without requiring secrets.

---

## 5. Acceptance Criteria
- [ ] `npm run sync:rdm:stations` and `npm run sync:rdm:fares` run cleanly offline (snapshot mode) and support live `x-apikey` env vars when present.
- [ ] Generated `public/js/rdm-stations.js` covers all core CRS stations (including `STP`, `KGX`, `MOG`, `WGC`, `EUS`, `MKC`, `PUT`, `WAT`, `VIC`, `BTN`, `SAC`, `LTN`) with step-free, TVM, and e-ticket flags.
- [ ] Generated `public/js/rdm-restrictions.js` models time-window rules for key corridor restriction codes (`KM`, `MK`, `B1`, `C4`, `US`, `W1`, `9I`, `8A`) with `isRestrictionValidAt(code, timeHHMM, dayType)`.
- [ ] `node --test tests/rdm-etl.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run sync:rdm:stations
npm run sync:rdm:fares
node --test tests/rdm-etl.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
