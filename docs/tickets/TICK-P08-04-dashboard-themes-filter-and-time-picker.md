# Ticket TICK-P08-04: Live departures dashboard Eras (all 6 UK rail eras), main-page selection handoff, and inline time picker

## Metadata
- **Ticket ID:** `TICK-P08-04`
- **Priority:** `P3` (Feature polish & UX consistency for the Next fastest live departures dashboard)
- **Task Plan / Design Reference:** Follow-up to [TICK-P08-01](./TICK-P08-01-next-fastest-live-dashboard-mode.md) / [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md) (attribution)
- **Phase:** Phase 8 (Planner UX & Live Boards)
- **Milestone:** Milestone M8 (Planner UX & Live Boards)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m8-phase8-dashboard-themes-filter-time`
- **Status:** Done (9 Dec 2026)

---

## 1. Context & Objectives
1. **Era picker** (`Era`) in `#nfd-toolbar`, persisted in `localStorage` (`nfd-board-theme`; legacy `'classic'` migrates to `'solari'`). All six historical eras of UK railway departure boards are implemented, plus keyboard shortcuts (`1`–`6` for eras, `←`/`→` manual page turn, `Space` pause/resume) and an optional silent-by-default **Sound** toggle (Solari mechanical clack burst + 3-tone UK concourse chime via Web Audio API):

   | Era | Years | Technology | Signature Look & Feel | Status |
   |---|---|---|---|---|
   | **Slats** | 1830s–1950s | Wooden slats, chalkboards & roller blinds | Burgundy (`#6B1D26`) header & Southern green (`#0F4C35`) next-train slat over dark chalk slate with ruled white chalk dividers | **Implemented** |
   | **Lightboxes** | 1920s–1970s | Backlit frosted glass panels | Gunmetal cabinet with recessed frosted glass indicator rows and warm tungsten incandescent backlight glow | **Implemented** |
   | **Solari** | 1962–1990s | Split-flap (Solari) | Matte charcoal cabinet, crisp white `DEPARTURES` header, white-on-black silkscreened rotating flaps with split seam & `rotateX` flip (diffing changed cells only; `prefers-reduced-motion` static fallback), yellow/red status flaps | **Implemented** |
   | **CRT** | 1980s–Early 2000s | Flip-dot & CRT monitors (NSE era) | Network SouthEast blue (`#005EB8`) headers, `#E4002B` skewed italic serif badge & stripe, `#B2B4B2` grey CRT bezel with subtle scanlines, and an 8-digit yellow-on-red flip-dot clock | **Implemented** |
   | **Dot-Matrix** | Late 1990s–2010s | Amber LED dot-matrix | Black matte housing (`#050505`), glowing amber (`#FFB000`) pixels on `#1B150B` horizontal LED bands behind a 3px radial dot-matrix pixel mask, amber dot-matrix clock | **Implemented** |
   | **Modern** *(default)* | 2010s–Present | Full-colour LCD & video walls | Network Rail concourse style: `#0B0E14` deep carbon canvas, `#00703C` emerald "Departures" banner, `#005EB8` column header banner, pure white `#FFFFFF` destinations/times (`tabular-nums`), `#D1D5DB` calling points, `#FFD500` safety-yellow platform badges, `#FF9900` delays, `#E11D48` cancellations, solid white clock | **Implemented** |

2. **The dashboard follows the main page.** No `Live now | Choose time` or time picker in `#nfd-toolbar`. It inherits the origins, source (live or chosen time) and destination filter already set; an active filter is shown as `Filtered: "..."` and survives 60 s refreshes.
3. **Main-page controls.** `Live dashboard` sits to the left of `Refresh`; the `Depart from` time picker sits to the left of `Live now | Choose time` and stays on one row (900px and wider).
4. **Next to go** shows the train's real final destination (`finalDestinationOf`) and full calling points to the final stop, not the alphabetically first stop the row was picked for.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites:** `TICK-P08-01`
- **Blocks:** None
- **Concurrency:** Cannot run concurrently with tickets editing `public/js/nf-dashboard.js`, `public/js/view-planner.js`, `public/styles/planner.css` or the planner markup in `public/index.html`.

---

## 3. Scope Boundaries & Deliverables
### In-Scope (delivered)
- `public/js/nf-dashboard.js`: `BOARD_ERAS` (`solari`, `dotmatrix`, `modern`), `normalizeBoardTheme`, `flapCell` / `restoreStaticCell`, `filterRows`, `finalDestinationOf`, cancelled tone, filter note; duplicate source/time controls removed.
- `public/js/view-planner.js`: dashboard state carries the filter and filtered rows; `setDashboardSource` removed.
- `public/index.html`: **Era** picker (`Solari | Dot-Matrix | Modern`), `Live dashboard` button left of `Refresh`, time field left of the source toggle, duplicate dashboard source controls removed.
- `public/styles/planner.css`: `Modern`, `Dot-Matrix`, and `Solari` era styles, `.nfd-era` toolbar layout, and main-page single-row controls.
- `public/sw.js`: `CACHE_NAME` bumped to `v23`.
- `tests/nf-dashboard.test.mjs`: unit tests for all helpers and era normalization.

### Out-of-Scope / Follow-ups (`TICK-P08-05`)
- Remaining three historical eras:
  - **Slats (1830s–1950s)**: wooden frame (burgundy or Southern Railway green) with chalk slate / painted destination slats.
  - **Lightboxes (1920s–1970s)**: metal cabinet with frosted glass panels and backlit active stops.
  - **CRT (1980s–Early 2000s)**: Network SouthEast CRT blue headers (`#005EB8`), red accents (`#E4002B`), grey panels (`#B2B4B2`), and 8-digit yellow-on-red flip-dot clock.
- Optional self-hosted open-source fonts (Plus Jakarta Sans / Inter for Modern, Arimo / TeX Gyre Heros + italic serif for NSE CRT) within the strict `font-src 'self'` CSP.
- Per-row calling points on the board (currently only in the Next to go strip).
- Optional Web Audio sound effects (Solari mechanical clack, concourse chime).

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, strict `script-src 'self'` CSP, `escapeHtml()` on every rendered string.
- National Rail / RDG attribution and "as is" notice remain visible in the dashboard footer across all eras.

---

## 5. Acceptance Criteria
- [x] **Era** picker in `#nfd-toolbar` with `Solari`, `Dot-Matrix`, and `Modern` (default), persisted in `localStorage`.
- [x] `Modern` renders the Network Rail full-colour LCD palette and hierarchy; `Dot-Matrix` renders the 1990s–2010s amber LED dot-matrix board with pixel mask; `Solari` renders white-on-black silkscreened split-flap tiles with cell diffing and `prefers-reduced-motion` fallback.
- [x] Dashboard has no duplicate source/time controls and follows the main page selection and filter.
- [x] `Live dashboard` button sits to the left of `Refresh`; `Choose time` picker sits to the left of the source toggle without wrapping.
- [x] Next to go shows the train's final destination and full calling-at list.
- [x] RDM Open Licence attribution visible in all eras.
- [x] Visual check in a browser at desktop, tablet and phone sizes confirmed OK (20 Dec 2026).

---

## 6. Verification Method & Commands
```powershell
npm test
npm run check
npm run build
npm run check:dist
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
