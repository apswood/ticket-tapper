# Ticket TICK-P06-04: Multi-Terminus "Next Valid Train" & Quickest Journey Planner

## Metadata
- **Ticket ID:** `TICK-P06-04`
- **Priority:** `P1` (High-priority flagship feature: quickest-now / chosen-time multi-terminus journey planning e.g. `(STP | KGX | MOG) -> WGC` with live restriction validity)
- **Task Plan / Design Reference:** Task 6.4 / [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)
- **Phase:** Phase 6 (Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding)
- **Milestone:** Milestone M6 (Live Rail Data, Multi-Terminus Planner & Cross-London Pathfinding)
- **Stream Classification:** Critical Path
- **Target Branch:** `feat/m6-phase6-multi-terminus-journey-planner`

---

## 1. Context & Objectives
Commuters travelling from central London often have multiple viable London termini for the same destination — for example, **St Pancras (`STP`), King's Cross (`KGX`), or Moorgate (`MOG`) → Welwyn Garden City (`WGC`)**, or **Euston / Watford**, **Victoria / London Bridge / Blackfriars → Brighton**. Build a **Multi-Terminus Journey Planner & Live Restriction Checker** (`public/js/journey-planner.js`) that:
1. Evaluates multiple candidate London termini simultaneously (`origins: ['STP', 'KGX', 'MOG']` → `WGC`) either **"Right now" (live `/api/departures`)** or **at a user-selected departure time (`HH:MM`, weekday/weekend)**.
2. Ranks candidate departures by **Quickest arrival** (factoring optional interchange/walk offset per terminus + estimated delay/cancellation) vs **Cheapest valid ticket** (checking `rdm-restrictions.js` validity windows & whether the train calls at any required split/short-start station).
3. Surfaces clear National Rail & Rail Delivery Group attribution, `generatedAt` timestamp, and `"as is"` disclaimer whenever live or timetable data is shown.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P06-02`, `TICK-P06-03`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P08-01` (Next fastest expanded view & live dashboard; M6 capability itself is delivered)
  - `TICK-P08-02` (calculator planner link follows To; crossover hint names the station)
- **Concurrency Compatibility:**
  - Can run concurrently with: `TICK-P06-05`
  - Cannot run concurrently with: tickets editing `public/js/journey-planner.js`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/journey-planner.js`: Pure ESM planner module with:
  - `MULTI_TERMINUS_GROUPS` presets (e.g. `WGC` ← `['KGX', 'MOG', 'STP']`, `BTN`/`HHE`/`TBW` ← `['VIC', 'LBG', 'BFR', 'STP']`, `SAC`/`LTN`/`BDM` ← `['STP', 'ZFD', 'BFR']`, `WAT`/`WOK`/`BSK` ← `['WAT', 'CLJ']`).
  - `rankMultiTerminusDepartures({ origins, destination, departuresByOrigin, departTime, dayType, railcard, fareOptions, walkMinutesByOrigin })`: ranks trains by earliest arrival (**Quickest**) and lowest valid fare (**Cheapest Valid**), flags restriction-code validity (`isRestrictionValidAt`), flags split-station calls, excludes cancelled services (with explicit status), and computes time-vs-saving callouts (e.g. *"Take 09:14 from KGX instead of 08:52 from MOG: arrives +19 min later, saves £7.40"*).
  - `fetchLiveMultiTerminus(origins, destination)`: calls `/api/departures?origins=...&to=...` with graceful fallback to scheduled/offline guidance when live API is unconfigured or offline.
- `tests/journey-planner.test.mjs`: Comprehensive unit tests including `(STP | KGX | MOG) -> WGC` live & scheduled time-of-day scenarios, cancelled train filtering, restriction-code boundary crossover (Peak → Off-Peak), split-station call verification, and attribution enforcement.
- Lightweight UI hook in `public/index.html` / `public/js/app.js` (respecting the 95 KB `app.js` budget by keeping planner logic in `public/js/journey-planner.js`) + `public/sw.js` precache update.

### Out-of-Scope (Explicit Non-Goals)
- Cross-London Zone 1 avoidance Dijkstra pathfinding (`TICK-P06-05`).
- Delay Repay claim submission.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies; keep `public/js/app.js` under the 95 KB budget (`scripts/check-site.mjs`).
- Must display National Rail & Rail Delivery Group attribution, non-endorsement, `generatedAt`, and `"as is"` notice ([ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)).
- All rendered HTML strings must be sanitised with `escapeHtml()`.

---

## 5. Acceptance Criteria
- [ ] `rankMultiTerminusDepartures` accurately ranks `(STP | KGX | MOG) -> WGC` options for both live departures and user-specified departure times, identifying both **Quickest** and **Cheapest Valid** trains.
- [ ] Cancelled trains are clearly marked and never selected as the recommended quickest option.
- [ ] Restriction-code crossover (e.g. waiting 15 minutes for Off-Peak / Super Off-Peak) surfaces exact £ saving and arrival time delta.
- [ ] `node --test tests/journey-planner.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/journey-planner.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
