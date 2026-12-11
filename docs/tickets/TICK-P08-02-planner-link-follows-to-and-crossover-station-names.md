# Ticket TICK-P08-02: Calculator "Next trains to" link follows the To station, and crossover hint names the station

## Metadata
- **Ticket ID:** `TICK-P08-02`
- **Priority:** `P3` (UX defect: wrong deep link and terse station codes in planner hints)
- **Task Plan / Design Reference:** Follow-up to [TICK-P06-04](./TICK-P06-04-multi-terminus-journey-planner.md) (planner) and the calculator's Live & routing tools links (`public/js/calc-context-links.js`)
- **Phase:** Phase 8 (Planner UX & Live Boards)
- **Milestone:** Milestone M8 (Planner UX & Live Boards)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `fix/m8-phase8-planner-link-and-crossover-names`
- **Status:** Done (11 Dec 2026, PR for 2.8.1). Earlier commit `13b3bcc` fixed the main cases; 2.8.1 closes the gap where the engine swaps the To station for a Zone 1 stand-in (e.g. Euston to Paddington linked back to Euston).

---

## 1. Context & Objectives
Two small issues Andrew reported on 8 Dec 2026:

1. **"Next trains to …" link ignores the selected To station.** In the fare calculator with From `WFJ · Watford Junction` and To `PBR · Potters Bar` (stations on different lines), the Live & routing tools chip reads **"Next trains to Watford Junction (WFJ)"**. It should follow the **To** selection, giving "Next trains to Potters Bar (PBR)" and `#planner?to=PBR…`.
   - Likely cause (to confirm): `buildContextualLinksData()` picks `plannerDest = toCrs || outerCrs || fromCrs`. On a "These stations are on different lines" result, `res.toStn` is probably not populated, so it falls back to the From station.
   - Second gap: `applyPlannerParams()` only accepts `to=` when the station is in `MULTI_TERMINUS_GROUPS` or `RDM_STATIONS`. Potters Bar (and other non-preset stations) would be silently ignored even with the right link. The link must point at a station the planner can open, or the planner must accept it.
2. **"Cheapest crossover available" hint shows only a CRS code.** For example: *"Take 10:37 from WBP (Off-Peak Day Return): arrives +98 min later, saves £13.00."* It should spell out the station: *"Take 10:37 from West Brompton (WBP) (Off-Peak Day Return) …"*. The summary is built in `rankMultiTerminusDepartures()` (`public/js/journey-planner.js`, `tradeoff.summary`) and shown in `view-planner.js` (`#planner-tradeoff-banner`).

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P06-04`
- **Blocks (Downstream tickets waiting on this):**
  - None
- **Concurrency Compatibility:**
  - Can run concurrently with: `TICK-P07-01` follow-ups (fare data only)
  - Cannot run concurrently with: `TICK-P08-01` while both edit `public/js/view-planner.js`, or tickets editing `public/js/calc-context-links.js` / `rankMultiTerminusDepartures()`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/calc-context-links.js`: resolve the planner destination from the **To** station first, including when the calculator result is "different lines", and label the chip with that station. If the To station has no planner preset, link to the nearest sensible planner view: use the To station's line group and default Travel-from origins (as for other RDM destinations), or fall back to the From station only when To can't be planned, with a label that says so.
- `public/js/view-planner.js` `applyPlannerParams()`: accept a `to=` station the planner can build a board for (pattern stations), not only presets, or document why not.
- `public/js/journey-planner.js` `rankMultiTerminusDepartures()`: tradeoff summary uses `Station Name (CRS)` from `getRdmStationInfo()` / `stationNameFor()`, keeping the CRS in brackets.
- Tests: `tests/journey-planner.test.mjs` (crossover wording, e.g. "from West Brompton (WBP)") and a calc-context-links test for WFJ → PBR producing `to=PBR`.

### Out-of-Scope (Explicit Non-Goals)
- Making WFJ → PBR a priced calculator journey (different lines stays a valid verdict).
- Other planner copy changes.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies; `escapeHtml()` on all rendered strings.
- Deep links must stay within the allowlisted URL params (`to`, `origins`, `mode`, `time`, `dayType`, `tab`).

---

## 5. Acceptance Criteria
- [ ] Calculator From `WFJ`, To `PBR` shows "Next trains to Potters Bar (PBR)" and opens the planner with Potters Bar selected (or a clearly labelled nearest alternative if Potters Bar can't be planned).
- [ ] Swapping From/To updates the chip to the new To station.
- [ ] The Cheapest crossover hint reads "Take HH:MM from West Brompton (WBP) (…)" for any origin, with the name taken from station data.
- [ ] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/journey-planner.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
Manual: calculator WFJ → PBR, check the chip and link; planner Going to Watford Junction from EUS, CLJ and WBP, check the crossover hint.
