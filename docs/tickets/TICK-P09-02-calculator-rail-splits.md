# Ticket TICK-P09-02: Show every rail split in the calculator

## Metadata
- **Ticket ID:** `TICK-P09-02`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P07-01](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-calculator-rail-splits`
- **Status:** Done (8 Dec 2026), committed locally on `main`, not pushed. Started before `TICK-P09-01`, at Andrew's request.

---

## 1. Context & Objectives
This is the biggest gap. The miner finds 1,161 splits over 185 journeys, but the anomalies page shows the top 25, and the calculator never offers a split between two train tickets. The smallest published saving is £20.60, so a £7.60 saving at Bletchley never appears.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-01`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-03`
  - `TICK-P09-04`
  - `TICK-P09-06`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Miner writes every split it trusts to a generated index, divided by corridor and loaded only when needed.
- Calculator gets a "Split tickets" option for the chosen journey, showing each ticket, where the train must call, and an example train each way.
- Where contactless works but its price is unknown, the miner currently drops the split (77 of 243 peak returns in the probe). Show these with a "compare with contactless" note, and fill in the missing prices where TfL publishes them.
- "Open in calculator" on the anomalies page leads to the same split.

### Out-of-Scope (Explicit Non-Goals)
- New kinds of split (later tickets).

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] Watford Junction to Milton Keynes, off-peak single, offers the split at Bletchley: £15.90 instead of £23.50.
- [x] Off-peak day return on the same journey does not offer it (£27.20 against £23.60).
- [x] Page load size is unchanged until a journey is priced.
- [x] `npm test` and `npm run check` exit `0`.

---

### Result
- 1,438 splits on 425 one-way journeys, in one file (21 KB gzipped) and not divided by corridor, because it is small. 1,374 showed in the calculator (June check); the count varies with the month.
- 24 of the 25 published split anomalies show. London Bridge to Peterborough peak return does not, because another through ticket in that period costs no more.
- Where the contactless price is unknown, the card says to check it first. Those prices have not been filled in from TfL.
- With a Railcard selected, the card only gives the adult price and offers to switch. Railcard prices are `TICK-P09-04`.
- Covers weekday day returns and singles. Counts predate the extra direct fares being added to `data.js`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
