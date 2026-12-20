# Ticket TICK-P13-09: Unified search-first `station-picker.js` with qualifiers, recents and line dots

## Metadata
- **Ticket ID:** `TICK-P13-09`
- **Priority:** `P2`
- **Task Plan / Design Reference:** [Design rules](../design-rules.md), [ADR-0009](../adr/0009-zone1-6-unified-routing-and-walking-convenience-cost.md)
- **Phase:** Phase 13 (London Zones 1–6 Complete Network, Cross-Corridor & Smart Walking Calculator)
- **Milestone:** Milestone M13 (Zones 1–6 Network & Smart Walking)
- **Stream Classification:** Stream E (Accessibility)
- **Target Branch:** `feat/m13-unified-station-picker`

---

## 1. Context & Objectives
With `659+` Zone 1–6 stations, the current `station-picker.js` and duplicated inline picker in `view-calculator.js` fall short for a one-handed phone commuter:
- Opening an empty picker shows grey prose instead of Recent stations + Popular hubs.
- Apostrophe-free queries fail (`"kings cross"`, `"earls court"`, `"shepherds bush"`).
- Results silently truncate at `8` with no count footer.
- Duplicate station names (`Edgware Road`, `West Hampstead`, `Bethnal Green`, `Paddington`, `Hammersmith`, `Shepherd's Bush`) look identical on the title line.
- Clicking the magnifying glass before `tfl-zones.js` finishes loading flashes `"No matching station found"`.

Upgrade `public/js/station-picker.js` into ONE shared, accessible, search-first combobox component reusable across Calculator, Cross-London, Planner, and Split-stop.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P13-04`
  - `TICK-P13-05`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P13-10`
  - `TICK-P13-11`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/station-picker.js`:
  - Reuse `foldStationQuery()` from `tfl-lookup.js` (zero duplicate folding!) so `"kings cross"`, `"earls court"`, `"shepherds bush"`, `"st pancras"`, `"kgx"`, `"e14"` match cleanly.
  - Warm-preload callback (`onOpen` / idle/pointerenter `ensureTflZonesLoaded()`) showing shimmer placeholder (`skeletonHtml()` from `ui-utils.js`) while loading — NEVER flashing `"No matching station found"`.
  - **Zero-query view:** show **Recent stations (last 3)** + **Popular hubs (4)** before typing for 1-thumb selection.
  - **Unambiguous row markup:** bold `Station Name` + crisp `qualifier` when ambiguous (e.g. `(Bakerloo)` vs `(Circle · District · H&C)`, `(Mildmay)` vs `(Jubilee)` vs `Thameslink`) + compact Zone pill (`Z1`, `Z2/3`) + 6–8 px `--line-*` colour dots (NR neutral; zero TfL roundels/logos!).
  - **Pagination transparency:** show `12` results by default with footer `"Showing 12 of N — keep typing to narrow"` when truncated.
  - Preserve full ARIA combobox semantics (`role="combobox"`, `aria-expanded`, `aria-activedescendant`, `ArrowUp`/`ArrowDown`/`Enter`/`Escape`, focus restoration, `>= 44×44 px` coarse touch targets) and store exact `data-station-id` + `data-tfl-name` alongside `<select>` source of truth.
  - Use shared `escapeHtml()` from `ui-utils.js` (single escaping helper).
- `public/styles/app.css`: add compact picker row / qualifier / zone-pill / line-dot / footer rules using tokens only (`light-dark()`, WCAG AA 4.5:1 / 3:1, `>= 44 px` coarse height, `prefers-reduced-motion`).
- `tests/station-picker.test.mjs` (new): test apostrophe-free ranking, duplicate disambiguation output, zero-query recents + popular hubs, `12`-of-`N` truncation footer, loading state (no empty-state flash), and XSS escaping of query string / station labels.

### Out-of-Scope (Explicit Non-Goals)
- Replacing `#in-from`/`#in-to` wiring inside `view-calculator.js` (`TICK-P13-10`) or `planner-split-crs` (`TICK-P13-12`).
- Editing `public/index.html`, `public/js/view-calculator.js`, or `public/js/view-planner.js`.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime deps; strict CSP; tokens only (`docs/design-rules.md` §§2, 6, 7, 10).
- No TfL roundels, operator logos, or brand colours (`ADR-0007`).
- Keep `station-picker.js` lean (negligible delta on boot budget; verify gzipped size).

---

## 5. Acceptance Criteria
- [ ] Single shared `station-picker.js` handles zero-query recents/hubs, shimmer loading state, apostrophe-free search, duplicate qualifiers, Zone pills, `--line-*` dots, and `12`-of-`N` truncation footer.
- [ ] Keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`) and `>= 44×44 px` touch targets meet WCAG 2.1 AA in light & dark themes.
- [ ] Crafted XSS query (`<img src=x onerror=alert(1)>`) renders safely as escaped text.
- [ ] `node --test tests/station-picker.test.mjs`, `npm test`, and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/station-picker.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
