# The Convenience Cost

The same rail journey is sold at several prices. The gap between the cheapest and the dearest is mostly not the distance. It is what you are willing to give up: the time of the train, the operator, flexibility, or the number of tickets you hold. We call that gap the Convenience Cost.

`/why-this-price` makes it visible. You enter the journey, the date and time, and the price you were shown. It then:

1. Matches the price to a published fare and shows the ticket type, which operators it is valid on, when it is barred, break-of-journey rules and any Railcard price (the receipt).
2. Says plainly when it cannot match: a limited-quota advance fare is shown as seen and never guessed.
3. Lists every published fare for the pair, cheapest first.
4. Shows a ladder of ways to pay less, each with the saving, what you give up, and how sure we are (a published fare, or a split found in the mined data for one date).

Data: the Rail Data Marketplace fares file (restrictions and operators from the feed), with the same attribution and non-endorsement notices as the calculator. Scope in v2.7.0: the core stations on the 11 corridors plus Thameslink and Elizabeth line through fares (93 stations, 1,324 directed pairs). Design and findings: [ADR-0008](adr/0008-fare-explainer-candidate-matching.md). Refresh: [runbook step 4b](tariff-refresh-runbook.md).
