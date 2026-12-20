# Ticket TICK-P12-01: Add Waterloo - Windsor & Eton Riverside (WNR) fares and SWR London commuter planner routes

## Metadata
- **Ticket ID:** `TICK-P12-01`
- **Priority:** `P1`
- **Task Plan / Design Reference:** Milestone M12 SWR London Commuter Expansion (requested 16 Dec 2026); follows [TICK-P06-04](./TICK-P06-04-multi-terminus-journey-planner.md) & [TICK-P09-11](./TICK-P09-11-mined-stations-in-calculator.md)
- **Phase:** Phase 12 (SWR London Commuter Expansion)
- **Milestone:** Milestone M12 (SWR London Commuter Expansion)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m12-swr-windsor-commuter`
- **Status:** Done (17 Dec 2026)

---

## 1. Context & Objectives
South Western Railway coverage in the calculator and planner currently stops at `SWML` (Waterloo to Basingstoke), `PDL` (Waterloo to Guildford via Woking), and `WRL` (Waterloo to Reading via Staines). Key SWR London commuter branches are missing:
- Waterloo to Windsor & Eton Riverside (`WNR`, `DAT`, `SNY`, `WRY`) — Contactless extends past Staines to Windsor while Oyster ends at Feltham.
- Hounslow Loop (`BNI`, `CHK`, `KWB`, `BFD`, `SYL`, `ISL`, `HOU`, `WTN`), Kingston Loop & Shepperton (`KNG`, `TED`, `SHP`), Hampton Court (`HMC`), Chessington South (`CSS`), Epsom/Dorking (`EPS`, `LHD`, `DKG`), Cobham line (`CLG`, `OXS`, `CSD`, `HSY`), Staines-Chertsey (`CHY`, `ASN`), and Alton via Aldershot (`AHV`, `AHT`, `FNH`, `AON`).

This ticket delivers verified `WNR` corridor calculator fares/caps and wires all 10 SWR London commuter branches into the journey planner and `RDM_STATIONS` registry.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P12-02`
  - `TICK-P12-03`
  - `TICK-P12-04`
- **Concurrency Compatibility:**
  - Cannot run concurrently with tickets editing `public/js/data.js`, `public/js/line-patterns.js`, `public/js/journey-planner.js`, or `public/js/rdm-stations.js`.

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/line-patterns.js`: Fix `Ashford (Surrey)` CRS (`ASF` -> `AFS`) and add 10 SWR commuter `LINE_PATTERNS` (`swr-wnr`, `swr-hou`, `swr-kng`, `swr-shp`, `swr-hmc`, `swr-css`, `swr-dkg`, `swr-cob`, `swr-chy`, `swr-aon`).
- `scripts/sync-rdm-knowledgebase.mjs` & `public/js/rdm-stations.js`: Add 17 SWR commuter hubs (`WNR`, `DAT`, `SNY`, `WRY`, `TWI`, `HOU`, `KNG`, `TED`, `SHP`, `HMC`, `CSS`, `EPS`, `LHD`, `DKG`, `CHY`, `AHT`, `FNH`).
- `public/js/journey-planner.js` & `public/js/planner-fares.js`: Register SWR commuter destinations in `EXTRA_DESTINATIONS` and rebuild `planner-fares.js`.
- `scripts/gen-swr-commuter-fares.mjs` & `public/js/data.js`: Add `WNR` corridor (`Wraysbury`, `Sunnymeads`, `Datchet`, `Windsor & Eton Riverside`, plus shared `WAT`, `FEL`, `SNS`), verified RDM walk-up/U12/Travelcard/Contactless/Season fares, and PAYG caps.
- `public/index.html`, `public/js/anomalies-data.js`, `tests/engine.test.mjs`, `tests/journey-planner.test.mjs`: Wire `WNR` filter chips, regenerate anomalies data, and add unit tests.

### Out-of-Scope (Explicit Non-Goals)
- Calculator fare tables for Kingston/Shepperton/Hampton Court/Chessington (`TICK-P12-02`) and Epsom/Dorking/Cobham/Aldershot (`TICK-P12-03`).
- Full anomaly miner & explainer rebuild (`TICK-P12-04`).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, vanilla ES modules, strict `script-src 'self'` CSP, and ADR-0007 National Rail / Rail Delivery Group attribution.
- Keep `dist/` index boot load within the 30-request / 220 KB gzipped budget enforced by `scripts/check-site.mjs --dist`.
- Keep all CRS codes matching `data/timetable_full/` and `data/fares_full/`.

---

## 5. Acceptance Criteria
- [x] `Windsor & Eton Riverside (WNR)` is selectable and priced cleanly in the calculator for Anytime, Off-Peak, Travelcard, Contactless PAYG, Season, and Railcards.
- [x] All 10 new SWR commuter `LINE_PATTERNS` resolve in `findPatternsBetween` and appear in the planner.
- [x] `npm run verify:fares`, `npm test`, `npm run check`, `npm run build`, `npm run check:dist`, and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run verify:fares
npm test
npm run check
npm run build
npm run check:dist
npm run test:ui
```
