# ADR-0006: Data-Driven Multi-Corridor Routing & Thameslink Core Aliases

- **Status:** Accepted
- **Date:** 2026-12-07
- **Decision ID:** D6
- **Related Tickets:** `TICK-P02-02`, `TICK-P04-01`, `TICK-P05-01`, `TICK-P05-02`, `TICK-P05-03`

## Context
The app began with two independent corridors (WCML and ECML). Expanding to Midland Main Line (MML), Brighton Main Line (BML), Thameslink cross-London through-fares (`TL`), and South Western lines out of Waterloo (`SWML`, `PDL`, `WRL`) introduced shared London termini (e.g. St Pancras serving ECML/MML/BML; Waterloo serving SWML/PDL/WRL), Thameslink core stations (`Farringdon`, `City Thameslink`, `Blackfriars`) that are selectable as `NR:<Name>` picks, and cross-line termini that should fall back to Zone 1 trips when paired with another corridor.

## Decision
1. Model corridor metadata declaratively in `ROUTE_META` (`public/js/data.js:143-152`) — terminus CRS, default terminal, Oyster/Contactless boundary orders, and benchmark deep links — eliminating hardcoded WCML/ECML branches.
2. Support multi-route stations via `alsoRoutes` (`stationRoutes(s)`) and cross-line London terminus fallback via `crossFallback: 'TfL Zone 1'` (e.g. Victoria, London Bridge, Waterloo paired with WCML/ECML).
3. Promote `THAMESLINK_CORE_NR` stations (`Farringdon`, `City Thameslink`, `Blackfriars`) to Order-1 London Thameslink termini inside `resolveJourneyStations()` (`public/js/engine.js:271-309`) when paired with an MML or BML station, and resolve MML↔BML outer pairs to route `TL` matched by exact station pair.
4. Keep London-end validity (`londonEndOk`) scoped to routes with terminal-differentiated pricing (`MML`, `BML`), and require automated completeness tests in `tests/engine.test.mjs` for every added corridor.

## Consequences
- **Positive:** Adding new corridors (`GWML`, `GEML`, `SEML/HS1` in Milestone M5) requires only declarative entries in `STATIONS`, `ROUTE_META`, `FARES_DB`, `SEASON_FARES`, and `TERMINUS_ACCESSIBILITY` plus tests, without rewriting core resolution logic.
- **Negative:** Remaining route-specific copy in `engine.js` (e.g. MKC short-start notes and `calcWeeklyCurve` `thameslinkOnly` season handling) must be generalized to stay consistent with this architecture (`TICK-P02-02`).
