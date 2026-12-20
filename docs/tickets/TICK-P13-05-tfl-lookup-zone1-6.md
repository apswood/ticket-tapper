# Ticket TICK-P13-05: Expand `tfl-lookup.js` to all Zone 1–6 NR stations, CRS codes and smart search

## Metadata
- **Ticket ID:** `TICK-P13-05`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream A (Core/Engine)
- **Target Branch:** `feat/m13-tfl-lookup-zone1-6`

---

## 1. Context & Objectives
`public/js/tfl-lookup.js` blocks all `155` Zone 4–6 National Rail stations from exact calculator selection (`NR_Z1_3_ZONES` at `:110`, `isSelectableNrStation()` at `:240-245`), maps only `41` CRS codes (`225` Z1–6 NR stops fall back to `U1`–`U3`), silently drops non-Tube duplicates in `pickPreferredStation()` (`:14-19`), fails apostrophe-free phone searches (`"kings cross"`, `"earls court"`, `"shepherds bush"`), and hard-caps results at `8` with no truncation count.

Upgrade `tfl-lookup.js` so every Zone 1–6 station (Tube, DLR, Overground, Elizabeth line, Tram, National Rail, Thameslink) resolves accurately by stable ID, supports exact `NR:<id|Name>` selection across Zones 1–6 without crashing on dual-zone `NR_MIXED_TARIFFS`, carries real CRS codes, validates `fn`/`tn` names against `TFL_STATIONS`, and folds queries cleanly with qualifier disambiguation and pagination metadata.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-01`
  - `TICK-P13-02`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-08`
  - `TICK-P13-09`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/tfl-lookup.js`:
  - Expand `isSelectableNrStation()` from `NR_Z1_3_ZONES` to ALL Zones `1`–`6` (incl. dual-zone `1/2`, `2/3`, `3/4`, `4/5`, `5/6`, `3/Trams fare zone`, `4/Trams fare zone`, `5/Trams fare zone`) safely backed by `TICK-P13-02`'s full `NR_MIXED_TARIFFS` table (fail cleanly to `null` if an unmodelled zone is passed — never throw `TypeError`).
  - Eliminate hardcoded `41`-entry `NR_CRS_MAP` gap by reading canonical `crs` from enriched `tfl-zones.js` / `rdm-stations.js` (keeping existing entries as verified fallback).
  - Key internal lookup indexes by stable station ID as well as normalized name (`byId`, `byNameList`, `byCrs`), preserving split-gateline entries (`Edgware Road`, `Bethnal Green`, `West Hampstead`, `Hammersmith`, `Shepherd's Bush`, `Paddington`) instead of silently dropping one!
  - Export `isValidTflStationName(name)` (length-bounded membership check against loaded `TFL_STATIONS`) so `cleanTflName` / URL parsing rejects spoofed `fn`/`tn` strings!
  - Export `foldStationQuery(str)` stripping apostrophes, dots, hyphens, and folding `& -> and` (so `"kings cross"`, `"earls court"`, `"shepherds bush"`, `"st pancras"`, `"e14"`, `"kgx"` all match accurately).
  - Update `searchUnifiedStations(query, { limit = 12, offset = 0 })` (retaining backward-compatible numeric `limit` arg) to return `{ results, total }` metadata or annotated list, including `qualifier`, `zone`, `lines`, `crs`, `stepFree`, and `id` for unambiguous display.
  - Reuse canonical `TFL_PAYG_ZONAL_FARES`, `TFL_WEEKLY_CAPS_BY_ZONE`, and `NR_MIXED_TARIFFS` from `data.js` (remove stale inline `TFL_ZONE_TARIFFS` literals if duplicated).
- `tests/tfl-lookup.test.mjs` (new): test Z4–6 NR resolution (`NR:Barking`, `NR:Richmond`, `NR:Bromley South`, `NR:Romford`, `NR:Surbiton`, `NR:Orpington`), dual-zone safe fallback, zero `TypeError` on unknown zones, apostrophe-free queries, duplicate qualifiers, `isValidTflStationName()` spoofing rejection (`100 KB` / `<script>`), and pagination `total` count (`Acton`, `Clapham`).

### Out-of-Scope (Explicit Non-Goals)
- UI combobox rendering (`TICK-P13-09`).
- Cross-corridor routing (`TICK-P13-08`).
- Editing `public/js/tfl-zones.js` or `public/js/data.js`.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime deps; keep `tfl-zones.js` strictly dynamically imported (zero static boot growth).
- Maintain `Symbol.for('ticket-tapper.tflZonesState')` singleton pattern for ESM specifier safety.
- Use `Map` / `Object.hasOwn()` on all station lookups (no dynamic bracket access on plain objects).
- Legacy aliases (`LEGACY_STATION_ALIASES`, `"Zone 1"`–`"Zone 6"`, `"NR:Victoria"`, etc.) remain 100% backward compatible.

---

## 5. Acceptance Criteria
- [ ] All `266+` Zone 1–6 NR stations resolve cleanly via `resolveStation()` (including Zones 4, 5, 6 and dual-zone borders) with real CRS codes where known and zero crashes.
- [ ] `foldStationQuery` matches `"kings cross"`, `"earls court"`, `"shepherds bush"`, `"st pancras"`, `"w ham"`, and postcode compact forms.
- [ ] `isValidTflStationName()` rejects unknown names, HTML/script strings, and inputs `> 80` chars.
- [ ] Duplicate stations remain distinct with `qualifier` intact; `searchUnifiedStations` exposes accurate match totals when results exceed display cap (`12`).
- [ ] `node --test tests/tfl-lookup.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/tfl-lookup.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
