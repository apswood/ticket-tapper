# Ticket TICK-P13-01: Audit and complete London Zone 1–6 station database

## Metadata
- **Ticket ID:** `TICK-P13-01`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md), [ADR-0003](../adr/0003-static-generated-data-modules-and-freshness-gates.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m13-zone1-6-station-database`

---

## 1. Context & Objectives
Audit of `public/js/tfl-zones.js` (feed `2026-10-20`, `659` total stations, `593` carrying Zones 1–6 tags) revealed exact gaps:
- **Mode counts (Z1–6 overlapping):** Tube `263`, DLR `45`, Overground `106`, Elizabeth line `31` (`41` total), Tram `7` (`39` total), National Rail `266` (`291` total), **Thameslink `0` tagged** (despite `'thameslink'` mapping in `scripts/build-tfl-zones.mjs:115`).
- **Missing fields & bugs:** `155` Zone 4–6 NR stations lack `nearestTube`; `build-tfl-zones.mjs:280` `.replace(/\s+Station$/i, '')` corrupts **`"Battersea Power Station"` → `"Battersea Power"`**; `build-tfl-zones.mjs:319` considers only `isTube` (ignoring DLR/EL/Overground — e.g. `Limehouse` advises 1,154 m walk to Stepney Green instead of DLR; `Greenwich` → 2,803 m; `Woolwich Dockyard` → 3,647 m) with zero Thames/rail barrier checks (`Chiswick → Kew Gardens`, `Barnes → Putney Bridge` cross the river straight-line); `2` Z1–6 stations lack postcodes; `3` duplicate names (`Bethnal Green`, `Edgware Road`, `West Hampstead`) lack explicit stable IDs/qualifiers (`Hammersmith`, `Shepherd's Bush`, `Paddington` merged despite separate gatelines); `rdm-stations.js` holds only `50` hubs with `stepFree`/`pinkReader` and `0` coordinates; only `41` London NR CRS codes exist in `tfl-lookup.js` (`~225` Z1–6 NR stops fall back to `U1`–`U3`, `70` in Z1–3).
- **Missing raw feed dir:** `data/tfl-station-data/` is absent locally (only `data/tfl-osi-2026-03-01.csv` is committed).
- **Security gaps found in audit:** `scripts/build-tfl-zones.mjs:372` interpolates `feedInfo.FeedStartDate` raw into a `//` JS comment (comment-injection risk); `scripts/sync-rdm-knowledgebase.mjs:148-153` sends `x-apikey` to `RDM_KB_ENDPOINT` without verifying `https:` + `api1.raildata.org.uk`.

Complete the Zone 1–6 station inventory (Tube, DLR, Overground, Elizabeth line, Tram, National Rail, Thameslink), enrich metadata (`qualifier`, `crs`, `stepFree`, `pinkReader`, `nearestTube` / `nearbyTfL` across Z1–6, missing postcodes), and harden both ETL scripts.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None (unblocked at `T = 0`)
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-05`
  - `TICK-P13-07`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `scripts/audit-zone-coverage.mjs` (new): deterministic report quantifying station counts by zone (`1`–`6`, dual-zone, `7–9`, `Outside`, `Trams fare zone`), mode (Tube, DLR, Overground 6 lines, Elizabeth line, Tram, NR, Thameslink), missing coords/postcodes/CRS/qualifiers/step-free/pink-reader, and diffing against official TfL/NaPTAN/RDM lists when supplied via `--reference <dir>`.
- `scripts/build-tfl-zones.mjs`:
  - Tag **Thameslink** services accurately on every Thameslink station in Zones 1–6 (core + MML/BML/GN/SE branches).
  - Add missing Zone 1–6 National Rail, Tram, DLR, Overground, and Elizabeth line stations identified by the audit (reconciling official `Stations.csv`, `London stations.csv`, and NaPTAN/RDM reference if provided; explicitly document any unverified station rather than inventing rows).
  - Fix suffix stripping (`build-tfl-zones.mjs:280`) so **`"Battersea Power Station"`** is preserved verbatim.
  - Key stations by stable unique ID (TfL `UniqueId` / NaPTAN / CRS / mode) so split-gateline hubs (`Edgware Road`, `Bethnal Green`, `West Hampstead`, `Hammersmith`, `Shepherd's Bush`, `Paddington`) stay distinct rather than colliding by display name.
  - Expand nearby-rail computation beyond `isTube` only to consider Tube + DLR + Overground + Elizabeth line (leaving Thames/rail barrier filtering to `walk-barriers.js` / `TICK-P13-07`, never inventing cross-river straight-line shortcuts).
  - Fill the `2` missing Z1–6 postcodes and compute `nearestTube` / `nearestRail` for all `266+` Zone 1–6 NR stations (closing the `155` Z4–6 gap).
  - Populate explicit `qualifier` strings for shared/ambiguous names (`Bethnal Green`, `Edgware Road`, `West Hampstead`, `Paddington`, `Hammersmith`, `Shepherd's Bush`) and canonical `crs` codes where National Rail serves the stop.
  - Attach `stepFree` (`'full' | 'partial' | 'none' | 'unknown'`) and `pinkReader` booleans sourced strictly from committed open data / RDM snapshot (default `'unknown'` / `false`, never fabricated).
  - **Security hardening:** validate `feedInfo.FeedStartDate` against `/^\d{4}-\d{2}-\d{2}$/`, bound coordinate ranges (London bbox `51.2..51.8`, `-0.7..0.4` for Z1–6, wider UK for outer), enforce max string lengths and strip control chars before writing JS output.
- `scripts/sync-rdm-knowledgebase.mjs`: validate `RDM_KB_ENDPOINT` is `https:` on `api1.raildata.org.uk` before sending `x-apikey`, and expand `public/js/rdm-stations.js` with verified Zone 1–6 hub metadata (preserving RDM attribution, non-endorsement, and `"as is"` headers).
- Regenerated `public/js/tfl-zones.js` (compact tuple format kept lazy-loaded) and `public/js/rdm-stations.js`.
- `tests/tfl-zones-coverage.test.mjs` (new): assertions for counts, zero missing Z1–6 coords, Thameslink > 0, Z4–6 NR `nearestTube` populated, duplicate qualifier uniqueness, CRS regex format, metadata date regex, and RDM endpoint validator.

### Out-of-Scope (Explicit Non-Goals)
- Editing `public/js/data.js`, `public/js/tfl-lookup.js`, or `public/js/london-graph.js` (owned by sibling tickets).
- Adding runtime TfL/NaPTAN/RDM network fetches.
- Scraping CC-BY-SA or ToS-restricted sources (e.g. Google coordinates).

---

## 4. Technical Constraints & Governance Alignment
- **Zero runtime deps & offline-first:** `tfl-zones.js` remains dynamically imported (`import('./tfl-zones.js')`), never added to calculator boot static imports.
- **No fabrication:** NEVER invent or guess station coordinates, CRS codes, postcodes, `stepFree`, or `pinkReader` values when `data/tfl-station-data/` is absent locally. Enrich solely from the committed snapshot plus verifiable official public TfL/RDM data with documented provenance and licence; explicitly report and flag any remaining gap rather than fabricating rows.
- **Data licence & provenance (`ADR-0007`):** record feed date, source licence (TfL Open Data / OGL / RDM Open Data Sharing Agreement), and explicit attribution in generated headers. No operator logos or brand colours.
- **Security:** prevent JS comment breakout on `FeedStartDate` and `x-apikey` SSRF/exfiltration on `RDM_KB_ENDPOINT`.
- **Stability:** preserve existing tuple field order compatibility (append optional fields) and handle `data/tfl-station-data/` absence cleanly with a clear CLI message and deterministic audit mode over committed snapshots.

---

## 5. Acceptance Criteria
- [ ] `node scripts/audit-zone-coverage.mjs` outputs exact verified counts per zone and mode, documenting every closed gap and any external-feed gap requiring user-supplied `data/tfl-station-data/` or NaPTAN CSV.
- [ ] `0` Zone 1–6 stations missing `lat`/`lon`, `0` empty `lines`, Thameslink stations tagged, all Zone 4–6 NR stations carry `nearestTube`, and `2` missing Z1–6 postcodes filled (or documented as unassignable non-address stops).
- [ ] `"Battersea Power Station"` name is preserved (no `"Battersea Power"` corruption); split-gateline duplicate stations carry stable unique IDs and distinct non-empty `qualifier` strings.
- [ ] `build-tfl-zones.mjs` rejects malformed `FeedStartDate` (with newline/comment chars), invalid coords, and overlong strings; `sync-rdm-knowledgebase.mjs` rejects non-`https:` or non-`api1.raildata.org.uk` `RDM_KB_ENDPOINT`.
- [ ] `node --test tests/tfl-zones-coverage.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node scripts/audit-zone-coverage.mjs
node --test tests/tfl-zones-coverage.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
