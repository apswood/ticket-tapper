# Super-split plan

Proposed 8 December 2026. Nothing here has been built yet.

## Why splits seen elsewhere are missing
The calculator never offers a split between two train tickets. The miner does find them (1,161 cases over 185 journeys), but the anomalies page only shows the 25 biggest savings.

| What we miss | Why | Size in the probe | Ticket |
|---|---|---|---|
| Most ordinary splits | Found, but not shown | 1,161 found, 25 shown | P09-02 |
| Splits where contactless also works | Dropped when we have no contactless price | 77 of 243 peak returns | P09-02 |
| Peak out, evening back | Never tried | 225 returns | P09-03 |
| Weekends | Never tried | 76 returns, 185 singles | P09-03 |
| Different splits each way | Search uses the same stations both ways | 36 returns on peak out, evening back days | P09-03 |
| Railcards | Adult prices only | Changes many answers | P09-04 |
| Journeys from beyond our stations | WCML stops at Milton Keynes | Northampton and Rugby tested | P09-05 |
| Journeys with a change | Direct trains only | Not measured | P09-05 |
| Several tricks combined | Each is searched separately | Not measured | P09-06 |
| Advance tickets | Needs a live booking feed | Not measured. Other sites do use them, so some of their splits cannot be matched. | None |

## Does Bletchley only pay on returns?
Mostly the other way round for journeys inside the app. All 48 Bletchley splits the miner found are singles. Returns pay on mixed-time days, and from further north.

| Journey | When | Normal | Split at Bletchley |
|---|---|---|---|
| Watford Junction to Milton Keynes | Off-peak single | £23.50 | £15.90 |
| Watford Junction to Milton Keynes | Off-peak day return | £23.60 | £27.20 (dearer) |
| Milton Keynes to Euston | Off-peak single | £17.90 | £16.60 |
| Milton Keynes to Watford Junction | Peak out, evening back | £41.90 | £37.80 |
| Northampton to Euston | Mid-morning out, back after 19:00 | £42.00 | £38.30 |
| Rugby to Euston | Mid-morning out, back after 19:00 | £43.90 | £39.80 |
| Birmingham New Street to Euston | Any time tested | from £20.90 single, £33.50 return | Dearer every time |

The normal price is the cheapest walk-up ticket on any train tested in that time band, including Avanti and London Northwestern-only tickets. A traveller comparing one particular train may see a different saving.

## Order
1. [P09-01](./tickets/TICK-P09-01-split-site-benchmark.md): benchmark against other sites.
2. [P09-02](./tickets/TICK-P09-02-calculator-rail-splits.md): show every rail split in the calculator.
3. [P09-03](./tickets/TICK-P09-03-mixed-day-and-weekend-splits.md): mixed days, weekends and different splits each way.
4. [P09-04](./tickets/TICK-P09-04-railcard-splits.md): Railcards.
5. [P09-05](./tickets/TICK-P09-05-split-station-coverage.md): more stations, and journeys with a change.
6. [P09-06](./tickets/TICK-P09-06-full-super-split.md): one search for the full super-split.

P09-01 can start small, with a handful of examples, so P09-02 is not held up.

## How this was measured
Official fares file 972 and timetable 024, for Tuesday 12 and Saturday 16 January 2027. Adult walk-up fares on direct trains between the app's stations, including the new GWML, GEML and Kent lines. Counts are journeys in one direction with a saving of 50p or more, before comparing with contactless. The 1,161 figure is the miner's own count: it includes savings from 10p and has been compared with contactless.

No live comparison with another split-ticket site has been run.

Sources on how other sites work: [Trainline SplitSave](https://www.thetrainline.com/en/help/question/6424/splitsave), [TrainSplit FAQ](https://trainsplit.com/frequently-asked-questions), [RailForums on tickets that run past the split point](https://www.railforums.co.uk/threads/split-tickets-but-the-tickets-go-beyond-the-split-point.299775/).
