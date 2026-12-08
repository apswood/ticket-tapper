# Ticket TICK-P07-01: Automated National Split-Ticket & Short-Start Anomaly Miner (Fares + Timetable/CIF + Routeing Guide)

## Metadata
- **Ticket ID:** `TICK-P07-01`
- **Priority:** `P3` (Feature backlog: high-value fare discovery, not a defect)
- **Task Plan / Design Reference:** Feature request (Andrew, 2026-12-08) / [ADR-0003](../adr/0003-static-generated-data-modules-and-freshness-gates.md), [ADR-0006](../adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md), [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)
- **Phase:** Phase 7 (Automated Fare Intelligence)
- **Milestone:** Milestone M7 (Automated Split-Ticket & Anomaly Mining)
- **Stream Classification:** Concurrent (Stream B — Build/Data)
- **Target Branch:** `feat/m7-phase7-split-ticket-anomaly-miner`

---

## 1. Context & Objectives
The Fare Anomalies page (`public/js/anomalies.js`, generated `anomalies-data.js`) only finds anomalies across the hand-curated corridor fares in `data.js`. With RDM Fares, Timetable (CIF) calling patterns and the Routeing Guide, a build-time script can scan every stopping pattern on the supported corridors and discover anomalies automatically:

1. **Short-start / finish-short anomalies:** a ticket from a station further out undercuts the fare from the actual origin. The miner must check whether the restriction code (and NRCoT rules) permits Break of Journey, so it only reports usable short-starts.
2. **True split-ticketing points:** NR-to-NR splits at stations the train actually calls at (not just the existing Oyster/Contactless boundary splits), honouring NRCoT 14.2 (the train must call at the split station).
3. **Operator-specific vs Any Permitted gaps:** TOC-only fares versus Any Permitted (e.g. LNR-only vs Avanti, Thameslink-only vs Southern/GTR), tied to the services that actually run.
4. **"Super-split" optimiser:** combines strategies (NR-to-NR split + Contactless/PAYG + OSI + Travelcard boundaries) to find the cheapest valid combination for a journey.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None. The two original prerequisites (cross-corridor Zones 1-2 fares, and the fare verification runbook) were dropped on 2026-12-08: the miner reads Zones 1-2 (`NLC 0790`) and all other rail fares straight from the official feed, so it does not depend on `data.js` coverage. Both tickets stay open in their own right.
- **Blocks (Downstream tickets waiting on this):**
  - None

---

## 3. Scope Boundaries & Deliverables
### In-Scope
- `scripts/mine-fare-anomalies.mjs` (build-time, zero runtime deps): load RDM Fares (flows/fares/restrictions), CIF stopping patterns for the supported corridors, and Routeing Guide permitted routes.
- Short-start/finish-short detection with Break of Journey verification per restriction code.
- NR-to-NR split detection at real calling points (NRCoT 14.2), including multi-split chains.
- TOC-only vs Any Permitted gap detection, linked to the operators running each pattern.
- Super-split optimiser combining NR splits, Contactless/PAYG legs, OSIs (`public/js/osi-data.js`) and Travelcard boundaries.
- Generated static module (e.g. `public/js/mined-anomalies-data.js`) plus `#anomalies` UI sections, each row with an "Open in calculator" action.
- Freshness gate test (as for `anomalies-data.js`) and unit tests on known cases (e.g. Luton U12 short-start, MKC LNR-only vs Avanti).

### Out-of-Scope (Explicit Non-Goals)
- Advance (quota-controlled) fares and live availability.
- Selling or booking tickets; the miner only reports options and validity rules.
- Corridors not yet in the app (added by Milestone M5 tickets first).

---

## 4. Technical Constraints & Governance Alignment
- Build-time only; the shipped site stays static (`ADR-0003`), with output sizes within the `scripts/check-site.mjs` budget (shard or lazy-load if needed).
- RDM Open Licence attribution and non-endorsement must carry through to any page using mined data (`ADR-0007`).
- Exact 5p rounding for railcard maths (`ADR-0002`).
- Every reported split must be valid under NRCoT (calls at split station, restriction codes, Break of Journey), and the rule each relies on must be shown to the user.

---

## 5. Acceptance Criteria
- [x] The miner runs from `npm run build:mined-anomalies` and regenerates a deterministic output module.
- [x] Short-start results show whether Break of Journey is permitted, and exclude ones where it is not.
- [x] Split results only include stations the chosen train calls at.
- [x] TOC-only vs Any Permitted gaps are listed with the operators involved.
- [x] The super-split optimiser returns a cheapest combination, at least as cheap as the calculator's existing best strategy, for a fixed set of regression journeys.
- [x] `npm test`, `npm run check` and the ticket-queue verifier exit `0`.

---

## 6. Verification Method & Commands
```bash
npm run build:mined-anomalies
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
