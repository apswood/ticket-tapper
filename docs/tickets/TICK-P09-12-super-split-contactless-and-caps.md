# Ticket TICK-P09-12: Contactless, Day Travelcards and daily caps in the super-split

## Metadata
- **Ticket ID:** `TICK-P09-12`
- **Priority:** `P3`
- **Task Plan / Design Reference:** [Super-split plan](../super-split-plan.md). Remaining parts of [TICK-P09-06](./TICK-P09-06-full-super-split.md)
- **Phase:** Phase 9 (Super-Split)
- **Milestone:** Milestone M9 (Super-Split)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m9-phase9-super-split-contactless`
- **Status:** Open (logged 10 Dec 2026)

---

## 1. Context & Objectives
TICK-P09-06 (v2.5.0) added tickets from further back or past the split station, a Zones 1-2 ticket as the last part and the simplest option within 50p. Still to do:
- Contactless pay as you go starting from any station on the train where it is accepted, not only the ten listed hubs. Say plainly when the passenger must leave the train to touch in.
- A Day Travelcard (Zones 1-6) as the last part.
- Daily caps when the traveller makes several London trips in a day.

## 2. Acceptance Criteria
- [ ] Each of the three appears in the mined combinations where it is cheapest, with its rule.
- [ ] Never dearer than any option the calculator or miner already finds.
- [ ] `npm test` and `npm run check` exit `0`.
