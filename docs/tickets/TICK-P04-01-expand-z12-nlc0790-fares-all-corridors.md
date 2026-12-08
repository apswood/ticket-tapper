# Ticket TICK-P04-01: Expand Verified Zones 1–2 Tube/DLR (`NLC 0790`) Fares Across All Corridors

## Metadata
- **Ticket ID:** `TICK-P04-01`
- **Priority:** `P3`
- **Task Plan / Design Reference:** `docs/task-plan.md` (Task `4.1`, Decisions `D3`, `D6`), `docs/adr/0003-static-generated-data-modules-and-freshness-gates.md`, `docs/adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md`
- **Phase:** `Phase 4`
- **Milestone:** `M4`
- **Stream Classification:** `Critical Path` (`Stream A — Core/Engine`)
- **Target Branch:** `feat/m4-phase4-expand-z12-nlc0790-fares`

## 1. Context & Objectives
Zones 1–2 Tube/DLR through-tickets (`Zone U12`, `NLC 0790`) frequently beat Contactless PAYG ("tapping") and Railcard minimum-fare floors by £2–£5 per return trip, as demonstrated by the newly added MML rows (Radlett, St Albans City, Harpenden, Luton Airport Parkway, Luton). Currently, `NLC 0790` rows exist only for MML in `public/js/data.js:776-787`, leaving `WCML`, `ECML`, `BML`, `SWML`, and `WRL` commuters without U12 comparison coverage in the calculator or the Fare Anomalies "Zones 1–2 tickets cheaper than tapping" table.

**Objectives:**
1. Add verified Off-Peak (`CDR`/`DDR`) and Anytime (`SDR`) Zones 1–2 Tube/DLR (`NLC 0790`) fare rows with explicit single fares (`rowSingleFare`) and restriction codes for key contactless-eligible stations across `WCML`, `ECML`, `BML`, `SWML`, and `WRL`.
2. Regenerate `public/js/anomalies-data.js` so `zonalBeatsPayg` ranks the strongest U12 savings across all corridors.
3. Add unit tests verifying U12 pricing, Network Railcard floor upgrade notes, and LU paper-ticket constraints across the newly covered corridors.

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P02-02`, `TICK-P02-03`
- **Blocks:** `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03`, `TICK-P07-01`
- **Concurrency Compatibility:** Runs in Wave 4.1 alongside `TICK-P04-02` and `TICK-P04-03`; coordinate merges into `public/js/data.js` sequentially per the Shared-File Collision Protocol.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/data.js`: Append verified `TfL Zone 2` (`NLC 0790`) Off-Peak & Anytime rows (with inline 15th-column single fares and validity codes) for representative stations on `WCML` (e.g. Watford Junction, Hemel Hempstead, Berkhamsted, Tring), `ECML` (Potters Bar, Hatfield, Welwyn Garden City, Stevenage, Hitchin), `BML` (Redhill, Gatwick Airport), `SWML` (Surbiton, Woking), and `WRL` (Staines, Egham, Virginia Water, Reading).
- `public/js/anomalies-data.js`: Regenerated via `npm run build:anomalies`.
- `tests/engine.test.mjs`: Update `FARES_DB.length` assertion and add multi-corridor U12 test cases.
- `README.md`: Update fare count to match `FARES_META.fareCount`.

### Out-of-Scope
- Adding new rail corridors (`GWML`, `GEML`, `SEML/HS1` — deferred to Phase 5).
- Adding Zones 1–3 (`U123`) or Zones 1–4 (`U1234`) through-tickets.

## 4. Technical Constraints & Governance Alignment
- Must append new rows at the end of `RAW_FARES` so existing positional IDs in `VERIFIED_SINGLE_FARES` and `MKC_BASELINES` remain unchanged (`ADR-0003`).
- Every new row must carry verified BR Fares data, accurate `bojOutward`/`bojReturn` flags, and inline `rowSingleFare`.
- Must preserve `ticketFulfilment === 'paper'` and `eticketAllowed === false` on all `lowOrder === 0` U12 rows.

## 5. Acceptance Criteria
1. All 6 contactless-capable corridors (`WCML`, `ECML`, `MML`, `BML`, `SWML`, `WRL`) have verified `TfL Zone 2` (`NLC 0790`) fares in `FARES_DB`.
2. Every newly added U12 row has an explicit `singleFare`, valid `validityCode`, and `ticketFulfilment === 'paper'`.
3. `FARE_ANOMALIES.zonalBeatsPayg` is regenerated and passes the exact deep-equality freshness test in `tests/engine.test.mjs`.
4. `npm run build:anomalies && npm test && npm run check` exits `0`.

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
