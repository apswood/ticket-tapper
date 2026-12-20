# Ticket TICK-P08-01: "Next fastest" expanded view & full-screen live departures dashboard

## Metadata
- **Ticket ID:** `TICK-P08-01`
- **Priority:** `P3` (Feature polish: a wall-screen / second-monitor mode for the Next fastest board)
- **Task Plan / Design Reference:** Follow-up to [TICK-P06-04](./TICK-P06-04-multi-terminus-journey-planner.md) (planner tabs, live freshness) / [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md) (attribution)
- **Phase:** Phase 8 (Planner UX & Live Boards)
- **Milestone:** Milestone M8 (Planner UX & Live Boards)
- **Stream Classification:** Stream D (UI/Routing)
- **Target Branch:** `feat/m8-phase8-next-fastest-dashboard`
- **Status:** Done (merged to `main` in `13b3bcc` / v2.2.0)

---

## 1. Context & Objectives
The **Next fastest from** tab already answers "what is the quickest train to every stop from the stations I picked". It lives inside a page with a sidebar, presets and controls, so it is hard to leave running on a second monitor, a tablet on the hallway wall, or a phone propped up on the desk.

Add two levels of focus to that board:

1. **Expand**: the board fills the main column. The sidebar, page intro, presets and shared control bar fold away, and the header stays sticky. One click (or `Esc`) restores the normal layout.
2. **Dashboard mode**: a full-screen live departures board with a **live clock**. It keeps the app's navy and yellow/orange board and nods to real UK station boards in a few accents (a dot-matrix clock, the "Calling at" scroll, cycling pages) without copying any operator's branding, typeface or livery.

Both modes reuse the existing data path (`nfState`, `buildNextFastestBoard`, `dropDeparted`, the 60 s live refresh). Nothing changes in the worker or `/api/departures`.

### 1.1 Design (agreed 8 Dec 2026, see section 7)

#### 1.1.1 Entry points
- Two icon buttons in the Next fastest panel header, next to the status pill: **Expand** (⤢) and **Dashboard** (▣, "Live board").
- Keyboard: `F` toggles dashboard mode while the tab is focused; `Esc` exits either mode.
- Deep link: `#planner?tab=nf&origins=KGX,STP,MOG&board=1` boots straight into dashboard mode. This suits a wall tablet bookmark or home-screen shortcut. Browsers only allow full screen after a user gesture, so a deep link opens the **in-page overlay** (1.1.3) with a one-tap "Go full screen" prompt.

#### 1.1.2 Expand (in-page)
- Adds `.is-nf-expanded` to `#view-planner`. The sidebar collapses like the mobile drawer, the title row and presets hide, and the board header (`.nf-head`) becomes `position: sticky`.
- Rows get more room: the Operator column comes back on narrower widths, and the calling-point diagrams open wider.
- The current filter, origins and expanded rows are kept. Pure CSS plus one class toggle.

#### 1.1.3 Dashboard mode (full screen)
A dedicated `<section id="nf-dashboard" hidden>` overlay that uses the Fullscreen API (`requestFullscreen` on the overlay). Where that is unavailable (iPhone Safari), it falls back to a fixed full-viewport overlay.

**Layout (landscape)**
```
┌──────────────────────────────────────────────────────────────────────────┐
│ DEPARTURES · King's Cross · St Pancras · Moorgate     ▚ 18:15:42 ▚       │
│ Next fastest to every stop        [Live | Choose time]  Tue 8 Dec        │
├──────────────────────────────────────────────────────────────────────────┤
│ NEXT TO GO  18:19 KGX Plat 9  Welwyn Garden City                     2m  │
│   Calling at: Finsbury Park, Alexandra Palace, …  ◀ scrolling ticker     │
├──────────────────────────────────────────────────────────────────────────┤
│ Alexandra Palace       18:19  KGX  Plat 9   On time     arr 18:32    2m  │
│ Arlesey                18:22  STP  Plat B   Exp 18:24   arr 19:03    7m  │
│ Baldock                18:21  STP  Plat A   On time     arr 19:16    6m  │
│ …  (A–Z by destination)                                                   │
├──────────────────────────────────────────────────────────────────────────┤
│ ● Live · updated 18:15:30        Page 1 of 3 ○ ○      National Rail / RDG │
└──────────────────────────────────────────────────────────────────────────┘
```

**Look**: the board keeps the current Next fastest style (navy board, yellow/orange headings, white rows). Dot-matrix is used only for accent elements, not the whole board.

**Real-board nods (subtle)**
- **Live clock (dot-matrix)**: in the top-right corner, a dot-matrix style `HH:MM` with smaller seconds in yellow/orange, drawn with a CSS `radial-gradient` dot mask over tabular figures (no bitmap font, CSP-safe, self-hosted Schibsted Grotesk underneath). London time, ticking every second via a `setTimeout` aligned to the second. The colon dims on alternate seconds, as on platform clocks. The date sits underneath in plain text.
- **Next to go strip**: rows stay **A–Z by destination** (as now). Above them, a pinned strip shows the soonest departure on the board, with its countdown and a single-line **"Calling at:" ticker** that scrolls the stops, like the top line of a real board. The countdown may also use the dot-matrix accent. With `prefers-reduced-motion`, the ticker is static, wrapped text.
- **Board wording**: "On time", "Exp 18:24", "Delayed", "Cancelled" (struck through, red), and a "Due" / "n min" countdown that updates every second from the clock with no refetch.
- **Paging**: rows are sized to the screen height. Overflow cycles in pages every 12 s, with page dots, the way concourse boards cycle. Hovering or touching pauses it.
- **Departing trains**: when a train leaves (`hasDeparted`), its row fades and the rest slide up. It doesn't vanish at the next refetch.
- **Freshness light**: a green "Live" dot; amber "Delayed data" if the last good fetch is over 3 min old; red "Offline, showing timetable" on fallback.

**Practicalities**
- **Screen Wake Lock API** keeps the screen on while the dashboard is open (where supported), released on exit and re-acquired on `visibilitychange`.
- Controls (exit, theme, sort, pause) **auto-hide** after 3 s without pointer movement and return on move or tap.
- **Source**: the dashboard works with both `Live now` and `Choose time`, and **opens in Live** by default. A compact Live / Choose time switch (with the time picker) sits in the header. In Choose time, the corner clock still shows the real time, a "Timetable for 09:00" label replaces the Live light, and countdowns are hidden.
- Portrait / phone: two-line rows (destination and time, then platform, from and arrival), clock in the header, no ticker.

#### 1.1.4 Accessibility
- The overlay is `role="dialog"` with `aria-modal="true"`, a labelled heading, focus moved in on open, focus trapped, and returned to the Dashboard button on exit.
- The clock is `aria-hidden` (no announcement every second). A visually hidden `aria-live="polite"` region announces only "Board updated, N trains" on each refetch.
- Amber-on-black and navy/yellow both meet WCAG AA at board sizes, and status uses text as well as colour.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - `TICK-P06-04`
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P08-04`
- **Concurrency Compatibility:**
  - Can run concurrently with: `TICK-P07-01`, `TICK-P04-01`, `TICK-P04-03` follow-ups (fare data only)
  - Cannot run concurrently with: tickets editing `public/js/view-planner.js`, `public/styles/planner.css` or the planner markup in `public/index.html`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `public/js/nf-dashboard.js` (new, pure ESM): dashboard render, clock, paging, ticker, wake lock, fullscreen/overlay handling. Pure helpers are exported for tests: `formatClock(date)`, `countdownLabel(depMin, nowSec)`, `statusLabel(svc)`, `pageRows(rows, rowsPerPage)`, `nextToGo(rows, nowMin)`.
- `public/js/view-planner.js`: Expand / Dashboard buttons, `board=1` URL param, `F`/`Esc` keys, and handing `nfState` results to the dashboard on each refresh.
- `public/index.html`: header buttons and the `#nf-dashboard` overlay markup.
- `public/styles/planner.css` (or a new `nf-dashboard.css`): expanded layout, dashboard layout in the existing navy/yellow board style, dot-matrix clock mask, ticker animation, reduced-motion rules.
- `public/sw.js`: precache `nf-dashboard.js` (and the CSS if split) and bump `CACHE_NAME`.
- `tests/nf-dashboard.test.mjs`: unit tests for the pure helpers (midnight rollover, countdown "Due", paging, Next to go selection, status wording).

### Out-of-Scope (Explicit Non-Goals)
- New data sources, arrivals boards, or changes to `/api/departures` caching.
- Recreating any operator's or station's actual board design, fonts, logos or sounds.
- Audio announcements.

---

## 4. Technical Constraints & Governance Alignment
- Zero runtime dependencies, strict `script-src 'self'` CSP (no inline scripts or styles injected as text), `escapeHtml()` on every rendered string.
- National Rail / Rail Delivery Group attribution and the "as is" notice must stay visible in the dashboard footer ([ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)).
- Live refresh stays at 60 s (the worker's edge cache is 30 s). The clock and countdowns tick locally and never trigger fetches.
- Timers pause while the page is hidden (`document.hidden`) and stop when the dashboard closes.

---

## 5. Acceptance Criteria
- [x] Expand fills the main column, keeps the filter, origins and open rows, and exits with the button or `Esc`.
- [x] Dashboard opens full screen (or as a full-viewport overlay where full screen is unsupported) with a live London-time clock that stays within 1 s of the system clock.
- [x] Rows stay A–Z by destination in the current navy and yellow/orange style; the Next to go strip shows the soonest departure; countdowns update every second; departed trains fade out without waiting for a refetch.
- [x] The corner clock uses the dot-matrix accent; the rest of the board does not.
- [x] The dashboard opens in Live; switching to Choose time shows the timetable board for the chosen time, with countdowns hidden.
- [x] Overflow pages cycle every 12 s, and pause on hover or touch.
- [x] The "Calling at" ticker scrolls in the Next to go strip, and is static under `prefers-reduced-motion`.
- [x] Freshness light shows Live, Delayed data (over 3 min) and Offline states correctly.
- [x] Screen stays awake where the Wake Lock API is supported, and the lock is released on exit.
- [x] `#planner?tab=nf&board=1` opens the dashboard overlay.
- [x] Keyboard and screen reader: focus trapped and restored, clock not announced, refresh announced politely.
- [x] `npm test` and `npm run check` exit `0`.

---

## 6. Verification Method & Commands
```bash
node --test tests/nf-dashboard.test.mjs
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
Manual: open the dashboard at desktop 1920×1080, tablet 1024×768 portrait and landscape, and phone 390×844. Leave it running past a departure and a page cycle, then toggle offline in DevTools.

---

## 7. Decisions (Andrew, 8 Dec 2026)
1. **Sort order:** keep A–Z by destination. The soonest train is surfaced in the pinned Next to go strip instead.
2. **Look:** keep the current navy and yellow/orange board. Dot-matrix only for accents such as the live clock in the corner.
3. **Modes:** ship both Expand and the dashboard.
4. **Source:** both Choose time and Live, defaulting to Live.

---

## 8. Implementation Notes (8 Dec 2026)
- Built in `public/js/nf-dashboard.js` (pure helpers plus overlay controller), wired from `public/js/view-planner.js`, markup in `public/index.html`, styles at the end of `public/styles/planner.css`. Unit tests in `tests/nf-dashboard.test.mjs`.
- **Expand** keeps the shared control bar (source, time, day, Refresh) visible so the source can still be changed; it hides the sidebar, page intro, quick picks and the panel blurb.
- Entry points: **Expand** and **Live board** buttons in the Next fastest header; `F` opens the dashboard on that tab; `Esc` restores or closes; `#planner?tab=nf&board=1&origins=KGX,STP,MOG` opens the dashboard overlay (no full screen until the Full screen button is tapped).
- Verified in headless Chromium at 1440x900, 820x1100 and 390x844 against a mocked `/api/departures`. Not verified on real hardware: Wake Lock and the browser's own full-screen exit gesture. `npm run test:ui` could not run in the sandbox (no Chrome binary), so run it locally before merging.
