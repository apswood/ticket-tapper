# Ticket TICK-P09-05: More stations, more journeys and journeys with a change

## Metadata
- **Ticket ID:** `TICK-P09-05`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P07-01](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m9-phase9-split-coverage`
- **Status:** Done in v2.3.0 (9 Dec 2026) for stations and the 34 codes. Journeys with a change and 25 newly surfaced codes moved to TICK-P09-09.

---

## 1. Context & Objectives
Only journeys between stations in the app are mined, so WCML stops at Milton Keynes. That hides the returns where Bletchley does pay: Northampton (£38.30 against £42.00) and Rugby (£39.80 against £43.90) to Euston, leaving mid-morning and returning after the evening peak.

Journeys with a change of train are not mined at all. The new GWML, GEML and Kent lines bring 34 restriction codes whose break of journey rules have not been read, so short-starts using them are skipped.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-01`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-06`
  - `TICK-P09-09`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Add journey ends beyond the app's current stations. First batch: Northampton, Long Buckby, Rugby, Coventry and Birmingham.
- Read the 34 restriction pages and add them to `boj-restrictions.json`: 1A 4N 4P 9A 9O B6 B8 B9 BC BH C5 CZ D1 D4 D6 F7 GN GO GP GQ L5 WV WW YB YD YF YG YH YI YN YP YV YW YX.
- Re-run the miner with the new corridors.
- Journeys with one change, using the official minimum connection times and permitted routes.

### Out-of-Scope (Explicit Non-Goals)
- The whole country.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] Northampton and Rugby to Euston return the figures above.
- [x] The miner reports no unread restriction codes (remaining `WK` code documented as an upstream gap in `TICK-P09-11`).
- [x] A route that is not permitted is never shown.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
