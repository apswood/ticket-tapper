# Ticket Tapper Fares

Standalone UK rail fare calculator and commuter ticket comparison desk ([fares.apswood.uk](https://fares.apswood.uk/)), built as a zero-dependency web app for **Cloudflare Workers Static Assets** in the [apswood.uk](https://www.apswood.uk/) family (alongside [Pantheon](https://pantheon.apswood.uk/)).

## What is included

- **Fare calculator (`/`)**: Compares four strategies (Direct Rail, Split PAYG + Rail / Start-Finish Short, Day Travelcard Z1-6, and Contactless / Oyster PAYG with daily and Mon-Sun weekly capping) across 135 core stations on 20 corridors (22 routes including Thameslink and Elizabeth line cross-London through routes): WCML to Birmingham New Street, ECML, Midland Main Line to Bedford, Brighton Main Line to Brighton, South Western Railway lines out of London Waterloo (SWML, PDL, WRL, WNR, SHP, HMC, CSS, HOU, DKG, COB, CHY, AON), Paddington to Oxford (GWML, incl. Elizabeth line), Liverpool Street to Colchester (GEML), Charing Cross / London Bridge to Ashford (SEML), St Pancras to Ebbsfleet and Ashford on HS1, and London Zones 1-6; plus Thameslink and Elizabeth line cross-London through fares, cross-corridor hub composition, station-to-station fares along each line, 266 Zones 1-6 London National Rail stations (`NR:<Name>` with March 2026 NR+Tube mixed-mode tariffs, TfL FareTo hub PAYG fares, and configurable max walk time presets with barrier-aware walking alternatives), 2,195 RDM/corridor fares (Dec 2026), and 81 season fares (`7DS` and `FL1`), defaulting cleanly to blank stations / 1 day / `Now`, with exact `FLOOR(x, 0.05)` railcard clamping, embedded Cross-London pathfinding & 152 free out-of-station transfer rules, live route corridor diagram, strategy cost bars, a 1-5 day weekly cap curve, dynamic NRCoT 16.1/16.2 & railcard rules, BR Fares / National Rail deep links, saved routes, and shareable URLs.
- **Why this price? (`/why-this-price`)**: Convenience Cost explainer where you enter a station pair, travel date, departure time, and optional seen price to identify the matching published ticket, restriction bars, railcard effect, and a savings ladder of cheaper alternatives (with an explicit non-prediction notice for quota fares such as Advance and Lumo).
- **Next train & termini (`#planner`)**: Live Darwin LDBWS departures (`/api/departures`) and timetable-backed scheduled queries across London termini (`Going to` and `Next fastest from`), pairing arrival times and restriction-code validity with the cheapest walk-up and split-stop fares.
- **Cross-London routes (`#cross-london`)**: Multi-objective min-heap Dijkstra pathfinder over 141 Zone 1-6 graph nodes and 298 edges (Tube, Elizabeth line, Thameslink, Overground, DLR, Tram, and walking) comparing the quickest Zone 1 journey against Zone 1-avoiding orbital links and Pink Card Reader taps, plus a searchable directory of 152 official TfL Out-of-Station Interchange (OSI) rules.
- **Fare anomalies (`#anomalies`)**: Precomputed top savings where split tickets, start/finish short, Travelcards, or Contactless beat the obvious direct fare, Zones 1-2 (`NLC 0790`) fares across all contactless corridors that beat PAYG, route-restriction price gaps, and mined anomalies from full Rail Data Marketplace fares, timetable, and routeing feeds.
- **MKC-EUS benchmark (`#benchmark`)**: Complete Milton Keynes Central to London Euston reference table, Hemel Hempstead and Watford Junction baselines, Break of Journey filter, and practical boundary rules.
- **Fares database (`/fares`)**: Paginated, searchable, filterable, sortable directory of all 2,195 same-day fares (plus 1-month open returns and 81 season fares) with memoized live effective prices recalculated for your active railcard and travel window.
- **Stations and caps (`/stations`)**: All 135 stations across 20 corridors (WCML, ECML, MML, BML, SWML, PDL, WRL, WNR, SHP, HMC, CSS, HOU, DKG, COB, CHY, AON, GWML, GEML, SEML, HS1) and London Zones 1-6 with Oyster and Contactless boundaries plus a Mon-Sun weekly cap chart.
- **TfL zone lookup (`/zones`)**: Searchable directory of 663 London Tube, Overground, Elizabeth line, DLR, Tram, and National Rail stations (Zones 1-6) with Zone 1 PAYG tariffs, line filters, step-free access indicators, and 1-click loading into the Fare Calculator.

## Commands

```bash
# Run fare calculation, planner, pathfinder, worker, and miner unit tests
npm test

# Verify dataset invariants (135 stations, 20 corridors / 22 routes, 2,195 fares, 81 seasons)
npm run verify:fares

# Run static hygiene, CSP, RDM licence, and sw.js precache checks
npm run check

# Build fingerprinted ./dist bundle for Cloudflare Workers Static Assets
npm run build

# Check built ./dist bundle integrity and boot budgets
npm run check:dist

# Run headless browser smoke and accessibility checks
npm run test:ui

# Regenerate public/js/anomalies-data.js from data.js + engine.js
npm run build:anomalies

# Regenerate public/js/explain-data.js from RDM fares/timetable feeds
npm run build:explain-data

# Compile public/js/osi-data.js from data/tfl-osi-2026-03-01.csv
npm run build:osi

# Sync TfL Station Data and Journey API metadata at build time (offline-safe fallback)
npm run sync:tfl

# Preview locally with Cloudflare Workers runtime
npm run dev

# Dry-run Cloudflare Workers packaging
npm run deploy:dry-run

# Deploy to Cloudflare Workers Static Assets
npm run deploy
```

## Fare anomaly miner

`npm run build:mined-anomalies` finds cheaper tickets from further out, split tickets, operator-only savings and rail + PAYG combinations for the `#anomalies` page, and writes `public/js/mined-anomalies-data.js`. It takes about 40 seconds and runs on your machine, not in CI.

It needs three Rail Data Marketplace downloads, unzipped into these folders (ignored by git):

- `data/fares_full`: Fares (RSPS5045)
- `data/timetable_full`: Timetable (CIF)
- `data/routeing_guide`: Routeing Guide (RSPS5047)

The planner's ticket prices and barred times come from the same files: `npm run build:planner-fares` writes `public/js/planner-fares.js`.

Re-run both after a new download or any change in `scripts/miner/`. The travel date is `MINE_DATE` in `scripts/miner/app-context.mjs`. Break of journey rules by restriction code are in `scripts/miner/boj-restrictions.json`; a code not listed there counts as not allowed. See `scripts/miner/CONTRACT.md` for how the parts fit together.

## Deployment

Every pull request runs `.github/workflows/ci.yml` (unit tests, static hygiene checks, and `gitleaks` secret scan).

Every push to `main` (or manual `workflow_dispatch` trigger) runs `.github/workflows/deploy.yml`, which gates deployment behind `npm test` and `npm run check` before deploying static assets to Cloudflare Workers via `cloudflare/wrangler-action@v4` (reading `wrangler.jsonc`).

### Required GitHub Secrets

Add these two repository secrets under **Settings -> Secrets and variables -> Actions**:

- `CLOUDFLARE_API_TOKEN`: A Cloudflare Account API Token with `Account -> Workers Scripts -> Edit` permission, scoped to the target account.
- `CLOUDFLARE_ACCOUNT_ID`: Your Cloudflare Account ID.

After the first deployment succeeds, attach `fares.apswood.uk` under the `ticket-tapper` Worker's **Settings -> Domains & Routes** in the Cloudflare Dashboard.

## Data sources & licences

- **National Rail & Rail Delivery Group (RDM)**: Live departures (`/api/departures`), station reference data, fares, timetable, and routeing feeds are powered by **National Rail** via the Rail Data Marketplace, published by **Rail Delivery Group** under the RDM Open Data Sharing Agreement (see [ADR-0007](./docs/adr/0007-rdm-data-integration-and-licence-compliance.md)). Neither Rail Delivery Group nor National Rail endorses Ticket Tapper or its use of the data. Licensed data is provided on an "as is" basis without warranty of accuracy or fitness for purpose, and all liability for loss arising from reliance on it is excluded to the fullest extent permitted by law.
- **Transport for London (TfL) & BRFares**: Station zone mappings, Out-of-Station Interchanges, and Contactless/Oyster PAYG cap tables incorporate TfL Open Data; walk-up ticket flows and restriction rules are cross-referenced against BRFares reference tables. Ticket Tapper is a comparison desk only and does not sell tickets.
