# Ticket TICK-P12-03: Add SWR Epsom, Dorking, Cobham & outer Surrey/Hants calculator fares

## Metadata
- **Ticket ID:** `TICK-P12-03`
- **Priority:** `P2`
- **Task Plan / Design Reference:** Milestone M12 SWR London Commuter Expansion
- **Phase:** Phase 12 (SWR London Commuter Expansion)
- **Milestone:** Milestone M12 (SWR London Commuter Expansion)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m12-swr-outer-fares`
- **Status:** Open (16 Dec 2026)

---

## 1. Context & Objectives
Complete SWR London commuter fare coverage across the outer Surrey, Berkshire, and Hampshire branches: Epsom (`EPS`, Zone 9 boundary anomaly hub) through Ashtead (`AHD`), Leatherhead (`LHD`), and Dorking (`DKG`); the Cobham & Stoke d'Abernon line (`CLG`, `OXS`, `CSD`, `EFF`, `HSY`); Chertsey/Addlestone (`CHY`, `ASN`); and Aldershot/Farnham/Alton (`AHV`, `AHT`, `FNH`, `AON`).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P12-01`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P12-04`
- **Concurrency Compatibility:**
  - Shares `public/js/data.js` with `TICK-P12-02`; sequence after `TICK-P12-02` if merging directly.

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Extend `scripts/gen-swr-commuter-fares.mjs` to emit verified RDM walk-up, U12, PAYG (where valid, notably Epsom), and season fares for the Epsom/Dorking, Cobham, Chertsey, and Alton branches.
- Add stations, fares, and PAYG rules to `public/js/data.js`, keeping `verify-fares.mjs` monotonic checks green.
- Add regression tests in `tests/engine.test.mjs` covering Epsom boundary anomalies and outer SWR stations.

### Out-of-Scope (Explicit Non-Goals)
- Southern/Thameslink Sutton-Epsom fares outside SWR Waterloo flows.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, strict CSP, and ADR-0007 RDM Open Licence attribution.
- Preserve `check:dist` boot budget <= 220 KB gzipped.

---

## 5. Acceptance Criteria
- [ ] Epsom, Leatherhead, Dorking, Cobham, Chertsey, Aldershot, Farnham, and Alton price accurately in the calculator.
- [ ] `npm run verify:fares`, `npm test`, `npm run check`, and `npm run check:dist` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run verify:fares
npm test
npm run check
npm run build
npm run check:dist
```
