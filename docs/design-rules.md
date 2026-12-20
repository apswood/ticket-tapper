# Ticket Tapper design rules

These rules keep the site clean, modern and easy to use as it grows. Every UI change follows them, and a reviewer can reject a change that breaks one. They describe the system that already exists in `public/styles/app.css` (tokens) and `public/styles/br.css` / `planner.css` (components), so new work reuses it rather than adding to it.

Status: adopted with `TICK-P11-01` (December 2026). Change this file in the same PR as any change to a rule.

---

## 1. Principles

1. **One job per screen.** Each view answers one question. The answer (a fare, a train, a table) is the biggest thing on the page; controls are smaller and sit above it.
2. **Show less, reveal more.** Put the 3 to 5 controls most people use in view. Everything else goes behind a disclosure (`<details>`, "More options", a tab, a select), never in a wall of chips.
3. **Calm by default.** One accent colour, one strong action per panel, no decoration that carries no meaning.
4. **Same thing, same look.** A route filter, a tab row or a station chip looks and behaves the same on every page.
5. **Phone first, desk second.** Design at 360 to 412 px wide, then let it breathe at 1440 px. Nothing may be cut off or scroll the page sideways at any width from 320 px.

---

## 2. Tokens (never hard-code)

Use the custom properties in `public/styles/app.css` `:root`. A new colour, size or radius needs a new token there first, with a light and dark value via `light-dark()`.

| Use | Tokens |
|---|---|
| Surfaces | `--ground` (page), `--surface` (panel), `--raised` (track, input well), `--active` |
| Text | `--ink` (headings, values), `--muted` (body, labels), `--faint` (meta, hints; AA on `--surface` only) |
| Lines | `--border` (panel edge, dividers), `--rule` (table rows) |
| Accent | `--accent`, `--accent-hover`, `--accent-wash`, `--focus` |
| Status | `--positive`, `--negative`, `--warning` and the matching `--pill-*` / `--notice-*` pairs |
| Type | `--fs-title`, `--fs-lede`, `--fs-section`, `--fs-body`, `--fs-table`, `--fs-small`, `--fs-kpi` |
| Space | `--pad` (canvas), `--gap` (16 px between blocks), `--card-pad` (inside panels) |
| Shape | `--radius-panel` 14, `--radius-card` 12, `--radius-control` 8, `--radius-tag` 4, `--radius-pill` |
| Size | `--control-height` 40 (44 on touch), `--row-height` 48 |

The full-screen departure board (`.nfd`) is the one exception: it has its own `--nfd-*` palette per era and must not leak those colours into the rest of the site.

**Spacing scale:** 4, 8, 12, 16, 24, 32, 48 px. Use `--gap` between sibling blocks, 8 px inside a control group, 24 px above a new section.

---

## 3. Colour

- **Accent means "selected" or "the main action".** Not headings, not decoration, not more than one filled accent button per panel.
- Green, red and amber are for meaning only (cheaper, dearer, warning). Always pair colour with text or an icon.
- Contrast: WCAG 2.1 AA in both themes (4.5:1 body, 3:1 large text and control edges). Check both light and dark before merging.
- Operator names are plain text. No operator logos or brand colours (licence rule, ADR-0007).
- TfL line colours (`--line-*` tokens) are for wayfinding only: cross-London route strips and their leg edges. National Rail legs stay neutral. No roundels or TfL logos.

---

## 4. Type

- Two families only: `--font-head` (Schibsted Grotesk) for headings, buttons, labels; `--font` for body.
- Scale: one `h1` per view (`--fs-title`), `h2` panel titles (`--fs-section`), body `--fs-body`, tables `--fs-table`, meta `--fs-small`. No other sizes.
- **Eyebrow + h1 + one-line lede** is the page header. The lede is one sentence, at most about 140 characters. Long lists (station names, boundaries, caveats) go in the page body or a disclosure, never the lede.
- Sentence case for every heading, button and tab ("Fare anomalies", not "Fare Anomalies"). Uppercase only for eyebrows and table headers, which the CSS already does.
- Numbers that line up (fares, times) use `.num` / tabular figures.

---

## 5. Layout

- Content width is capped at `--canvas-max` (1120 px). Do not add full-bleed sections inside the canvas.
- **Page header (`.title-row`).** Title block on the left; at most one small action group on the right (`.title-actions`: a button or two). A filter that has more than 4 options never sits beside the title: it goes on its own row under the header (the CSS does this automatically for a `.segmented` inside `.title-row`).
- **Panel anatomy:** `header` (h2 + one meta line + at most one status pill and one action) → controls → result → footnote. Keep the meta line to one sentence.
- Stack, don't squeeze: if two things don't fit side by side at a width, the second goes underneath. Never let a column shrink below about 28 ch to make room.
- Empty space is fine; a lopsided layout is not. If one column is far taller than its neighbour, restack.

---

## 6. Components

Reuse these. A new component needs a reason in the PR description.

### Buttons (`.btn`)
- One `.btn.primary` per panel, for the main action. Links that leave the site ("Verify on BR Fares") are outline buttons, never primary. Everything else is the default outline `.btn`; use `.btn.compact` in dense rows.
- Labels are verbs, two words at most ("Refresh", "Swap", "Live dashboard").
- Toggle buttons use `aria-pressed` and say their state ("Sound off" / "Sound on").

### Choice controls
| Choices | Use |
|---|---|
| 2 to 4, all short | `.segmented` (sliding pill) |
| 5 to 14 (routes, zones) | `.segmented` in **scroll mode**: one line, scrolls sideways with a fade at the cut edge, selected option kept in view |
| More than 14, or long labels | `<select class="input">` or a search field |
| Switching what the panel shows | Tabs (`role="tablist"`): `.planner-tabs` or `.anomaly-tabs`, one line, scroll mode when they overflow |

- **Never wrap a pill row onto several lines.** A wall of chips is the main source of clutter. Quick picks are one scrollable row (`.chip-scroller`) with a label in front.
- Selected station chips (`.origin-chips`) show what is chosen. Keep them; don't also show the same choice in a second control.

### Horizontal scrollers
Every row that can overflow (`.segmented`, `.anomaly-tabs`, `.planner-tabs`, `.chip-scroller`) uses the shared helper `initScrollFades()` in `public/js/ui-utils.js`, which:
- hides the scrollbar but keeps touch, wheel and keyboard scrolling,
- fades the edge where content is cut (`data-fade="start|end|both"`),
- scrolls the selected option into view when it changes.

### Journey screen (Tickets and Trains)
- Tickets and Trains are two views of one journey. From, To, When, travel mode, Railcard and every option live in `public/js/journey-state.js` and in the URL (only non-default values are written). The calculator and planner read and write the same state.
- The default screen shows a travel mode switch (Station to station, Step-free, My commute), From, To, When and one Search button. Everything else is under one **More options** disclosure.
- More options shows a count of changed options, one removable chip under the form for each, and a "Reset to defaults" button. Options are remembered between visits. A link with a query is the full state, so it does not pick up the visitor's remembered options.
- Controls that do not apply to the current view (ticket details in Trains) are hidden, not disabled.
- Prices come only from the solver adapter (`journey-solver.js`). Each price shows a confidence label and a "Why this price?" link.
- Sizes are in `rem`, tap targets are at least 44 px, and the layout works at 200% text and at 915 x 412 landscape (form and first result without scrolling).

### Pills, tags and notices
- `.pill` for status ("Live", "Timetable estimate"). One status pill per panel header.
- `.crs-tag` for station codes, always next to the full name the first time.
- `.notice-banner` (amber) for one message that changes the decision; `.notice-banner.positive` for a saving; `.notice-banner.info` (neutral) for scope or context. Not for help text.

### Tables
- Left-align text, right-align money and durations, `--fs-table`.
- On phones, hide secondary columns (operator, platform) rather than shrinking text; the first column stays sticky.
- Ranked lists with an action per row (fare anomalies) become **cards** at 820 px and below: `initResponsiveTables()` in `ui-utils.js` copies each heading onto its cells as `data-label`, and CSS lays the row out as a labelled card. Add new tables of this kind to its selector rather than letting them scroll sideways.
- Plain lookup tables (stations, TfL zones) become cards at 640 px and below: add the `card-table` class, a class naming the table, and a rule that makes the name cell the full-width card title.
- Style cells with classes, never inline `style=""` attributes.
- Durations like "18 min" never break across lines (`white-space: nowrap`).

### Icons
- Toolbar buttons may carry a 14-16 px stroke icon (`<svg class="icon" aria-hidden="true">`, `stroke="currentColor"`, 1.5 px stroke) before a text label. The label is the accessible name: keep it, and on the narrowest phones hide it visually with the `.sr-only` pattern rather than deleting it.
- Change a button's label through its label `<span>`, never `textContent` on the button, or the icon is lost.

### Loading states
- While content loads, show shimmer placeholders (`skeletonHtml()` in `ui-utils.js`, or the `.skel` markup in static HTML) the rough shape of what is coming, not a "Loading..." sentence. They carry `role="status"` and a screen-reader label.
- Data that updates by itself says how fresh it is ("Updated 20 s ago") next to its Refresh button.

### Empty and error states
- Build them with `emptyStateHtml()` and `errorStateHtml()` in `ui-utils.js`: an icon, one plain line, and at most one button that does something useful (Reset filters, Retry).
- Say what happened and what to do next in everyday words. No "CRS", "OSI" or feed names.

### Station search
- Every station dropdown gets type-ahead search: add `data-station-picker` to the `<select>` and `initStationPickers()` does the rest. The select stays the source of truth and fires `change`.

### Sound (departure board only)
- All sound goes through `nf-sound.js`: one master volume and limiter, synthesised, no audio files. Off until the person turns it on; the choice is remembered.
- A sound follows something on screen (a flap turning, a sign lighting) and is timed to it. No sound on the main site.

---

## 7. Responsive rules

Check every change at **360, 412, 768, 1024 and 1440 px**, light and dark.

- Nothing scrolls the page sideways. Only scrollers (above) and `.table-wrap` may scroll horizontally.
- Fixed and full-screen overlays (`.nfd`, drawers) use `grid-template-columns: minmax(0, 1fr)` or `min-width: 0` on flex children so long content can't widen them.
- Touch targets are at least 44 × 44 px under `(pointer: coarse)`.
- Large display type (clock, KPI) uses `clamp()` with a phone value that fits beside the title, or stacks under it.
- Long names (stations, destinations) truncate with an ellipsis on one line in boards, and wrap in tables.

---

## 8. Motion

- Use `--t-ui` for hover and press, `--t-calm` for entrances, with `--ease-out`.
- Animate opacity and transform only.
- Everything has a `prefers-reduced-motion: reduce` fallback with no movement.
- Page changes cross-fade the page area with the View Transitions API (`withViewTransition()` in `app.js`): 120 ms out, 200 ms in. Instant where unsupported or with reduced motion.

## 8b. Performance budget

- `npm run check:dist` fails if the calculator page's boot (HTML, CSS, scripts and modulepreloads, gzipped) passes **30 requests or 220 KB**, or the explainer passes **10 requests or 60 KB**. Raise a budget only with a reason in the PR.
- New views, charts and big data files load with `import()` or `loadCharts()` the first time they are needed, not at boot.
- Never put `?v=` on imports or add `/js/*` or `/styles/*` rules to `_headers`: the build fingerprints file names and marks them immutable.

---

## 9. Copy

- Plain English, short sentences, sentence case, no exclamation marks.
- Say what the thing does, not how it's built ("Live departures", not "Live Darwin LDBWS"; technical source names go in the footnote).
- Use the station's full name in prose, and the CRS code only as a tag.
- Name the Convenience Cost as "the Convenience Cost".

---

## 10. Accessibility (non-negotiable)

- Every control has a visible label or `aria-label`; groups use `role="group"` with a label.
- Visible focus ring (`--focus`) on everything focusable; never `outline: none` without a replacement.
- Tabs follow the ARIA tabs pattern (arrow keys, Home/End).
- Live regions (`aria-live="polite"`) for results that update without a page change.
- `npm run test:ui` (headless smoke + a11y) passes.

---

## 11. Review checklist (paste into the PR)

- [ ] Uses tokens only, no new hard-coded colours or sizes
- [ ] One `h1`, one-sentence lede, filters with more than 4 options under the header
- [ ] No pill or chip row wraps onto a second line; long rows use scroll mode
- [ ] At most one primary button per panel
- [ ] No sideways page scroll at 320 to 1440 px; screenshots at 412 and 1440 px attached
- [ ] Light and dark checked, AA contrast
- [ ] Reduced-motion fallback for any new animation
- [ ] Loading states use shimmer placeholders; icon buttons keep their text label
- [ ] Empty and error states use `emptyStateHtml()` / `errorStateHtml()`; station dropdowns have `data-station-picker`
- [ ] `npm run check:dist` load budget passes after `npm run build`
- [ ] `npm test`, `npm run check`, `npm run test:ui` pass
