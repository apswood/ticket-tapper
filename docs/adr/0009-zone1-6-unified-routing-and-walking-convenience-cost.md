# ADR-0009: Zone 1–6 Complete Network, Cross-Corridor Composition & Walking Convenience Cost

- **Status:** Accepted (Planning, Milestone M13)
- **Date:** 2026-12-20
- **Extends:** [ADR-0001](./0001-zero-dependency-static-assets-cloudflare-workers.md), [ADR-0002](./0002-exact-floor-5p-railcard-currency-math.md), [ADR-0003](./0003-static-generated-data-modules-and-freshness-gates.md), [ADR-0004](./0004-strict-self-hosted-csp-and-privacy-by-construction.md), [ADR-0006](./0006-data-driven-multi-corridor-routing-and-thameslink-core.md), [ADR-0007](./0007-rdm-data-integration-and-licence-compliance.md)

## Context

Auditing the codebase after M11 (`HEAD` `ed5303d`; note `feat/m12-swr-windsor-commuter` owns Milestone M12 / `TICK-P12-01`..`04`) exposed four architectural gaps preventing Ticket Tapper from serving intra-London, cross-London, and cross-corridor travellers cleanly:

1. **Incomplete Zone 1–6 model and drift:** `public/js/tfl-zones.js` (659 entries, feed `2026-10-20`) already holds coordinates for all 659 stations (`593` with Zones 1–6 tags), but carries `0` `'Thameslink'` tags, renames `"Battersea Power Station"` to `"Battersea Power"` via suffix stripping, omits `nearestTube` on all `155` Zone 4–6 NR stops, checks only `isTube` (ignoring DLR/LO/EL and Thames barriers such as Chiswick/Barnes/Woolwich), and `tfl-lookup.js` blocks Zones 4–6 NR stops (`NR_Z1_3_ZONES`) and maps only `41` CRS codes. `public/js/london-graph.js` holds only `30` nodes / `50` edges (no DLR, Tram, Thameslink core, or Zone 5–6 hubs). `data.js` `STATIONS` has `0/100` `lat`/`lon`, and `data.js:6` still carries a stale `95 stations / 1,592 fares` comment.
2. **Dual tariff tables, three `floorTo5p` formulas, and Zone 4 clamp:** `public/js/pathfinder.js` hard-codes stale PAYG tables (`1-1` peak `£2.90` vs `£3.10` in `data.js`, `NR_MIXED` `1-1` `£4.20` vs `£5.50`), silently falls back to `table['1-3']`, mismatches Railcard IDs (`'16-25'` vs `'16-25 Railcard'`), and clamps `maxZone` to `4` (`Math.min(4, maxZone)`). Three different "1/3 off, floor 5p" formulas disagree by 5p–10p (`engine.js:36-39`, `engine.js:302-304`, `pathfinder.js:44-46`), and `data.js:182` (`TfL Zone 4` `tubeYouthOffPeakSingle: 2.30`) disagrees with both.
3. **Cross-corridor dead-ends:** `engine.js` returns `MISMATCH` for any outer-station pair across different corridors except `TL` (`MML <-> BML`) and `XR` (`GWML <-> GEML`).
4. **Hard-coded walking heuristic:** `nearbyTubeTip` checks only a single `nearestTube` within `1,200 m` for `111` Z1–3 NR stops, uses a flat `1.25` distance multiplier with no barrier/river detour awareness, offers no user walk-time control or accessible pace, and suppresses `singleLegWarning` via an `if/else` banner chain.

## Decisions

1. **Single source of truth for Zone 1–6 tariffs.** All TfL PAYG singles (`via1`, `notVia1`), daily/Mon–Sun weekly caps (including excl. Zone 1), and NR+TfL mixed-mode tariffs live solely in `public/js/data.js` (GLA MD3464 March 2026 scale, frozen through MD3517). `pathfinder.js`, `tfl-lookup.js`, and `engine.js` import them; zero duplicated fare literals or Zone 4 clamping.
2. **Honest fare provenance enum.** Every calculated journey option exposes a provenance status rendered in plain English:
   - `verified` ("Verified fare") — backed by an exact RDM/BRFares flow row
   - `zone-estimate` ("Zone estimate") — derived from the TfL Zones 1–6 PAYG table or composed cross-corridor legs
   - `check-contactless` ("Check contactless") — exact point-to-point PAYG flow not stored locally
3. **Offline-only walking & barrier-detour model (zero geolocation, zero external routing APIs).** Walking candidates derive solely from bundled station coordinates using Haversine distance times a detour factor (default `1.25`, elevated static penalty or blocked flag for known barriers such as River Thames crossings without an adjacent footbridge, stored in `public/js/walk-barriers.js`). No `navigator.geolocation`, no runtime geocoding/routing APIs, no third-party map tiles (`ADR-0004`).
4. **Max walk time presets & Convenience Cost framing.**
   - UI uses 5 discrete segmented presets (`0 | 5 | 10 | 15 | 20` min; default `10`), persisted in `localStorage` and shareable via clamped URL param `w` (hard server/UI clamp: integer `0..30`).
   - Walking pace: `4.8 km/h` (`80 m/min`) standard, `3.0 km/h` (`50 m/min`) when step-free / accessible pace is enabled, with missing/non-step-free access flagged explicitly.
   - Surface a walking alternative prominently only when saving meets threshold (default `>= £0.50/day` and `>= £5.00/hr` Convenience Cost, or avoids a Zone 1/termini hop); smaller savings stay tucked inside an expandable "Nearby stations checked" disclosure. `0 min` hides walking suggestions entirely.
5. **Cross-corridor hub composition.** When two stations lack a direct corridor or through route (`TL`/`XR`), `public/js/cross-corridor.js` composes Leg A (origin corridor -> London hub), Cross-London link (Tube / Elizabeth line / Thameslink / Overground / OSI / Walk via `pathfinder.js`), and Leg B (London hub -> destination corridor), clearly flagging composed totals as `zone-estimate` or split legs and preserving single-leg warnings.
6. **Performance, algorithmic bounds & lazy loading.**
   - `pathfinder.js` uses a binary min-heap, memoized adjacency list, and bounded node/state expansion (target `< 50 ms` worst case on 700-node graphs).
   - Nearby-station evaluation deduplicates/caps candidates (`<= 10` or unique `(zone, isNr, isTflRail)` fare classes) to avoid recursive `evaluateJourney()` fan-out hangs.
   - Expanded Zone 1–6 station metadata, `london-graph.js`, `osi-data.js`, `nearby-stations.js`, `walk-barriers.js`, and `cross-corridor.js` load lazily via dynamic `import()` to keep `dist/index.html` boot within the `check:dist` budget (baseline already at **28 / 30 requests, 209.2 / 220.0 KB gz** — only **2 requests / 10.8 KB gz** headroom!). Zero new static imports at boot.
   - Pre-index `FARES_DB` once inside `engine.js` to eliminate `FARES_DB.map()` (1,798 rows) repeating ~10× per render.
7. **Build-time data provenance & CSP safety.** External official datasets (TfL Stations, NaPTAN/RDM) are ingested strictly at build time with validated dates/coordinates/comment-injection checks and attributed per `ADR-0007`. Raw `data/tfl-station-data/` is optional locally; committed generated snapshots remain deterministic and offline-buildable.

## Consequences

- Zero runtime dependencies, strict `script-src 'self'` / `connect-src 'self'` / `geolocation=()` posture remains intact.
- Duplicate station names (`Bethnal Green`, `Edgware Road`, `West Hampstead`, `Paddington`, `Hammersmith`, `Shepherd's Bush`) carry explicit qualifiers across search and storage (`fromTflName` / `toTflName` validated against `TFL_STATIONS`).
- Every existing security/UX soft spot identified in the M13 pre-audit (unvalidated `localStorage`, `escapeHtml` gaps, `brfares.com` encoding, `src/departures.js` CRS allowlist, `planner.css` hard-coded colours, `?v=` leftovers) is remediated inside M13 before release.
