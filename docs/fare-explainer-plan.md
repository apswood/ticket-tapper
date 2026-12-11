# "Why this price?" fare explainer: milestone plan (v3)

9 Dec 2026 · Andrew · v2 read the real Ticket Tapper repo (v2.2.0, `main` plus M9 work). v3 records Andrew's answers to the open questions and a second screenshot, and makes the explainer **milestone M10, starting after M9 closes**.

## Decisions from Andrew (9 Dec)

| Question | Decision |
|---|---|
| Input style | Station pair, date and time, with an optional price (my recommendation, accepted for this version). |
| Tone | The framing is **"the Convenience Cost"**, not "cost of flexibility". Copy and the write-up use this name. |
| Usage measurement | A real path is fine: serve the view at `/why-this-price` so the Worker traffic labels see it (details under Engine and data design). |
| First-release scope | Terminus pairs for initial testing. The first release must cover **every station pair within the current South East commuter scope**, confirmed as the 95 core stations on all 11 shipped corridors plus Thameslink and Elizabeth line through fares. |
| The £13.70 total | Two singles for 1 adult, no railcard. Out: Sat 12 Dec 2026, 16:19 Euston to Milton Keynes Central (arrives 16:56), LUMOFIXED £6.90, standard class, that train only, no refunds, limited availability. Back: Sat 19 Dec 2026 Milton Keynes Central to Euston, £6.80 by subtraction (train and fare name not captured). The visible return trains were the 18:17 and 18:29 at £17.90. |
| Order against M9 | **Wait for M9.** The explainer is a new milestone after it. Plan now, and shape the M9 work in progress so it can be reused (see "What M9 should leave behind"). |
| Lumo-only fares | Andrew believes the DB does not hold Lumo-only fares fully. I confirmed the curated table (`FARES_DB`) has no Lumo-only row. The raw feed does (see the worked example), so this is a data-build gap, not a missing source. It becomes a ticket (P10-02). |

## Summary

Build a "Why this price?" explainer as a new view of Ticket Tapper (`#explain`, lazy-loaded like `#planner`). It takes a journey someone has already seen on a booking site and breaks the price into four things: ticket type, which trains it is valid on, when it is valid, and whether it is a limited-quota fare. It then lists the cheapest reasonable alternatives with the trade-off in plain English.

What changed since v1 of this plan: the engine is much bigger than assumed, and the repo already holds almost everything the decoder needs. The Rail Data Marketplace (RDM) fares feed that Ticket Tapper already uses lists every walk-up fare for a station pair with its ticket code, fare name, restriction code, route (any permitted or a named operator) and break-of-journey rules. That means the decoder can be built around **candidate matching against real flows**, with the user's pasted price used to narrow the list, rather than around a hand-made alias table.

Recommendation, unchanged in spirit:

1. Ship the decoder first (P10-01 to P10-05). It is useful on its own.
2. Add the savings ladder second (P10-06), reusing the split and railcard code from M9.
3. Treat quota fares (Lumo fixed-train, Advance) as "what you saw", never predicted. The feed does not contain them, and this is now confirmed, not assumed (see the worked example).

UI scope statement, shown on every result, generated from the corridors the app actually covers rather than a "South East" boundary: "Covers journeys to London on the corridors in Ticket Tapper (list). Other journeys may be missing or wrong." Out of scope: buying tickets, live availability, Advance and other quota prices, Scotland and Wales, Eurostar, sleepers.

## What exists today (from the repo)

| Area | Fact |
|---|---|
| Coverage | 95 core stations on 11 corridors: WCML (to Milton Keynes, with some stations north added in P09-05), ECML, MML to Bedford, BML to Brighton, SWML, PDL, WRL, GWML (to Oxford), GEML (to Colchester), SEML (to Ashford), HS1; plus Thameslink (TL) and Elizabeth line (XR) cross-London through fares; 107 London Zones 1-3 `NR:` stations; the planner accepts any National Rail CRS code. |
| Fares in the browser | `FARES_DB`: 1,592 hand-curated rows in `public/js/data.js` (459 KB). Columns: route, origin, destination, ticket type string, operator text, adult fare, travel window, Travelcard flag, break-of-journey out and back, Network and 16-25 eligibility, notes, and a restriction code. Mostly day returns, with singles derived or stored as `singleFare` (1,352 rows carry one). Operator validity is only free text ("LNR Only", "Fast TOC Only", "Not Gatwick Express", "Via Woking"). |
| Fares from the feed | The RDM Fares (RSPS5045), Timetable (CIF) and Routeing Guide feeds sit in `data/` on Andrew's machine (gitignored, about 250 MB for fares alone). `scripts/miner/` reads them at build time: `fares.mjs` returns every fare for a pair as `{ticket, name, type, dayOnly, pence, restriction, route, toc, boj}`; `validity.mjs` evaluates restriction codes and route codes against a real train; `timetable.mjs` gives trains with TOC and calls. Output is committed as generated modules with a `sourceHash` freshness test (ADR-0003). |
| Time restrictions | `planner-fares.js` (generated, 213 station pairs) holds, per operator, the minutes of the day a ticket is barred, for one pinned weekday (`2027-01-12`) and weekend (`2027-01-16/17`). Returns only, boarding-station based. |
| Railcards | `calcEffectiveFare` in `engine.js` already models Network (33.4% off, £13 weekday minimum, not before 10:00 Mon-Fri, no minimum at weekends and bank holidays), 16-25 and 26-30 (£12 minimum, £23.60 on Anytime Travelcards, July/August exemption for 16-25), Two Together, Senior, Disabled Persons and 16-17 Saver, all with exact `floorTo5p` rounding (ADR-0002). It returns an explanation string and eligibility flags, which the receipt can reuse as-is. |
| Splits | `rail-splits.js` and `railcard-splits.js` read `rail-splits-data.js` (113 KB, precomputed by the miner for about 185 journeys on 2027-01-12). The calculator shows rail splits (P09-02, P09-04). Splits are looked up, not searched on demand. |
| Operators | `TOC_NAMES` maps feed codes to plain names, including Lumo (`LD`, `LF`). The planner already identifies each train's operator from Darwin or the timetable. |
| Verification | `scripts/verify-fares.mjs` (data sanity) and a 45-journey split benchmark (`tests/fixtures/split-benchmark.json`) exist. Fare checking against BRFares was done through the official feed because BRFares blocks automated checks. |
| Platform | Zero runtime dependencies, vanilla ESM, Cloudflare Workers Static Assets with a thin Worker for `/api/departures`; strict CSP (`script-src 'self'`); offline PWA with a precache list checked by `npm run check`; hash routes (`#calculator`, `#planner`, `#anomalies`); allowlisted URL params; light and dark themes; headless UI smoke and accessibility test (`npm run test:ui`). Cloudflare Web Analytics beacon and Worker traffic labels shipped in 2.1.0. |
| Licence | ADR-0007: RDM Open Licence Data Sharing Agreement. Every surface showing feed data must carry Rail Delivery Group and National Rail attribution, a non-endorsement line and an "as is" notice. `check-site.mjs` enforces this in CI. |
| Process | Work is ticketed (`docs/tickets/TICK-Pnn-mm-*.md`), branched per ticket, verified with `npm test`, `npm run check` and `verify-ticket-queue.py`, and recorded in `docs/tickets/README.md`. Milestones M0-M9 exist; M9 (super-split) has open tickets, so this work is **M10**. |

I did not run the test suite or deploy anything. Counts are from the files and the feed as they stand on Andrew's machine today.

## Worked example, now checked against the feed

Euston to Milton Keynes Central, Saturday 12 December 2026. Feed fares for MKC to EUS (the same prices apply EUS to MKC) at the pinned date, sequence 972:

| Price seen | What it is | Valid on | Restriction | In the feed? |
|---|---|---|---|---|
| £6.90 | Lumo fixed-train fare (the screen says specified train only, no refunds, limited availability) | One train | Not applicable | **No.** Not in the feed. This is a quota fare, which confirms the plan's "show as seen, never predict" rule. |
| £17.90 | Super Off-Peak Day Single (`SOK`) | **Avanti West Coast only** (route 00043) | MK (outward) / KM (from London) | Yes |
| £19.20 | Super Off-Peak Day Single (`SOK`) | Any permitted (route 00000) | MK / KM | Yes. This answers "where did £19.20 come from": it is the any-permitted version of the same ticket, not an Anytime fare. |
| £17.50 | Off-Peak Single (`LSO`) | **Lumo only** (route 01476, issuer FRS) | MB | Yes. Lumo also has walk-up Anytime Single £25.00 (`LSA`) and Off-Peak Return £25.00 (`LRO`). |
| £24.20 | Off-Peak Day Single (`CDS`) | Any permitted | LW | Yes |
| £25.30 / £25.90 | Anytime Day Single (`SDS`), Avanti-only / any permitted | | none | Yes |

### Second screenshot: returns with a Network Railcard (Sat 12 Dec out, Sat 19 Dec back)

Andrew's second capture shows the Euston to Milton Keynes return fares with a Network Railcard. It matches the feed and the engine on every line I can read, so it makes a strong fixture:

| Fare on screen | Price | With Network Railcard | Feed fare | Engine check (adult x 0.666, floored to 5p) |
|---|---|---|---|---|
| Super Off-Peak Return, "Valid only on Avanti West Coast" | £18.90 | **£12.55** | `OPR` Avanti-only (route 00043) | 12.59 floors to 12.55 |
| Super Off-Peak Return (any permitted) | £19.70 | £13.10 | `OPR` any permitted (route 00023) | 13.12 floors to 13.10 |
| Off-Peak Return, Avanti-only | £40.10 | £26.70 | `SVR` route 00043 | 26.71 floors to 26.70 |
| Off-Peak Return, any permitted | £40.20 | £26.75 | `SVR` route 00000 | 26.77 floors to 26.75 |
| A single at £19.20 on the results row above | £19.20 | £12.75 | `SOK` any permitted | 12.79 floors to 12.75 |

Two points to take from it:

- The £13 Network weekday minimum fare does not bite because it is a Saturday, which matches the engine's weekend rule (no minimum at weekends). A weekday case is still needed to test the minimum.
- The site lists the **trains each fare is valid on**: the Avanti-only fare shows out 16:16, 16:43, 16:53 and back 18:17, 18:29, 18:55; the any-permitted fare shows out 16:23, 16:39, 16:46, 16:56 and back 18:30, 18:35, 18:49, 19:00, 19:05. That is a ready-made test for the miner's `routeValid` and `ticketValid` by train, and for the explainer's "valid on" badge. It also explains why the 16:19 Lumo train is in neither list.

Capture these lists as fixtures. For the quota test, the out leg is fully pinned down (16:19, LUMOFIXED, £6.90, Sat 12 Dec). The return leg is not, because the page is closed: keep it as an `unknown` case (only the £6.80 by subtraction) and do not assert a fare name for it. A fresh search for Sat 19 Dec would pin it down.

Corrections to v1 of this plan:

- £17.90 is not an "any operator" Off-Peak or Anytime fare. It is the cheaper, Avanti-only version of the Super Off-Peak single, regulated and not quota-limited. The £11 gap to the £6.90 fare is therefore a train-and-operator choice, not a price for flexibility; it is the Convenience Cost of choosing a train and operator. Suggested copy: "£17.90 is a Super Off-Peak Single valid only on Avanti trains. The same ticket valid on any operator is £19.20. The £6.90 fare is a Lumo fixed-train fare sold in limited numbers, so it is not in the published fares."
- The Lumo-only walk-up fares exist in the feed. Lumo is not an "unknown operator". Only its fixed-train fare is.
- Super Off-Peak is a Saturday fare here (restriction MK/KM: nothing barred at weekends), so a Saturday screenshot does exercise validity rules. It just shows no peak effect.
- The £13.70 total is two singles (£6.90 out, about £6.80 back), not a return, so v1's guess was right and the feed has nothing that cheap. The out leg is a pinned quota test case and the return leg an `unknown` case.
- Lumo-only walk-up fares are in the feed but not in `FARES_DB`. P10-02 must keep them in the generated explainer data (route 01476, issuer FRS) and check that the miner's route validity maps them to Lumo trains. `validity.mjs` has a Lumo pattern, but I have not tested a Lumo train through it.

Note for later: the `super-split-plan.md` quotes £17.90 as an "off-peak single" for MKC to Euston. The feed says it is the Avanti-only Super Off-Peak Day Single. Worth correcting wherever that line is reused.

Weekday demo (replaces v1's "better commuter demo"): a weekday leaving London about 17:30 to a stopping-train station on a corridor with an evening peak and a Network Railcard. Pick the exact pair from the 10 test journeys in P10-01.

## Challenging the assumptions (updated)

| Assumption | Reality | Plan |
|---|---|---|
| We can reverse engineer any price | Walk-up fares are in the feed and explainable exactly. Quota fares (Advance, Lumo fixed, other operator-only) are not. Confirmed with the £6.90 example. | Exact for feed fares, "as seen" for the rest. Never forecast a future price. |
| A price identifies a fare | One pair has about 18 feed fares and some share a price (for example £25.30 appears as both an Avanti-only Anytime single and an Off-Peak Day Return). | New match state `ambiguous`: show all candidates at that price, then narrow by operator and departure time. Add the fare-name field as a filter, not a lookup key. |
| We need an alias table for fare names | The feed carries the display name (`Off-Peak Single`, `Super Off-Peak Day Single`). Operator-specific names ("LUMOFIXED") are the only gap. | Small alias list for quota-fare names only. |
| Fare data needs a DTD portal licence | The repo already uses the RDM Open Licence (ADR-0007) with enforced attribution. | Reuse the attribution block. Confirm once that showing restriction text and operator badges fits the agreement, since I read the ADR, not the agreement itself. |
| "South East" is the boundary | Coverage is defined by shipped corridors and by which flows exist in the generated data. Milton Keynes, Peterborough, Brighton, Oxford, Colchester and Ashford are all in. | Scope check = "both stations have flows in the explainer data". Banner text generated from the corridor list. |
| Peak and off-peak is one rule | Restriction codes (MK, KM, LW, JD, MB, C4...) differ by flow, direction and operator, and bar different times by day type. | Show the bar times from restriction data for the day type of the date entered, not a generic peak window. |
| Railcards just take a third off | Already modelled with minimum fares and eligibility flags. Advance and quota fares are not modelled for railcards. | Reuse `calcEffectiveFare`. Add an "unknown for this fare" state for quota fares. |
| Splits are always fine to suggest | Splits are precomputed for about 185 journeys on one date, not searched live. | Show split rows only where `rail-splits-data` has the journey, label the date, and apply a minimum saving. |
| Copying the booking site look helps | Same as v1, plus RDM non-endorsement terms. | Plain-text operator names, no logos or brand colours. Existing non-endorsement footer. |
| Prices are stable enough to explain once | Data is pinned to a feed sequence and a date (fares 972, 12 Jan 2027). | Show "fares as of" (feed sequence and date) on every result. Rules stay in data. |

## UI concept (small changes from v1)

Same three stacked panels in the repo's railway-desk style, light and dark, state in the URL.

1. **Tell us what you saw.** From and to (existing station search, any covered station), date, departure time, optional price, optional fare name, optional operator and railcard. Price is now optional, because with a pair, date and time the engine can already list the fares valid on that train. That list is useful on its own and answers "what could I have bought instead" without needing a price.
2. **Price receipt.** One row each for ticket type, valid on, when, availability and railcard, as in v1. The "When" row draws the bar times from restriction data for that day type. Match states: `exact`, `ambiguous` (several fares at that price), `type-only` (name known, no matching price), `quota` (looks like an operator fixed fare), `unknown`.
3. **Savings ladder.** Cheapest first: later train outside the bar, operator-only ticket (for example the Avanti-only £17.90 against the £19.20 any-permitted), railcard (with the minimum fare shown when it bites), split from `rail-splits-data`, Super Off-Peak against Off-Peak where the time allows. Each row has saving, what you give up (neutral grey tag, never red) and confidence (`exact` from the feed, `as seen` for the user's own quota price).

Accessibility and quality gates are the repo's existing ones: keyboard and screen-reader friendly real list markup, readable at 390 px with no horizontal scroll, light and dark, and `npm run test:ui` extended to the new view.

## Engine and data design

- **`public/js/explain.js`**: pure ES module, no DOM, no new dependencies. Reuses `calcEffectiveFare`, `floorTo5p`, the split lookups and `TOC_NAMES`. Prices in pence at the boundary, matching the miner (the existing engine works in pounds with `floorTo5p`, so convert once at the edge).
- **`public/js/view-explain.js`**: lazy-loaded view, wired into `app.js` the way `view-planner.js` is, with allowlisted URL params for the new inputs and a precache entry in `sw.js` (the check script fails otherwise).
- **`public/js/explain-data.js`**: generated by a new `scripts/build-explain-data.mjs` using `scripts/miner/fares.mjs`, `validity.mjs` and `timetable.mjs`, committed with a `sourceHash` freshness test, in line with ADR-0003. Contents: per pair, the feed fares (ticket code, name, single or return, pence, restriction, route id); a route table (code, plain name, list of operators or "any permitted"); a restriction table (code to bar times by weekday, Saturday, Sunday, with bank-holiday behaviour); feed sequence and date; licence strings.
- **Size and scope.** Andrew's rule: terminus pairs for initial testing, **every station pair within the current South East commuter scope for the first release**. Andrew confirmed "current scope" means the 95 core stations on the shipped corridors, with pairs on the same corridor plus the through-London pairs (Thameslink, Elizabeth line). That is roughly 3,000 to 5,000 pairs rather than 9,000, because stations on different corridors only pair through London. At about 16 fares a pair in compact tuples that is an estimate of 0.5 to 1 MB raw and 100 to 200 KB gzipped, to be measured in P10-01. Shard per corridor, lazy-load only the shard for the entered stations, and give the data a size budget in `check-site.mjs` (today only `app.js` and `charts.js` have one). The build takes a `--terminus-only` flag so the first test release stays small.
- **A real path for usage numbers.** Serve the view at `/why-this-price` instead of `#explain`. The Worker (`src/worker.js`) already runs first for every path except `/js/*`, `/styles/*` and `/fonts/*` and labels each request, so the path appears in the traffic dataset (`blob4`) with no new tracking. Needs: a built `dist/why-this-price/index.html` (or a Worker rewrite to `index.html`) because `not_found_handling` is the 404 page, a service-worker navigation and precache entry, an allowed entry in `check-site.mjs`, and a check that `traffic.js` records the path only and never the query string, since the query carries the user's journey (ADR-0004, privacy by construction). Keep the state in the query string for sharing, as the calculator does.
- **Date handling.** The restriction data is for one pinned weekday and weekend. Map the entered date to weekday, Saturday, Sunday or bank holiday and warn when the date is outside the feed's validity.
- **Matching.** Filter feed fares by pair and direction, then by operator or train if known, then by pence. Zero matches with a known name gives `type-only`. A name that matches only an alias gives `quota`. Several matches gives `ambiguous` with the narrowing facts.
- **Tests** (extend the existing `node --test` suite, offline): the six MKC to EUS fares above, an `ambiguous` case at £25.30, a Lumo-only `LSO` case, the `quota` case at £6.90, a weekday evening peak case with restriction bars, a Network Railcard £13 minimum case, a 16-25 minimum case, an out-of-scope pair, and an unknown fare name. Include a drift test that fails if `explain-data.js` is older than the miner code.

## Milestones

Andrew's decision: the explainer is a **new milestone, M10, that starts after M9 closes**. Only P10-01 (read-only planning and sizing) may run while M9 is still open. Each ticket follows the repo loop (branch, implement, `npm test`, `npm run check`, `verify-ticket-queue.py`, ledger entry) and is shippable alone.

| Ticket | Delivers | Done when |
|---|---|---|
| **TICK-P10-01** Spike and ADR (can start now) | ADR-0008 for the explainer. 10 test journeys across corridors, including one weekday evening peak with a Network Railcard and the Euston to Milton Keynes Saturday cases. Measure data size for terminus and all-pairs coverage. One licence check (restriction text and operator badges). Fixtures captured from both screenshots. | ADR merged, size estimates recorded, journeys and expected feed fares listed. Replaces v1's M0. |
| **TICK-P10-02** Explain data build | `build-explain-data.mjs` and `explain-data.js` (terminus pairs first), freshness test, size budget. Keeps Lumo-only flows (route 01476, FRS) and checks a Lumo train passes route validity. | `npm test` and `npm run check` pass. Data covers the 10 journeys and the Lumo `LSO`, `LSA`, `LRO` fares. Attribution strings present. |
| **TICK-P10-03** Decoder engine | `explain.js` with the match states (`exact`, `ambiguous`, `type-only`, `quota`, `unknown`), restriction bars, railcard reuse, scope check. | All fixtures pass offline, including the Euston to MK feed fares, both train lists from the second screenshot, the £12.55 Network case and the pinned £6.90 quota case. |
| **TICK-P10-04** Decoder view and path | `/why-this-price` view: input panel, scope banner, receipt, URL state, attribution, "fares as of", the path and Worker label check. | Light and dark, 390 px, keyboard and screen-reader pass. `test:ui` covers it. Page requests appear in the traffic labels. |
| **TICK-P10-05** All-pairs coverage | Extend the build to every station pair in scope, sharded per corridor, with the size budget enforced. | First-release scope met and the budget passes. This is the gate for launch. |
| **TICK-P10-06** Savings ladder | Alternatives with saving, give-up (the Convenience Cost) and confidence, using the M9 split, railcard and mixed-day work. | Every ladder row in the 10 journeys is checked by hand against a booking site on the same day, with a short note of the result. |
| **TICK-P10-07** Refresh and docs | Extend `docs/tariff-refresh-runbook.md` with the explain data rebuild, show the feed sequence on the page, write up the Convenience Cost idea. | Runbook updated and the data rebuilds from a fresh RDM download on Andrew's machine. |
| **TICK-P10-08** Launch | Links from apswood.uk (Off the clock, the case study) and a case study update. | Page live, no console errors, gates pass, first usage numbers visible. |

## What M9 should leave behind

M9 is in progress (mixed-day and weekend splits, Railcard splits, coverage, then the full super-split). To avoid re-work in M10, shape it like this. Each item is cheap now and costly later. These are suggestions for the M9 work, not changes I have made.

1. **One day-type and time helper.** M9's uncommitted `public/js/travel-date.js` already turns a date and time into a travel window. Export a pure `dayType(date)` (weekday, Saturday, Sunday, bank holiday) and a `minutesOfDay(time)` from it, and have `explain.js` and the restriction bars use them. Do not write a second one.
2. **Keep the split data's leg schema stable.** `rail-splits-data.js` legs already carry `ticket`, `restriction` and `routeName`. Add the feed's route code, the fare name and the pence price to each leg, plus the generated date, and put a `schemaVersion` in `meta`. The ladder then renders split rows without a second lookup.
3. **Price Railcard splits through one function.** `railcard-splits.js` should call `calcEffectiveFare` and `floorTo5p` and nothing else, so the explainer's railcard line and the split's railcard line cannot disagree. The £12.55 and £26.75 cases above are good tests for it.
4. **Make the miner's pinned dates configurable.** `MINE_DATE` is a constant (2027-01-12, with fixed weekend dates). Let the build take a date list and expose the feed sequence in the output `meta`, so the explainer build reuses the loader without forking it.
5. **Export the lookup tables.** `validity.mjs` already has `restrictionInfo(code)` and `routeInfo(code)`. Keep them returning plain data (name, bar times, operator list) so `build-explain-data.mjs` can serialise them directly.
6. **Settle the station universe once.** P09-05's coverage work and extra stations (`extra-stations.mjs`, `interchange.mjs`, the 34 BOJ codes) define which stations and pairs the miner knows. Export that as one list that P10-05 uses as its definition of "within scope", instead of re-deriving it from `STATIONS`.
7. **Reuse the benchmark fixture shape.** `tests/fixtures/split-benchmark.json` has a per-journey format. Give the explainer fixtures the same shape and put them in `tests/fixtures/`, so one runner style serves both.
8. **Include Lumo-only flows in the miner's fare set** (route 01476, issuer FRS) when M9 work touches `fares.mjs`, since Andrew has noticed they are missing and the `operatorGaps` list would otherwise understate Lumo.
9. **Fix the ledger.** `docs/tickets/README.md` still shows P09-04 and P09-05 as Open although they are committed. M10 tickets name M9 tickets as prerequisites, so the ledger needs to be right.

Change from v1: the refresh cannot run in CI. The feed is about 250 MB, gitignored and downloaded by hand, as the miner README says. CI keeps the freshness test and the attribution check. Refresh is a local runbook step, as it already is for the planner and miner data.

Housekeeping noticed: `docs/tickets/README.md` still lists P09-04, P09-05 and P09-06 as Open although the last two commits implement P09-04 and P09-05. Worth a ledger fix before P10-05 depends on them.

## Risks (updated)

| Risk | Effect | Mitigation |
|---|---|---|
| Wrong explanation leads to an invalid ticket | Penalty fare, credibility | Confidence tag on every line, "check before you buy", never show a quota fare as flexible, and conservative validity (the miner already returns not-ok when unsure). |
| Price matches several fares | Confidently wrong decode | `ambiguous` state and narrowing questions. |
| Feed data older than the date being viewed | Wrong prices or bars | Feed sequence and date on every result, warning outside the validity date, and runbook refresh. |
| Data size grows page weight | Slower, PWA precache bloat | Pair coverage limited to terminus pairs first, per-corridor shards, size budget in `check-site.mjs`. |
| Licence misread | Takedown | One-off licence check in P10-01, existing attribution gate in CI. |
| Split rows quoted for the wrong date | Savings wrong | Show the generated date on split rows, and only show for journeys in `rail-splits-data`. |
| Scope creep to all of Great Britain | Never ships | Scope check by data presence, with a clear message and no guess. |
| New operators and quota fares appear | Unknown names | Alias list limited to quota names, `unknown` fallback that still explains the general type. |
| Seen as criticising operators | Awkward for a portfolio site | Neutral tone, no branding, "Convenience Cost" framing. |

## Questions that remain for Andrew

None blocking. Resolved on 9 Dec: first-release scope is the 95 core stations on all 11 shipped corridors plus Thameslink and Elizabeth line through fares.

Deferred: the £6.80 return leg (Sat 19 Dec, Milton Keynes Central to Euston) cannot be pinned down now. Andrew will search and verify again later, and until then it stays an `unknown` test case.

## Sources

- Repo files: `public/js/data.js`, `engine.js`, `planner-fares.js`, `rail-splits-data.js`, `scripts/miner/*` (fares, validity, timetable, CONTRACT.md), `docs/adr/0002`, `0003`, `0007`, `docs/tickets/README.md`, `docs/super-split-plan.md`, `docs/traffic-labels.md`.
- Feed check: RDM Fares sequence 972 on Andrew's machine, MKC to EUS and EUS to MKC, run through `scripts/miner/fares.mjs` for 2027-01-16 (a Saturday).
- v1 sources (apswood.uk case study, RDG Rail Settlement Plan data, Lumo, GOV.UK fare freeze and Railways Bill fact sheets) were not re-fetched. The Lumo £6.90 fare and the 2029 reform claims remain as stated in v1.
