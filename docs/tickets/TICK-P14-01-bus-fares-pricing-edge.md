# TICK-P14-01: Bus fares pricing edge (stage 1)

**Status:** In review

## Goal

Price a London bus or tram leg so the solver can treat it as an edge with a fare. Stage 1 covers price only. There is no bus routing, timetable or stop data.

## Scope

- `public/js/bus-fares.js` holds `BUS_TARIFF`, `priceBusDay`, `marginalBusCostGbp`, `priceBusWeek`, `ticketCoversBuses`, `createBusEdgeProvider` and `createBusProvider` (the solver provider; it only prices links it is given, because stage 1 has no stop data).
- Adult fares only. Concession fares are out of scope.
- Buses are off by default. The planner exposes them through an "Include buses" option.

## Rules modelled

| Rule | Value (from 1 November 2026) |
|---|---|
| Single fare | £1.85 |
| Hopper | Unlimited bus and tram taps within 60 minutes of the first paid tap |
| Bus and tram daily cap | £5.55 (three singles) |
| Weekly cap | £26.10, equal to the 7 Day Bus & Tram Pass |
| Zonal cap | Bus taps count towards the Tube and rail daily cap for the same card |
| Travelcard | Covers buses and trams in all zones, so bus legs cost £0 |

Tube and rail fares are unchanged until March 2027.

## Sources

- Mayor of London decision MD3517 (bus and tram fares, effective 04:30 on 1 November 2026).
- Mayor of London decision MD3563 (corrections, November 2026). It corrects only the concession 7 Day pass (16-17, Jobcentre Plus, Bus & Tram Discount) from £13.10 to £13.00. It does not change any adult figure used here.
- TfL bus and tram fares page, for the Hopper and cap rules.

## Assumptions to re-verify at each tariff round

- A Tube or rail journey between bus taps neither closes nor extends the Hopper window.
- The bus and tram daily cap and the zonal cap both apply when a day mixes bus and Tube. The combined total never exceeds the zonal cap.
- Oyster railcard discounts do not apply to bus fares.
- The fares day runs from 04:30 to 04:29, so Hopper windows span midnight for night buses.

## Out of scope

Stage 2 (curated bus links in `london-graph.js`), live next-bus data, and full bus routing.

## Notes for the journey screen and solver

- Bus edges count as 0 tickets because a tap is not a ticket to carry. The screen labels these legs "Bus (tap your card)" and does not count them towards the ticket total.
- Known limit: the solver does not carry Hopper taps across the legs of one plan, so two bus legs in a plan are each priced at a full fare. This overstates the price, which is the safe direction. Follow-up: the solver passes earlier bus taps from the same plan in `ctx.dayTaps`.
