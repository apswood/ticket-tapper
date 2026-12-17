# Ticket TICK-P09-12: Contactless, Day Travelcards and daily caps in the super-split

## Metadata
- **Ticket ID:** `TICK-P09-12`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Remaining parts of [TICK-P09-06](./TICK-P09-06-full-super-split.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-super-split-contactless`
- **Status:** Done (v2.6.0, 11 Dec 2026)

---

## 1. Context & Objectives
TICK-P09-06 (v2.5.0) added tickets from further back or past the split station, a Zones 1-2 ticket as the last part and the simplest option within 50p. Still to do:
- Contactless pay as you go starting from any station on the train where it is accepted, not only the ten listed hubs. Say plainly when the passenger must leave the train to touch in.
- A Day Travelcard (Zones 1-6) as the last part.
- Daily caps when the traveller makes several London trips in a day.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P09-06`
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- Extend super-split combinations to start contactless pay as you go at any calculator station on the train that accepts contactless, noting plainly when the passenger must leave the train to touch in.
- Support a Day Travelcard (Zones 1-6) as the last part of a super-split combination.
- Model Zones 1-2 daily cap comparisons when extra London Tube trips are taken in a day.

### Out-of-Scope (Explicit Non-Goals)
- Advance tickets or live booking feeds.

---

## 4. Technical Constraints & Governance Alignment
- Build-time mining and static files only. No runtime dependencies.
- The train must call at every split station (National Rail Conditions of Travel 14.2). If a rule cannot be checked, leave the split out.
- Keep the National Rail and Rail Delivery Group attribution wherever this data is shown.

---

## 5. Acceptance Criteria
- [x] Each of the three appears in the mined combinations where it is cheapest, with its rule.
- [x] Never dearer than any option the calculator or miner already finds.
- [x] `npm test` and `npm run check` exit `0`.

### What v2.6.0 delivers
- **Contactless from outside the zones:** rail to any calculator station on the train that takes contactless, then pay as you go (rail and Tube) from there. The rule says plainly that you must get off to touch in and take the next train.
- **Day Travelcard (Zones 1-6) as the last part:** from any station the train calls at, valid on the example trains both ways.
- **Daily caps:** each combination says when, with 2 more Tube trips that day, a Travelcard option works out cheaper. The other options are costed at the least they could cost, counting pay as you go already spent towards the Zones 1-2 daily cap, so the suggestion is never wrong in the Travelcard's favour.
- Real data, 11 Dec 2026: 7 combinations now start contactless outside the zones and 4 carry the Travelcard suggestion (for example Reading and Didcot Parkway). No Travelcard last part is the cheapest on its own yet. Benchmark unchanged at 34 / 42.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
