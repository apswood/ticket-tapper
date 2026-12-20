# Ticket TICK-P13-13: End-to-end QA, accessibility, responsive screenshots and regression gate

## Metadata
- **Ticket ID:** `TICK-P13-13`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md), [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream F (QA/Testing)
- **Target Branch:** `test/m13-e2e-qa-a11y-regression`

---

## 1. Context & Objectives
Independent end-to-end quality, usability, accessibility, and UK rail tariff regression gate after M13 integration. Proves that the **08:12 phone commuter** journey, all three travel modes (intra-London, cross-London, cross-corridor), smart walking & Convenience Cost UX, duplicate station disambiguation, and `docs/design-rules.md` requirements all work seamlessly across real viewports and themes.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-12`
- **Blocks (Downstream tickets waiting on this):**
  - None (Milestone M13 release gate)

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `tests/fixtures/z16-journeys.json` (new): curated regression fixture matrix covering:
  - **Intra-London:** `Stratford -> Canary Wharf`, `Richmond -> Balham`, `Wimbledon -> Camden Town`, `Heathrow -> Zone 1`, `Croydon -> Bank`, `Putney -> Euston` (via Z1 vs avoiding Z1 + Pink Reader).
  - **Dual-zone boundaries:** `1/2`, `2/3`, `3/4`, `5/6`, `notVia1` vs `via1`.
  - **Railcard & capping:** `floorTo5p` boundaries, July/August `16–25` exemption, Senior/Disabled Oyster off-peak caps, Mon–Sun weekly excl. Z1.
  - **Cross-London & through lines:** `EAL -> LST` (Elizabeth line), Thameslink core (`SAC -> GTW`, `BFR -> ECR`).
  - **Cross-corridor:** `Reading -> Chelmsford`, `Guildford -> Milton Keynes Central`, `Bromley South -> Watford Junction`, `Stevenage -> Brighton`.
  - **Walking & Thames-barrier negative cases:** `Putney -> East Putney`, `Chiswick -> Kew Gardens` (blocked/detoured), `Barnes -> Putney Bridge` (blocked/detoured), `Greenwich` DLR vs North Greenwich, `Euston <-> King's Cross` free walk, `w=0|5|10|15|20`, step-free slower pace.
  - **Duplicate & apostrophe-free queries:** `"kings cross"`, `"earls court"`, `"shepherds bush"`, `Edgware Road`, `West Hampstead`, `Bethnal Green`, `Paddington`, `Hammersmith`, `Battersea Power Station`.
- `tests/m13-regression.test.mjs` (new): runs the full `z16-journeys.json` matrix verifying prices, caps, provenance enums, OSI media rules (`contactless`/`oyster`/`paper`), no silent clamping/fallbacks, and worst-case latency (`< 50 ms`).
- `tests/ui.smoke.mjs`: extend headless CDP browser smoke & a11y suite with M13 scenarios:
  - 5-second commuter flow (`Stratford -> Canary Wharf` in `<= 3` taps, verdict + provenance pill visible above the fold).
  - Max walk presets (`0/5/10/15/20`), `Use station` + `Undo`, `localStorage` persistence + URL `w` param roundtrip.
  - Cross-corridor journey renders itinerary (zero `MISMATCH` dead-end).
  - Duplicate station qualifier disambiguation + apostrophe-free search + zero-query recents preserving `fromTflName`/`toTflName`.
  - Responsive zero-sideways-scroll & screenshot capture checks at **`360`, `412`, `768`, `1024`, `1440 px`**, **light & dark** themes, WCAG AA contrast spot-checks, `>= 44×44 px` coarse targets, `prefers-reduced-motion`, and plain-English prose audit (zero `NLC`/`RSPS5045`/`CCST`/`NRCoT`/`TOC`/`LU` in main prose).

### Out-of-Scope (Explicit Non-Goals)
- Fixing application code directly inside the QA ticket (defects found must be filed back to the owning module's branch/follow-up ticket!).
- Editing `src/departures.js` or `scripts/check-site.mjs` (`TICK-P13-14`).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime npm deps (uses existing Node 22 + CDP harness in `tests/ui.smoke.mjs`).
- Bind non-conflicting local preview ports (`--port 8788` etc.) and clean up servers on exit.
- Attach before/after screenshots at `412` and `1440 px` (light & dark) to the release PR checklist (`docs/design-rules.md` §11).

---

## 5. Acceptance Criteria
- [ ] `tests/m13-regression.test.mjs` passes 100% of `tests/fixtures/z16-journeys.json` (including negative Thames-crossing tests and `< 50 ms` latency).
- [ ] `npm run test:ui` passes all M13 scenarios across `360`, `412`, `768`, `1024`, and `1440 px` in light & dark modes with zero sideways page scroll and zero console errors.
- [ ] Plain-English copy audit and `docs/design-rules.md` §11 PR checklist complete with zero unresolved blockers.
- [ ] `npm test`, `npm run check`, `npm run check:dist`, and `npm run test:ui` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/m13-regression.test.mjs
npm run test:ui
npm test
npm run check
npm run check:dist
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
