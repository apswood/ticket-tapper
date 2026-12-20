# Ticket TICK-P13-02: Unify Zone 1–6 tariff single source of truth and bounds validation

## Metadata
- **Ticket ID:** `TICK-P13-02`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0002](../adr/0002-exact-floor-5p-railcard-currency-math.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m13-tariff-ssot-and-bounds`

---

## 1. Context & Objectives
`public/js/pathfinder.js:18-42` duplicates TfL PAYG fare tables with stale figures that disagree with `public/js/data.js:310-370` (e.g. Zone 1–1 peak `£2.90` in `pathfinder.js` vs `£3.10` in `data.js`; NR+TfL Zone 1–1 peak `£4.20` vs `£5.50`), silently falls back to `table['1-3']` (`:61`), mismatches Railcard IDs (`'16-25'` vs `'16-25 Railcard'`, includes non-`RAILCARDS` `'HM Forces'`/`'Veterans'` at `:48-50`), and clamps `maxZone` to `4` (`:57`), silently mispricing every Zone 5 and Zone 6 journey. Worse, **three conflicting 1/3-off floor-5p formulas** disagree by 5p–10p (`engine.js:36-39`, `engine.js:302-304`, `pathfinder.js:44-46`), `data.js:182` (`TfL Zone 4` `tubeYouthOffPeakSingle: 2.30`) disagrees with both, and `data.js:6` carries a stale comment (`95 stations · 1,592 fares` vs actual `100` / `1,798`).

Consolidate all TfL Zones 1–6 PAYG singles, daily caps, Mon–Sun weekly caps (incl. excluding Zone 1), Oyster railcard discount caps, and NR+TfL mixed-mode tariffs into ONE canonical source in `public/js/data.js`, add strict fare provenance enums (`'verified' | 'zone-estimate' | 'check-contactless'`) and input clamping/allowlist helpers, and wire `pathfinder.js` pricing to import from `data.js`.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None (unblocked at `T = 0`)
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-05`
  - `TICK-P13-06`
  - `TICK-P13-07`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/data.js`:
  - Verify & complete GLA MD3464 (March 2026, frozen through MD3517) Zone 1–6 tables: `TFL_PAYG_ZONAL_FARES` (`via1` 1–6, `notVia1` 1–5), `TFL_DAILY_CAPS_BY_ZONE` (Zones 1–6, peak/off-peak, linked Oyster railcard off-peak), `TFL_WEEKLY_CAPS_BY_ZONE` (incl. Zone 1 and `TFL_WEEKLY_CAPS_EXCL_ZONE1`), `NR_MIXED_TARIFFS` (ALL keys `'1'`, `'1/2'`, `'2'`, `'2/3'`, `'3'`, `'3/4'`, `'4'`, `'4/5'`, `'5'`, `'5/6'`, `'6'`, `'6/7'` so enabling Z4–6 NR stations never crashes `tfl-lookup.js:414`!), reconciled `tubeYouthOffPeakSingle` (fixing `TfL Zone 4` `2.30` drift against MD3464 Table A1), and Day Travelcard Z1–6 reference.
  - Update stale header comment at `public/js/data.js:6` (`100` stations / `1,798` fares).
  - Export **single canonical `floorTo5p` / `oysterDiscountSingle` helpers** (or shared math in `data.js` — zero circular imports, zero new boot request!) alongside `WALK_TIME_PRESETS = Object.freeze([0, 5, 10, 15, 20])`, `DEFAULT_MAX_WALK_MIN = 10`, `MAX_WALK_CLAMP_MIN = 30`, `FARE_PROVENANCE = Object.freeze({ VERIFIED: 'verified', ZONE_ESTIMATE: 'zone-estimate', CHECK_CONTACTLESS: 'check-contactless' })`, and `clampWalkMinutes(raw)`.
  - Export `buildSafeExternalUrl(url, allowedHosts)` helper enforcing `https:` + exact hostname allowlist (`www.brfares.com`, `www.nationalrail.co.uk`) for downstream tickets.
- `public/js/pathfinder.js` (**pricing & validation functions only** — graph search algorithm upgrade is `TICK-P13-06`):
  - Delete duplicate `TFL_ONLY_FARES`, `NR_MIXED_FARES`, and duplicate `floorTo5p`; import canonical tables and `floorTo5p` / `oysterDiscountSingle` directly from `data.js` (zero import cycle, zero extra boot request!).
  - Remove `Math.min(4, maxZone)` clamp AND remove silent `table['1-3']` fallback (return `null` + verify guidance when an unmodelled zone key is hit); align Railcard IDs with `RAILCARDS` (accepting `'16-25 Railcard'` and legacy `'16-25'` query shorthand explicitly via normalizer).
  - Use `Object.hasOwn()` / `Map` for all node and tariff lookups; reject invalid `window` / `railcard` values cleanly to defaults.
  - Return `provenance: 'zone-estimate'` on PAYG table-priced paths and include daily/weekly cap context for the zone pair.
- `scripts/verify-fares.mjs`: add assertions checking Zone 1–6 `via1` / `notVia1` monotonicity, daily/weekly cap consistency (`weeklyCap <= 5 * peakDailyCap + tolerance`), and zero duplicate TfL fare tables outside `data.js`.
- `tests/tariff-parity.test.mjs` (new) + `tests/pathfinder.test.mjs` updates: verify `pathfinder.priceCrossLondonPath()` matches `data.js` / `tfl-lookup.js` across Zones 1–6 (peak, off-peak, avoiding Zone 1, NR+TfL mixed, linked Oyster railcards with exact `floorTo5p`), plus `clampWalkMinutes()` and `buildSafeExternalUrl()` edge cases (`NaN`, `-5`, `999`, `javascript:`, evil hosts).

### Out-of-Scope (Explicit Non-Goals)
- Upgrading Dijkstra queue to min-heap or editing `london-graph.js` (owned by `TICK-P13-06` and `TICK-P13-03`).
- Editing `public/js/engine.js` or `public/js/tfl-lookup.js` (owned by Wave 13.2/13.3).
- Changing existing RDM corridor fares or regenerating `anomalies-data.js`.

---

## 4. Technical Constraints & Governance Alignment
- **Exact currency math (`ADR-0002`):** every Oyster Railcard off-peak single uses `floorTo5p`, zero IEEE 754 drift.
- **No circular ES imports:** `data.js` must not import `engine.js` or `pathfinder.js`.
- **Security:** `clampWalkMinutes()` strictly returns integer `0..30` (default `10`); `buildSafeExternalUrl()` rejects non-`https:`, embedded credentials, and non-allowlisted hosts.
- **Single Source of Truth:** zero fare table literals duplicated in `pathfinder.js` or downstream modules.

---

## 5. Acceptance Criteria
- [ ] `priceCrossLondonPath()` produces identical adult peak/off-peak fares to `TFL_PAYG_ZONAL_FARES` for all Zone 1–6 pairs (via Z1 and not via Z1) and `NR_MIXED_TARIFFS` for NR+TfL.
- [ ] Zero `table['1-3']` silent fallback, zero `Math.min(4, maxZone)` clamp, zero duplicate `floorTo5p`, `TfL Zone 4` youth off-peak single reconciled against MD3464 Table A1, and `NR_MIXED_TARIFFS` covers all Zones `1`–`6` + dual-zone keys.
- [ ] Zones 5 and 6 journeys price accurately with daily & Mon–Sun weekly caps; Railcard IDs align with `RAILCARDS`.
- [ ] `clampWalkMinutes` and `buildSafeExternalUrl` pass unit tests covering malicious/edge inputs (`-1`, `Infinity`, `15.7`, `javascript:alert(1)`, `https://www.brfares.com.evil.example`).
- [ ] `node --test tests/tariff-parity.test.mjs tests/pathfinder.test.mjs`, `npm run verify:fares`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/tariff-parity.test.mjs tests/pathfinder.test.mjs
npm run verify:fares
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
