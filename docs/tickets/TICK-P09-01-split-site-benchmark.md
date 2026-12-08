# Ticket TICK-P09-01: Benchmark our splits against other split-ticket sites

## Metadata
- **Ticket ID:** `TICK-P09-01`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P07-01](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream F (QA/Testing)
- **Target Branch:** `test/m9-phase9-split-benchmark`
- **Status:** Proposed (8 Dec 2026). Waiting for Andrew's go-ahead.

---

## 1. Context & Objectives
Andrew sees splits on other sites that our app does not show. We need a fixed list of those, so each later ticket can be judged by how many it closes.

No live comparison with another site has been run yet. The misses in the plan come from our own code and the official fares.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-02`
  - `TICK-P09-03`
  - `TICK-P09-04`
  - `TICK-P09-05`
  - `TICK-P09-06`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `tests/fixtures/split-benchmark.json`: about 40 journeys across every corridor, covering singles, returns, peak, mixed, weekend and Railcard trips. Start with the ones Andrew has seen.
- For each: journey, date, trains, through price, split stations, tickets and price shown by the other site, and the date checked.
- `npm run benchmark:splits`: for each row, prints found, missed or beaten, with the reason for a miss. Rows that use Advance tickets are marked "cannot match" and left out of the score.

### Out-of-Scope (Explicit Non-Goals)
- Automated scraping of other sites. Check their terms and collect rows by hand.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [ ] At least 40 rows, with at least 3 per corridor.
- [ ] Every miss has a reason.
- [ ] The score is recorded here before TICK-P09-02 starts.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
