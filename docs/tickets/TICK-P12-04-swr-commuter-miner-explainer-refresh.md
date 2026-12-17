# Ticket TICK-P12-04: Refresh SWR commuter miner splits, anomalies, explainer & benchmark

## Metadata
- **Ticket ID:** `TICK-P12-04`
- **Priority:** `P3`
- **Task Plan / Design Reference:** Milestone M12 SWR London Commuter Expansion
- **Phase:** Phase 12 (SWR London Commuter Expansion)
- **Milestone:** Milestone M12 (SWR London Commuter Expansion)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m12-swr-miner-explainer-refresh`
- **Status:** Open (16 Dec 2026)

---

## 1. Context & Objectives
Once all new SWR commuter branches are present in `public/js/data.js`, regenerate all build-time derived datasets (`anomalies-data.js`, `mined-anomalies-data.js`, `rail-splits-data.js`, `explain-data.js`), extend `tests/fixtures/split-benchmark.json` with `WNR` and suburban SWR rows, and confirm every asset and boot budget passes.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P12-01`
  - `TICK-P12-02`
  - `TICK-P12-03`
- **Blocks (Downstream tickets waiting on this):**
  - None
- **Concurrency Compatibility:**
  - Must run after `TICK-P12-01`..`03` land in `public/js/data.js`.

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Run `npm run build:anomalies`, `npm run build:mined-anomalies`, `npm run build:planner-fares`, and `npm run build:explain-data` (keeping `explain-data.js` <= 500 KB budget or updating `corePairs` scoping if needed).
- Add SWR commuter benchmark rows (`WNR`, `EPS`, `DKG`, `AHT`) to `tests/fixtures/split-benchmark.json` and run `npm run benchmark:splits`.
- Verify `npm run verify:fares`, `npm test`, `npm run check`, `npm run check:dist`, and `npm run test:ui`.

### Out-of-Scope (Explicit Non-Goals)
- Adding non-SWR corridors.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, strict CSP, ADR-0007 attribution, and `check:dist` size/boot budgets passing.

---

## 5. Acceptance Criteria
- [ ] Mined splits, anomalies, and `/why-this-price` include the new SWR commuter branches cleanly.
- [ ] `npm run benchmark:splits`, `npm run verify:fares`, `npm test`, `npm run check`, `npm run check:dist`, and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm run build:mined-anomalies
npm run build:explain-data
npm run benchmark:splits
npm run verify:fares
npm test
npm run check
npm run build
npm run check:dist
npm run test:ui
```
