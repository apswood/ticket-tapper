# Ticket TICK-P09-11: Mined-only stations and journeys with a change in the calculator

## Metadata
- **Ticket ID:** `TICK-P09-11`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P09-09](./TICK-P09-09-one-change-mining.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-mined-stations-in-calculator`
- **Status:** Done (v2.5.0, 10 Dec 2026), except WK: its National Rail and Trainline pages still fail to load, so it stays unlisted (barred)

---

## 1. Context & Objectives
Deferred from TICK-P09-09 because each part is a larger change than the rest of that ticket:
- Northampton, Long Buckby, Rugby, Coventry and Birmingham New Street are mined but not in the calculator (their rows still say "Not in calculator yet"). Adding them means stations, fares and Railcard rules in `data.js`.
- Journeys with a change are mined and shown on the anomalies page, but they are not in `rail-splits-data.js`, so the calculator does not offer them yet. The split index assumes one train.
- Restriction code WK: its National Rail page would not load, so it stays unlisted in `boj-restrictions.json` (treated as barred).
- The change search splits only at the change station. Splitting within each train as well (as `bestSplit` does for direct trains) is left for TICK-P09-06.

## 2. Acceptance Criteria
- [x] The five stations are in the calculator and their mined rows open there.
- [x] Journeys with a change appear in the calculator Split tickets panel with the change station named.
- [ ] WK is read and listed (page unavailable, 10 Dec 2026).
- [x] `npm test` and `npm run check` exit `0`.
