# Ticket TICK-P13-03: Expand London multi-modal graph to Zones 1–6 and full OSI coverage

## Metadata
- **Ticket ID:** `TICK-P13-03`
- **Priority:** `P1`
- **Task Plan / Design Reference:** [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md), [ADR-0006](../adr/0006-data-driven-multi-corridor-routing-and-thameslink-core.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream B (Build/Data)
- **Target Branch:** `feat/m13-london-graph-z1-6-osi`

---

## 1. Context & Objectives
`public/js/london-graph.js` currently holds only `30` nodes and `50` edges (`8` NR, `4` WALK, `22` LU, `3` EL, `13` LO), with **`0` DLR edges, `0` Tram edges, `0` Thameslink core edges (`BFR`/`CTK`/`EPH`/`KTN`/`ECR`), and `0` Zone 5–6 hubs**. Meanwhile, `public/js/osi-data.js` already ships `152` official TfL OSI rules (`data/tfl-osi-2026-03-01.csv`), yet `NODE_TO_OSI_NAMES` only maps `35` node keys.

Expand the multi-modal graph across Zones 1–6 (keeping it compact and lazy-loaded for fast client-side Dijkstra), add all relevant Thameslink, Elizabeth line, DLR, Tram, Overground orbital, and Pink Card Reader hubs, and expand `NODE_TO_OSI_NAMES` to unlock the full 152-rule OSI dataset.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None (unblocked at `T = 0`)
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-06`
  - `TICK-P13-07`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/london-graph.js`:
  - Expand `LONDON_NODES` from `30` to ~`90–120` strategic Zones 1–6 hubs covering:
    - All 11 corridor termini (`EUS`, `KGX`, `STP`, `MOG`, `PAD`, `LST`, `VIC`, `LBG`, `WAT`, `CHX`, `CST`, `FST`, `MYB`)
    - Thameslink core & branches (`BFR`, `CTK`, `EPH`, `KTN`, `WHP`, `ECR`, `HNH`, `BRX`, `DMK`, `PMR`)
    - DLR core & outer (`BNK`, `CNW`, `SHV`, `LCI`, `WEH`, `LEW`, `WOL`, `LCY`, `BEC`, `CTN`-links)
    - Elizabeth line east/west (`TCR`, `BOND`/`BDS`, `WCH`, `EAL`, `HTW`/`HXX`, `ILF`, `ROM`, `ABW`)
    - Tram hubs (`ECR`, `WIM`, `BEC`, `MTC`/`ELM` corridor anchors)
    - Overground orbital ring (`CLJ`, `WBP`, `KPA`, `SPB`, `WIJ`, `WHP`, `CMR`, `HHY`, `SRA`, `CWX`, `SVS`, `TOM`, `BKG`, `UPM`, `RMD`, `GUN`, `HRW`, `SUR`/`KNG` boundary hubs)
    - All official Pink Card Reader interchange stations with `pinkReader: true`, accurate `zones` arrays (supporting dual-zone boundaries like `[1, 2]`, `[2, 3]`, `[3, 4]`, `[5, 6]`), `modes`, and `lat`/`lon` coordinates (for distance sanity checks).
  - Add realistic edges for `NR`, `LU`, `LO`, `EL`, `DLR`, `TRAM`, and verified `WALK` links (including OSI walks and Zone-1-boundary exit walks, keeping `osi: true` aligned with `osi-data.js`).
  - Export `getStaticAdjacency()` (memoized `Map` built once lazily, never mutated per query).
  - Keep module lean (`< 35 KB` raw, lazy-loaded outside calculator boot).
- `scripts/build-osi-data.mjs` & regenerated `public/js/osi-data.js`:
  - Expand `NODE_TO_OSI_NAMES` from `35` keys to cover every graph node appearing in `data/tfl-osi-2026-03-01.csv` (preserving `OSI_META` `"asOf": "2026-03-01"` and `152` rules). Add `node` ID validation so typos fail build.
  - **Fix precedence bug** (`osi-data.js:202,218`): ensure a longer non-paper OSI can NEVER overwrite a `paperAllowed` OSI (`paperAllowed` preference evaluated independently from `mins`).
- `tests/london-graph.test.mjs` (new): verify graph connectivity (single connected component across all non-isolated hubs), symmetric edges, positive finite `mins`, valid `zones` (`1..6`), presence of all modes (`NR`, `LU`, `LO`, `EL`, `DLR`, `TRAM`, `WALK`), Thameslink core & Zone 5–6 reachability, Pink Card Reader list integrity, every `NODE_TO_OSI_NAMES` key exists in `LONDON_NODES`, and `osi-data.js` `paperAllowed` precedence regression tests.

### Out-of-Scope (Explicit Non-Goals)
- Adding all 659 individual stops to the routing graph (kept to strategic interchange hubs + `tfl-lookup.js` mapping in `TICK-P13-05`/`06` for speed & bundle discipline).
- Modifying `public/js/pathfinder.js` search logic (owned by `TICK-P13-02` / `TICK-P13-06`).
- Modifying `public/js/tfl-zones.js` (owned by `TICK-P13-01`).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime npm deps; pure frozen ESM exports (`Object.freeze`).
- Deterministic edge ordering for stable Dijkstra tie-breaking.
- Realistic walk edge durations checked against Thames/barrier detours (no straight-line river jumps).
- OSI attribution notes preserved in `OSI_META`; no external API calls.

---

## 5. Acceptance Criteria
- [ ] Graph covers Zones `1`–`6`, all 11 corridor termini, Thameslink core, DLR, Tram, Elizabeth line east/west, Overground orbital ring, and Pink Card Reader interchanges with 0 disconnected components.
- [ ] `NODE_TO_OSI_NAMES` covers every matching node in `data/tfl-osi-2026-03-01.csv` with 0 dangling node keys.
- [ ] `getStaticAdjacency()` returns a memoized read-only adjacency structure and graph file stays `< 35 KB` raw.
- [ ] `node --test tests/london-graph.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node scripts/build-osi-data.mjs
node --test tests/london-graph.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
