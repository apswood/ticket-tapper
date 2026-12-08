# Ticket Tapper Fares

Standalone UK rail fare calculator and commuter ticket comparison desk ([fares.apswood.uk](https://fares.apswood.uk/)), built as a zero-dependency web app for **Cloudflare Workers Static Assets** in the [apswood.uk](https://www.apswood.uk/) family (alongside [Pantheon](https://pantheon.apswood.uk/)).

## What is included

- **Fare calculator (`#calculator`)**: Compares four strategies (Direct Rail, Split PAYG + Rail / Start-Finish Short, Day Travelcard Z1-6, and Contactless / Oyster PAYG with daily and Mon-Sun weekly capping) across 73 core stations (WCML, ECML, Midland Main Line to Bedford, Brighton Main Line to Brighton, South Western lines from Waterloo to Basingstoke (SWML), Guildford (PDL) and Reading via Staines (WRL), and London Zones 1-6), Thameslink cross-London through fares (MML to BML via the core), 107 Zones 1-3 London National Rail stations (`NR:<Name>` with March 2026 NR+Tube mixed-mode tariffs, TfL FareTo hub PAYG fares, and nearby Tube saving tips within 1.2 km), and 383 corridor fares (MML/BML/Thameslink/South Western rows from BR Fares, Dec 2026), with exact `FLOOR(x, 0.05)` railcard clamping, a live route corridor diagram, strategy cost bars, a 1-5 day weekly cap curve, dynamic NRCoT 16.1/16.2 & railcard rules, BR Fares / National Rail deep links, saved routes, and shareable URLs.
- **MKC-EUS benchmark (`#benchmark`)**: Complete Milton Keynes Central to London Euston reference table, Hemel Hempstead and Watford Junction baselines, Break of Journey filter, and practical boundary rules.
- **Fares database (`#fares`)**: Searchable, filterable, sortable directory of all 383 fares with live effective prices recalculated for your active railcard and travel window.
- **Stations and caps (`#stations`)**: All 73 stations across WCML, ECML, MML, BML, SWML, PDL, WRL, and London Zones 1-6 with Oyster and Contactless boundaries plus a Mon-Sun weekly cap chart.
- **TfL zone lookup (`#zones`)**: Searchable directory of 659 London Tube, Overground, Elizabeth line, DLR, Tram, and National Rail stations with Zone 1 PAYG tariffs, line filters, and 1-click loading into the Fare Calculator.

## Commands

```bash
# Run fare calculation unit tests (verifies exact spreadsheet parity)
npm test

# Run static hygiene and CSP/asset checks
npm run check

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
