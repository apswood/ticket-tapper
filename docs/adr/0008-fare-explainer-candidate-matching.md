# ADR-0008: "Why this price?" explainer: candidate matching against real feed fares

- **Status:** Accepted (spike, `TICK-P10-01`)
- **Date:** 2026-12-11
- **Decision ID:** `D9`
- **Extends:** [ADR-0003](./0003-static-generated-data-modules-and-freshness-gates.md), [ADR-0004](./0004-strict-self-hosted-csp-and-privacy-by-construction.md), [ADR-0007](./0007-rdm-data-integration-and-licence-compliance.md)

## Context
People see a price on a booking site and want to know why it is that price. Milestone M10 builds a decoder at `/why-this-price`, framed as "the Convenience Cost". The plan is [docs/fare-explainer-plan.md](../fare-explainer-plan.md). Andrew confirmed on 11 Dec 2026 that first-release scope is the core stations on the shipped corridors plus Thameslink and Elizabeth line through fares.

## Decision
1. **Match against real flows, not an alias table.** For a station pair the feed lists every walk-up fare with ticket code, name, restriction code and route code. The decoder filters those by pair and direction, then operator or train, then the entered price. Only quota fare names (for example LUMOFIXED) need a small alias list.
2. **Match states:** `exact`, `ambiguous` (several fares at one price), `type-only`, `quota` and `unknown`. A quota fare is shown as seen and never predicted.
3. **Generated data module** `public/js/explain-data.js` from a new build script, with a `sourceHash` freshness test (ADR-0003). Per pair: tuples of ticket, pence, restriction, route. Plus a route table, a restriction table, the feed sequence and date, and the attribution strings.
4. **Path:** the view is served at `/why-this-price`. Only the path is recorded in traffic labels. The query string carries the user's journey and must never be recorded (ADR-0004).
5. **Valid-on by operator, not by pinned train.** Route codes name operators (`00043` Avanti only, `00023` London Northwestern only, `01476` Lumo only). The explainer reports validity from the operator of the entered train. The generated timetable day must not decide it (see Findings 2).
6. **Size:** one module, no per-corridor sharding for the first release (see Findings 1). Keep a size budget in `check-site.mjs` anyway.

## Findings from the spike (feed RJFAF 972, timetable 024)
1. **Size is much smaller than the plan estimated.** `appStations` holds 93 stations with CRS codes (the plan said 95). Pairs on a shared corridor: 529. Adding Thameslink (MML with BML) and Elizabeth line (GWML with GEML) pairs that have feed fares gives 662 pairs, 111 KB raw and 14 KB gzipped, as tuples without the route and restriction tables. The tables are 76 routes and 101 restriction codes, 16.5 KB raw and 3 KB gzipped. The worst case is every one of the 4,278 pairs: 801 KB raw, 79 KB gzipped. Terminus-only is 140 pairs, 35 KB raw. Cross-corridor pairs such as Euston to Finsbury Park have feed fares through London groups, so scope must be defined by corridor and through line, not by "has a fare".
2. **Lumo is in the timetable for December but not for the pinned January day.** The pinned weekday and Saturday (2027-01-12 and 2027-01-16) have no Lumo (LF) trains between Euston and Milton Keynes at all. On Sat 12 Dec 2026 there are LF trains at 06:10, 10:19, 13:19 and 16:19. Route validity maps them correctly: `01476` ("LUMO STG ONLY", TOC LF) is valid for exactly those trains. So Lumo-only fares are in the feed and in the miner's fare set already, but data built only at the pinned January dates would show them as valid on no trains. Hence decision 5.
3. **The second screenshot's train lists match the miner exactly.** On Sat 12 Dec, route `00043` is valid on 16:16, 16:43 and 16:53 and `00023` on 16:23, 16:39, 16:46 and 16:56. Route 00023 is "LNR ONLY" in the feed (London Northwestern); the booking site calls that fare "any permitted". On Sat 19 Dec, back: `00043` on 18:17, 18:29, 18:55 and `00023` on 18:30, 18:35, 18:49, 19:00, 19:05. The 16:19 Lumo train is valid only for `01476`.
4. **Railcard maths agrees.** `calcEffectiveFare` reproduces all five Network Railcard prices on screen (£12.55, £13.10, £26.70, £26.75, £12.75).
5. **The £6.80 return leg stays `unknown`.** Lumo (LF) trains on Sat 19 Dec leave Milton Keynes at 11:22, 14:22 and 19:24. None can be assumed to be the one Andrew saw.

## Built data (TICK-P10-02)
`npm run build:explain-data` writes `public/js/explain-data.js`: 1,324 directed pairs, 8,195 fares, 35 routes and 84 restriction codes, 388 KB raw and about 49 KB gzipped, with a 450 KB budget in `check-site.mjs`. Fares are stored per direction because restriction codes differ by direction (Euston to Milton Keynes is `KM`, the way back `MK`). Restriction bars come from the RST file for a weekday, a Saturday and a Sunday, with the London terminus rules grouped. Through pairs: Thameslink joins Midland and Brighton stations except Victoria (not on Thameslink), the Elizabeth line joins Great Western and Great Eastern stations, and a pair appears only if the feed has fares for it. `validity.mjs` `routeInfo` now also returns the operators a route excludes, and `restrictionInfo` the bars; the miner's output is unchanged apart from its `sourceHash`.

## Decoder (TICK-P10-03)
`public/js/explain.js` exports `explainPrice(data, input)`, a pure function over the generated data. Each fare carries a bitmask of the Railcards valid on that ticket (from the feed's discount records), so the railcard line goes through `calcEffectiveFare` with the right eligibility. Restriction bars are evaluated for the outward leg from the entered station and time on the entered date's day type; arrival rules, via rules and listed-train rules cannot be judged without the train, so they give status `check`, never `open`. A price that matches no published fare is `quota` only when the fare name says so or it is below every published fare for the pair, otherwise `type-only` or `unknown`. A single matching fare that is barred at the entered time is still returned, with a warning. The date warning uses the fares file's generated date and a 120-day window, which is a heuristic, not feed validity. Explicit railcard-only prices in the feed (not percentages) are not used.

## View and path (TICK-P10-04)
The page is `public/why-this-price.html`, a standalone page rather than a hash view of the calculator, so the path itself is what the Worker records. Cloudflare Static Assets serves a top-level `why-this-price.html` at `/why-this-price` (the default `auto-trailing-slash` handling), so no Worker rewrite is needed, and `run_worker_first` already sends the path through `recordTraffic`, which writes `url.pathname` only. A test fails if the query string (the user's journey) ever reaches a data point. The query carries the form state for sharing: only `from`, `to`, `date`, `time`, `price`, `fare`, `op` and `rc` are read, each validated against the data, and nothing from the URL is echoed as HTML (text is set with `textContent`). The page loads `explain-data.js` lazily with a dynamic import, registers the service worker, and is precached with its script and stylesheet. `check-site.mjs` requires the page, its analytics placeholder, the RDM attribution, non-endorsement and "as is" notices, and no inline script.

## Licence check (ADR-0007)
Restriction text and operator names are RDM fares and routeing data, so the same rules apply as for other RDM data: show National Rail and Rail Delivery Group attribution, the non-endorsement line and the "as is" notice on the page, and use plain-text operator names with no logos. I read ADR-0007 and the existing disclaimer page, not the agreement itself, so Andrew should confirm once against the agreement that showing restriction text and operator names is covered.

## Consequences
- P10-05 does not need sharding. It needs a precise definition of "in scope" (corridor pairs plus defined through pairs), exported once from the miner.
- P10-02 must carry a route table with operator lists so validity can be decided from the train's operator on any date.
- Fixtures live in `tests/fixtures/explain-journeys.json`.
