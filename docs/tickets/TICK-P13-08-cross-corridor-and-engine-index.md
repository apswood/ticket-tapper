# Ticket TICK-P13-08: Cross-corridor composition engine, `FARES_DB` indexing and URL safety

## Metadata
- **Ticket ID:** `TICK-P13-08`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0006](../adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md), [ADR-0002](../adr/0002-exact-floor-5p-railcard-currency-math.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m13-cross-corridor-and-engine-index`

---

## 1. Context & Objectives
`public/js/engine.js` currently has five structural limitations:
1. **Cross-corridor dead-ends (`:389-432`):** any pair of outer stations on different corridors outside `TL` (`MML <-> BML`) and `XR` (`GWML <-> GEML`) — e.g. Reading <-> Cambridge/Chelmsford, Guildford <-> Milton Keynes, Bromley South <-> Watford Junction — returns `route = 'MISMATCH'`.
2. **O(N) repeated scan (`:581`):** `FARES_DB.map(priceFareRow)` iterates all `1,798` fares ~`10×` per render (~`18k` evaluations before adding nearby-station checks!).
3. **Hard-coded `'Putney'` checks (`:553,599`)** and **duplicate `floorTo5p` / `oysterDiscountSingle` (`:36-39,302-304`)**.
4. **Dual-zone loss in `nearbyTubeTip` (`:1738-1740`):** omits `fromTflName`/`toTflName` and ignores `maxWalkMin` / `stepFree` pace / `TICK-P13-07`.
5. **Unencoded external URLs (`:1428-1444`):** interpolates `origCode`/`destCode` raw into `brfares.com` query strings (`crs: 'Z2/3'` can inject `/`).

Build `public/js/cross-corridor.js` (lazy-loaded composer), pre-index `FARES_DB` once inside `engine.js`, generalize intra-London & cross-corridor evaluation with honest `provenance` tags, wire `TICK-P13-07` safely via async/optional helper, and fix external URL encoding + allowlisting.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-05`
  - `TICK-P13-06`
  - `TICK-P13-07`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-10`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/cross-corridor.js` (new, dynamically imported so zero boot budget growth!):
  - Exports `composeCrossCorridorJourney(fromStn, toStn, input, { evalLeg, findCrossRoute })`:
    - Pairs Leg A (origin corridor -> origin terminus or orbital interchange hub), Cross-London connector (from `pathfinder.js` — Tube / Elizabeth line / Thameslink / Overground orbital / OSI / Walk, obeying `maxWalkMin` and `stepFree`), and Leg B (destination hub -> destination corridor).
    - Compares **Fastest** (via Zone 1 termini) vs **Cheapest** (avoiding Zone 1 / orbital / walk when cheaper!) vs **With walk** when distinct.
    - Explicitly handles all corridor combinations across `WCML`, `ECML`, `MML`, `BML`, `SWML`, `PDL`, `WRL`, `GWML`, `GEML`, `SEML`, `HS1` (plus `TL`/`XR` through-routes preserved as direct verified routes when present).
    - Tags composed multi-leg totals honestly with `provenance: 'zone-estimate'` (or `'verified'` per individual leg) and notes when a single through-ticket may exist on BR Fares.
    - Returns `summary`, `options` (deduplicated!), `legs`, `pinkCardReaderStations`, `osiInterchanges`, and `stepFreeNotes`.
- `public/js/engine.js`:
  - **Pre-index `FARES_DB` once at module init** (`Map` keyed by route + origin/destination pair) — cut per-render scan work dramatically (`< 5 ms` typical, `< 50 ms` worst case with nearby candidates).
  - Replace duplicate `floorTo5p` / `oysterDiscountSingle` with canonical imports from `data.js` (`TICK-P13-02`).
  - Remove hard-coded `crossStation.name === 'Putney'` (`:553,599`) in favour of data-driven station flags (`isNr`, `isTflRail`, `zone`).
  - Expose `provenance` (`'verified' | 'zone-estimate' | 'check-contactless'`) on `evaluateJourney()` results, plus intra-London comparison fields (single vs return vs Day Travelcard Z1–6 vs daily cap vs Mon–Sun weekly cap excl. Zone 1, NR vs TfL/mixed breakdown).
  - Fix `brfares.com` / `nationalrail.co.uk` URL builders (`:1428-1444`) using `encodeURIComponent()` + `buildSafeExternalUrl()` (`data.js`).
  - Accept `maxWalkMin` (clamped `0..30`, default `10`) and precomputed `nearbyAlternatives` (or expose lightweight `evaluateWithNearbyAsync()` so `nearby-stations.js` & `walk-barriers.js` stay lazy-loaded — preserving the **209.2 / 220 KB gz** boot budget!).
  - Keep `singleLegWarning` as an independent field never swallowed by walking tips.
  - Preserve `fromTflName`/`toTflName` when probing candidate zones (no dual-zone loss!).
- `tests/cross-corridor.test.mjs` (new) + `tests/engine.test.mjs` updates:
  - Test cross-corridor pairs: `Reading -> Chelmsford`, `Guildford -> Milton Keynes Central`, `Bromley South -> Watford Junction`, `Stevenage -> Brighton`, `Woking -> Peterborough`, `Sevenoaks -> Oxford`.
  - Test intra-London Z1–6 caps (single vs return vs daily vs Mon–Sun weekly excl. Z1, NR vs TfL/mixed, Oyster railcard floor-5p + Jul/Aug exemption).
  - Test `encodeURIComponent` on `Z2/3` and invalid external host rejection.
  - Test `FARES_DB` index parity (identical results vs full scan on sampled journeys) and performance bound (`< 50 ms`).
  - Fix `Putney` hardcode parity test so non-Putney Z2/3 NR stations behave symmetrically.

### Out-of-Scope (Explicit Non-Goals)
- Adding static imports of `cross-corridor.js`, `nearby-stations.js`, `walk-barriers.js`, `london-graph.js`, or `pathfinder.js` into `engine.js` (MUST remain lazy via dynamic `import()`!).
- Editing UI views (`TICK-P13-10` / `TICK-P13-11`).
- Regenerating `anomalies-data.js` (`TICK-P13-12`).

---

## 4. Technical Constraints & Governance Alignment
- **Boot budget (`28/30 req, 209.2/220.0 KB gz`):** `engine.js` is on the boot path — keep net gzipped delta near zero (lazy `import()` for `cross-corridor.js` / `nearby-stations.js` / `pathfinder.js`).
- **Exact currency math (`ADR-0002`):** single canonical `floorTo5p` from `data.js`.
- **Security:** `encodeURIComponent()` + `buildSafeExternalUrl()` (`https:` + allowlisted hosts only).
- **Backward compatibility:** synchronous `evaluateJourney()` stays 100% compatible with existing callers and tests (`tests/engine.test.mjs`, `scripts/build-anomalies.mjs`).

---

## 5. Acceptance Criteria
- [ ] Cross-corridor journeys (`Reading -> Chelmsford`, `Guildford -> MKC`, `Bromley South -> Watford Junction`, `Stevenage -> Brighton`) return structured multi-leg itineraries with `provenance` instead of dead-end `MISMATCH`.
- [ ] `FARES_DB` pre-index matches full-scan outputs identically across existing tests and reduces per-render work significantly.
- [ ] Zero hard-coded `'Putney'` branches, zero duplicate `floorTo5p`, and all external URLs pass `buildSafeExternalUrl()` with `encodeURIComponent()`.
- [ ] `singleLegWarning` and `nearbyAlternatives` coexist cleanly; dual-zone `fromTflName`/`toTflName` preserved.
- [ ] `node --test tests/cross-corridor.test.mjs tests/engine.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/cross-corridor.test.mjs tests/engine.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
