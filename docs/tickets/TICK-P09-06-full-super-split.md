# Ticket TICK-P09-06: One search for the full super-split

## Metadata
- **Ticket ID:** `TICK-P09-06`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Follow-up to [TICK-P07-01](./TICK-P07-01-national-split-ticket-short-start-anomaly-miner.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-full-super-split`
- **Status:** Done (v2.5.0 and, for the parts moved to TICK-P09-12, v2.6.0)

---

## 1. Context & Objectives
Today each trick is searched separately. The current "cheapest combination" only joins rail splits to a Tube or pay as you go leg at ten listed stations. It cannot use a ticket from further out as one part of a split, a Day Travelcard as the last part, or a ticket that runs past the split station.

A forum example of the last kind uses a Milton Keynes to Bow Brickhill ticket for the Milton Keynes to Bletchley part.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-01`
  - `TICK-P09-02`
  - `TICK-P09-03`
  - `TICK-P09-04`
  - `TICK-P09-05`
  - `TICK-P09-07`
  - `TICK-P09-08`
  - `TICK-P09-09`
  - `TICK-P09-11`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P09-12`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- One search per journey over train tickets, tickets from or to further out (only where break of journey is allowed), tickets that run past the split station, Zones 1-2 tickets, Day Travelcards and contactless.
- Start contactless from stations outside the zones too. Say plainly when you must leave the train to touch in.
- Daily caps when the traveller makes several London trips.
- Show the simplest option within 50p of the cheapest, so nobody carries four tickets to save 10p.
- List the rule each part relies on, and the risk if a train is missed.

### Out-of-Scope (Explicit Non-Goals)
- Advance tickets. Prices and availability need a live booking feed we do not have.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] Never dearer than any option the calculator or miner already finds.
- [x] Every part is valid on the example trains.
- [x] Benchmark score recorded, with the remaining misses explained.
- [x] `npm test` and `npm run check` exit `0`.

---

### What v2.5.0 delivers
- Split parts can use tickets printed from up to 3 stops further back or to 3 stops further on, or to a station a stop or two past the split on another line (the ticket must go via the split station). Only where break of journey is allowed, and valid on both the stretch ridden and the one printed.
- A Zones 1-2 rail and Tube ticket as the last part, from any station the train calls at.
- The fewest tickets within 50p of the cheapest is offered alongside the cheapest (never instead, so nothing gets dearer).
- Rules name the split stations, break of journey, and when a missed train may not be covered.
- Benchmark: 34 / 42 (found 32, beaten 2). The 8 misses: 4 weekend references where no weekend split is found on the sampled Saturday trains (Stevenage, Brighton, Guildford, Ebbsfleet); 3 with a Railcard where no split is found or ours is dearer (Luton with Network Railcard £22.30 against £17.50, Basingstoke with Network Railcard, Oxford with 16-25); and the Ashford International to St Pancras peak single on HS1, where no split is found.

Moved to TICK-P09-12: contactless from stations outside the zones (with "leave the train to touch in"), Day Travelcards (Zones 1-6) as the last part, and daily caps over several London trips.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
```
