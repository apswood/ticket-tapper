# ADR-0002: Exact `FLOOR(x, 0.05)` Railcard & Currency Arithmetic

- **Status:** Accepted
- **Date:** 2026-12-07
- **Decision ID:** D2
- **Related Tickets:** `TICK-P01-01`, `TICK-P02-02`, `TICK-P04-02`

## Context
UK National Rail Railcard discounts (33.4% / 1/3 off, or 50% for 16–17 Saver) round down to the nearest 5p (`FLOOR(x, 0.05)` in the original Google Sheets reference workbook). Standard IEEE 754 floating-point arithmetic in JavaScript can drift at 5p boundaries (e.g. `18.9 * 0.666 = 12.5874`, or values like `x / 0.05 = 259.99999999999994`), causing 5p under-rounding errors that break parity with BR Fares and National Rail retail engines.

## Decision
1. Centralize 5p downward rounding in `floorTo5p(value)` (`public/js/engine.js:24-27`), normalizing `value / 0.05` with `Math.round((value / 0.05) * 1e6) / 1e6` before `Math.floor`, and converting back to pounds via integer pence (`Math.round(Math.floor(scaled) * 5) / 100`).
2. Centralize standard 2-decimal currency rounding in `round2(value)` (`Math.round(value * 100) / 100`) for all daily/weekly sums, add-ons, caps, and savings deltas.
3. Enforce railcard minimum-fare clamping (`£13.00` Network Railcard Mon–Fri, `£12.00` 16–25/26–30 Mon–Fri peak with July/August exemption for 16–25, `£23.60` Anytime Travelcard minimum) deterministically inside `calcEffectiveFare()`, with explicit `month` injection in `evaluateJourney(input, { month })` for reproducible tests.
4. Apply Oyster off-peak daily cap discounts consistently across all Oyster-linkable railcards (`isOysterDiscountRailcard()` — tracked in `TICK-P01-01`).

## Consequences
- **Positive:** Penny-exact parity with Google Sheets reference snapshots and BR Fares across all 393 fares and 54 unit tests.
- **Negative:** Floating-point callers must never bypass `floorTo5p()` or `round2()`; any new railcard or season-ticket multiplier (`TICK-P04-02`) must be verified with boundary unit tests.
