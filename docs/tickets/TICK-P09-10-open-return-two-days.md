# Ticket TICK-P09-10: Suggest an open return when it beats two singles on different days

## Metadata
- **Ticket ID:** `TICK-P09-10`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-follow-ups`
- **Status:** Done (v2.4.0, 9 Dec 2026)

---

## 1. Context & Objectives
Andrew found Milton Keynes to Euston costs less as one open return (out one day, back another) than as a single each day. The calculator should gently suggest it, in the Season & Flexi Season box, and the miner should find every pair where two singles cost more than an open return.

## 2. Deliverables
- `engine.js` returns `openReturnTip` for single journeys over 2 or more days when an Open Return is at least 10p cheaper than two singles.
- `season-callout.js` shows the tip, with a note that it only helps if the passenger really does come back by train.
- The miner has an `openReturns` bucket (day returns excluded, checked against contactless both ways, London journeys only) and a new tab on the anomalies page.

## 3. Acceptance Criteria
- [x] Milton Keynes Central to London Euston shows the open return tip (`tests/open-return.test.mjs`).
- [x] The mined data holds an Euston to Milton Keynes open return (`tests/miner.test.mjs`).
