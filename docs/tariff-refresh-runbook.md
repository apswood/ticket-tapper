# Annual Tariff & Timetable Refresh Runbook

Repeatable operator checklist for updating Ticket Tapper Fares during the two annual UK rail tariff cycles:

- **March fare round** (TfL Mayor's Decision / GLA single fares, daily & weekly PAYG caps, National Rail annual fare revision, and TfL Out-of-Station Interchange updates).
- **December timetable & tariff round** (National Rail winter timetable changes, Project Oval / contactless PAYG boundary extensions, and Rail Data Marketplace feed updates).

Per `ADR-0001` and `ADR-0003`, CI stays strictly offline and deterministic: all external CSV/RDM inputs are processed locally via `scripts/` into static ESM modules committed to `public/js/`, and verified before merge.

---

## 1. Prerequisites & Source Inputs

Ensure Node.js 22+ is available and check which source feeds are being updated in this round:

| Dataset | Source Input | Build Script | Generated Output |
|---|---|---|---|
| TfL / London NR station directory | `data/tfl-station-data/` (`Platforms.csv`, `PlatformServices.csv`, `StationPoints.csv`, `Stations.csv`, `FeedInfo.csv`, `London stations.csv`) | `npm run build:zones` | `public/js/tfl-zones.js` |
| TfL Out-of-Station Interchanges (OSI) | `data/tfl-osi-2026-03-01.csv` (or updated TfL OSI CSV) | `npm run build:osi` | `public/js/osi-data.js` |
| Core fares, caps & seasons | BR Fares / National Rail PAYG cap tables / TfL GLA tariff annex / RSPS5045 (`data/fares_full/`) | Manual curation in `public/js/data.js` | `public/js/data.js` |
| London bus and tram fares (single, Hopper, caps, passes) | Mayor's Decision (MD) bus and tram table; TfL bus and tram fares page | Manual curation in `public/js/bus-fares.js` (`BUS_TARIFF`) | `public/js/bus-fares.js` |
| Fare anomalies & route gaps | `public/js/data.js` + `public/js/engine.js` | `npm run build:anomalies` | `public/js/anomalies-data.js` |
| Planner ticket validity *(optional RDM round)* | `data/fares_full/`, `data/timetable_full/`, `data/routeing_guide/` | `npm run build:planner-fares` | `public/js/planner-fares.js` |
| Mined anomalies *(optional RDM round)* | `data/fares_full/`, `data/timetable_full/`, `data/routeing_guide/` | `npm run build:mined-anomalies` | `public/js/mined-anomalies-data.js` |
| RDM station facilities *(optional)* | Curated snapshot or `RDM_KB_API_KEY` | `npm run sync:rdm:stations` | `public/js/rdm-stations.js` |

---

## 2. Step-by-Step Refresh Procedure

### Step 1: Rebuild TfL Zones & OSI Modules (March / Station Changes)

1. Place updated TfL station CSVs in `data/tfl-station-data/` (or pass `--input <dir>`).
2. Rebuild the lazy-loaded station directory:
   ```bash
   npm run build:zones
   ```
3. If TfL published an updated OSI spreadsheet, export it as CSV, update `CSV_PATH` in `scripts/build-osi-data.mjs` if the filename changed, and recompile:
   ```bash
   npm run build:osi
   ```

### Step 2: Sample & Update Fares, Caps, and Seasons (`public/js/data.js`)

1. **TfL Zonal & Mixed-Mode Tariffs:** Update `TFL_PAYG_ZONAL_FARES`, `TFL_WEEKLY_CAPS_EXCL_ZONE1`, `NR_MIXED_TARIFFS`, and the `CROSS` station rows (`TfL Zone 1`..`TfL Zone 6`) in `STATIONS`.
2. **Corridor PAYG Caps & Boundaries (`STATIONS`, `ROUTE_META`):**
   - Update `paygDailyPeakCap`, `paygDailyOffPeakCap`, `paygYouthOffPeakDailyCap` (where applicable), and `paygWeeklyCap` against the latest National Rail PAYG cap table.
   - If contactless or Oyster extends along a corridor, update `oysterValid` / `contactlessValid` on affected stations and update `oysterLastOrder` / `contactlessLastOrder` in `ROUTE_META`.
3. **Hub PAYG Fares (`HUB_PAYG_FARES`):** Spot-check TfL FareTo single fares for London NR interchange hubs (`PUT`, `CLJ`, `WIM`, `VXH`, `SRA`) to `HML` and `WGC`.
4. **Season Fares (`SEASON_FARES`):** Update `sevenDay` and `flexi8` (and `thameslinkOnly` where present on `BML`) from BR Fares / operator season calculators.
5. **Walk-Up & Open Return Fares (`RAW_FARES`, `RAW_OPEN_RETURN_FARES`):**
   - Sample key flows on BR Fares (or RSPS5045 `RJFAF*FFL.txt` / `RJFAF*NDF.txt`) across `WCML`, `ECML`, `MML`, `BML`, `SWML`, `PDL`, `WRL`, and `TL`.
   - **Important (`ADR-0003`):** Never reorder or delete existing rows in `RAW_FARES` unless updating positional references (`VERIFIED_SINGLE_FARES`, `MKC_BASELINES`, `MKC_COMPARISONS`, and `tests/engine.test.mjs`). Always record explicit one-way single fares for new rows in the **15th column** (`rowSingleFare`) rather than expanding `VERIFIED_SINGLE_FARES`.
6. **Metadata (`FARES_META`):** Update `FARES_META.lastVerified` (e.g. `'Mar 2027'` or `'Dec 2026'`) and `FARES_META.tariffPeriod`. `fareCount` and `stationCount` derive from `RAW_FARES.length` and `STATIONS.length`.

### Step 3: Run Automated Fare Dataset Verification

Run the zero-dependency dataset audit:

```bash
npm run verify:fares
```

This verifies:
- Zero duplicate `(route, origin, destination, ticketType, operator, travelWindow)` tuples in `FARES_DB`.
- Price sanity (`baseAdultFare > 0`, `singleFare == null || (singleFare > 0 && singleFare <= baseAdultFare)`, `paygDailyOffPeakCap <= paygDailyPeakCap`, `paygWeeklyCap > paygDailyPeakCap`).
- Monotonic PAYG caps along each corridor in `MAIN_ROUTES`.
- Valid `SEASON_FARES` station references and `flexi8 > sevenDay > 0`.
- Valid `ROUTE_META` terminals (`null` for `TL`) and `oysterLastOrder` / `contactlessLastOrder` bounds.
- `FARES_META.fareCount === FARES_DB.length` and `FARES_META.stationCount === STATIONS.length`.

If a tariff round introduces a legitimate new zonal or station-group PAYG cap plateau (two consecutive corridor stations sharing the same cap), verify it against the official PAYG cap table and add its key (`${route}:${prevStation}->${nextStation}:${capField}`) to `ALLOWED_CAP_PLATEAUS` in `scripts/verify-fares.mjs` with an explanatory comment.

### Step 4: Regenerate Precomputed Anomalies (and Optional RDM Feeds)

After `public/js/data.js` passes `verify:fares`, regenerate the precomputed anomalies dataset so it stays in sync with `data.js` and `engine.js`:

```bash
npm run build:anomalies
```

If Rail Data Marketplace feeds (`data/fares_full`, `data/timetable_full`, `data/routeing_guide`) were also refreshed for the new timetable/fares round:

```bash
npm run build:planner-fares
npm run build:mined-anomalies
npm run sync:rdm:stations
```

#### Step 4b: Rebuild the fare explainer data (`/why-this-price`)

The explainer reads `public/js/explain-data.js`, generated from the same gitignored feed. CI cannot rebuild it (the feed is about 250 MB), so this is a local step. `tests/explain-data.test.mjs` fails when the file no longer matches the feed code and scope.

```bash
npm run build:mined-anomalies   # first, so the miner hash is current
npm run build:explain-data      # needs data/fares_full and data/routeing_guide
npm test                        # explain-data, explain, ladder and coverage tests
npm run check                   # size budget (500 KB) and attribution checks
```

Then, in the same commit: check the new `meta.faresSequence` and `meta.feedGenerated` read correctly on the page, update `meta.generatedFor` day dates if the timetable moved, and bump the service worker cache name. If the budget is exceeded, build with `--terminus-only` or raise the budget deliberately. The scope (11 corridors plus the TL and XR through fares) lives in `scripts/explain/scope.mjs`.

### Step 5: Run Full Verification & Deployment Dry-Run

Run all CI and deployment checks locally before opening a PR:

```bash
npm run verify:fares
npm test
npm run check
npm run deploy:dry-run
```

Confirm:
- `npm run verify:fares` exits `0` and prints updated station, corridor, fare, and season counts.
- `npm test` exits `0` with all unit tests passing (including `anomalies-data.js` freshness parity and any updated `README.md` / count assertions).
- `npm run check` exits `0` (CSP headers, zero third-party assets, `sw.js` precache manifest coverage, module byte-size budgets, and RDM licence attribution).
- `npm run deploy:dry-run` exits `0`, confirming `scripts/build-dist.mjs` produces a valid fingerprinted `dist/` bundle for `wrangler`.

---

## 3. Troubleshooting Common Failures

- **`tests/engine.test.mjs` fails on `anomalies-data.js` parity:** Re-run `npm run build:anomalies` after any edit to `public/js/data.js` or `public/js/engine.js`.
- **`npm run verify:fares` flags an unexpected cap plateau or drop:** Double-check the station `order` and cap values in `STATIONS`. Only add an entry to `ALLOWED_CAP_PLATEAUS` in `scripts/verify-fares.mjs` after confirming the plateau in official TfL/NR cap tables.
- **`npm run check` fails on `sw.js` precache or file size budget:** Ensure any newly added module under `public/js/` is listed in `PRECACHE_ASSETS` in `public/sw.js` and stays under the configured byte budget.
- **Count drift in `README.md` or `tests/engine.test.mjs`:** When adding new stations or fare rows in `public/js/data.js`, update hardcoded expected counts in `tests/engine.test.mjs` and summary figures in `README.md` (keeping `README.md` free of em dashes, which `npm run check` enforces).
