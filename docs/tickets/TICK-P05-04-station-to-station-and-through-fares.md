# Ticket TICK-P05-04: Add station-to-station and cross-London direct rail fares

## Metadata
- **Ticket ID:** `TICK-P05-04`
- **Priority:** `P3`
- **Task Plan / Design Reference:** `docs/adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md`
- **Phase:** `Phase 5`
- **Milestone:** `M5`
- **Stream Classification:** `Sequential (Stream A)` (`Stream A — Core/Engine`)
- **Target Branch:** `feat/m5-phase5-station-to-station-fares`

## 1. Context & Objectives
`FARES_DB` priced journeys to London only, so a trip such as Kings Langley to Watford Junction had no direct fare and fell back to the London contactless cap.

**Objectives:**
1. Add direct walk-up returns, with a one-way price, between stations on the same line.
2. Add every Thameslink through pair (MML to BML) and the Elizabeth line through pairs (GWML to GEML).

## 2. Dependencies & Execution Order
- **Input Prerequisites:** None
- **Blocks:** None
- **Concurrency Compatibility:** Appends to `public/js/data.js` and regenerates `public/js/anomalies-data.js`; serialize with other writers of those files.

## 3. Scope Boundaries & Deliverables
### In-Scope
- `public/js/data.js`: 1,003 appended fare rows, `ROUTE_META.XR`, `through` / `core` fields on `TL` and `XR`.
- `public/js/engine.js`, `public/js/corridor-svg.js`, `scripts/verify-fares.mjs`: read the through route from `ROUTE_META` instead of hard-coding `TL`.
- `tests/engine.test.mjs`, `README.md`, `public/js/anomalies-data.js`.

### Out-of-Scope
- Travelcard, PAYG and Zones 1-2 rows for the new pairs.
- Period (1-month) returns.

## 4. Technical Constraints & Governance Alignment
- Rows are appended only, because `VERIFIED_SINGLE_FARES` ids are positional.
- Only stations on one line are paired. Tunbridge Wells is not paired with Ashford, and Ebbsfleet is paired only on HS1.

## 5. Acceptance Criteria
1. Kings Langley to Watford Junction returns a direct `WCML` fare.
2. Every MML x BML outer pair has a direct fare, and Reading to Shenfield resolves to `XR`.
3. `npm run build:anomalies && npm run verify:fares && npm test && npm run check` exits `0`.

## 6. Verification Method & Commands
```bash
npm run build:anomalies
npm run verify:fares
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```

## 7. Implementation Notes (Done, Dec 2026)
- Source: RDM fares feed, travel date 08/12/2026. Rows per route: WCML 129, ECML 134, MML 142, BML 51, SWML 111, PDL 12, WRL 78, GWML 54, GEML 35, SEML 21, HS1 2, TL 211, XR 23.
- A route-restricted fare is listed only where it undercuts the same ticket on any permitted route.
- One-way price: the matching day single, else the Anytime Day Single, never more than the return.
- `XR` covers the Elizabeth line ends only (Reading to Ealing Broadway, and Romford / Shenfield). Other GWML to GEML pairs still resolve to `MISMATCH`. `XR` has no PAYG rows.
- **The new rows were not checked against the BRFares site.** Its pages now draw fares only after a browser bot check. Instead, 110 older rows that had been read from BRFares were compared with the same feed loader, and all 110 matched.
- Known limit: for a one-way trip, older London rows without a stored single are priced as half the return. Against the new real singles this can overstate a "finish short" saving.
