# Ticket TICK-P12-02: Add SWR Kingston Loop, Shepperton, Hampton Court & Chessington calculator fares

## Metadata
- **Ticket ID:** `TICK-P12-02`
- **Priority:** `P2`
- **Task Plan / Design Reference:** Milestone M12 SWR London Commuter Expansion
- **Phase:** Phase 12 (SWR London Commuter Expansion)
- **Milestone:** Milestone M12 (SWR London Commuter Expansion)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m12-swr-suburban-fares`
- **Status:** Done (17 Dec 2026)

---

## 1. Context & Objectives
Extend the fare calculator database beyond the core Waterloo main lines (`SWML`, `PDL`, `WRL`, `WNR`) to cover the inner- and Zone 4-6 SWR suburban branches: Kingston Loop (`KNG`, `TED`, `TWI`), Shepperton (`FLW`, `HMP`, `SUU`, `UPH`, `SHP`), Hampton Court (`THD`, `HMC`), and Chessington South (`MOT`, `TOL`, `CSS`), plus key Hounslow Loop stations (`PUT`, `BNS`, `RMD`, `HOU`).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P12-01`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P12-04`
- **Concurrency Compatibility:**
  - Can run alongside doc work; shares `public/js/data.js` with `TICK-P12-03` so run sequentially or merge via `gen-swr-commuter-fares.mjs`.

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Extend `scripts/gen-swr-commuter-fares.mjs` to extract RDM fares and Zones 1-6 Oyster/Contactless caps for Kingston, Shepperton, Hampton Court, Chessington, and Hounslow branches.
- Add stations and verified walk-up/U12/PAYG/season rows in `public/js/data.js`.
- Regenerate `public/js/anomalies-data.js` and add regression tests in `tests/engine.test.mjs`.

### Out-of-Scope (Explicit Non-Goals)
- Outer Epsom/Dorking/Cobham/Alton branches (`TICK-P12-03`).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, strict CSP, and ADR-0007 RDM Open Licence attribution.
- Keep `check:dist` boot budget <= 220 KB gzipped (lazy-load corridor blocks if `data.js` approaches the limit).

---

## 5. Acceptance Criteria
- [x] Kingston, Shepperton, Hampton Court, Chessington South, and Hounslow Loop stations price accurately in the calculator.
- [x] `npm run verify:fares`, `npm test`, `npm run check`, and `npm run check:dist` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run verify:fares
npm test
npm run check
npm run build
npm run check:dist
```
