# Ticket TICK-P09-01: Benchmark our splits against other split-ticket sites

## Metadata
- **Ticket ID:** `TICK-P09-01`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P07-01](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream F (QA/Testing)
- **Target Branch:** `test/m9-phase9-split-benchmark`
- **Status:** Done (9 Dec 2026)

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
- [x] At least 40 rows, with at least 3 per corridor.
- [x] Every miss has a reason.
- [x] The score is recorded here before TICK-P09-02 starts.
- [x] `npm test` and `npm run check` exit `0`.

---

### Baseline Score (9 Dec 2026)
- **Fixture:** `tests/fixtures/split-benchmark.json` (45 journeys across all 13 corridors in `ROUTE_META`, >= 3 per corridor)
- **Command:** `npm run benchmark:splits` (`scripts/benchmark-splits.mjs`)
- **Score:** `30 / 42` scorable (`71.4%`) — `found=30`, `beaten=0`, `missed=12`, `cannot-match=3` (Advance rows excluded from score)
- **Miss breakdown:**
  - `weekend-not-mined`: 4 (targets `TICK-P09-03`)
  - `railcard-not-priced`: 3 (targets `TICK-P09-04`)
  - `no-split-found`: 2 (`EUS-BLY` peak return for `TICK-P09-03`, `AFK-STP` HS1 single)
  - `station-outside-app`: 2 (`NMP-EUS`, `RUG-EUS` for `TICK-P09-05`)
  - `mixed-day-not-mined`: 1 (`MKC-WFJ` Peak Out, Evening Back for `TICK-P09-03`)

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
