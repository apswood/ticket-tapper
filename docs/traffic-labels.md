# Human vs bot traffic labels

Two independent measures, neither of which blocks a request or changes a response.

| Part | Counts | Catches bots? | Where |
| --- | --- | --- | --- |
| Cloudflare Web Analytics beacon | Page views from browsers that run JavaScript | No, most bots never run it | `<!-- cf-web-analytics -->` placeholder in `public/index.html` and `public/404.html`, filled by `scripts/build-dist.mjs` |
| Worker traffic labels | Every request the Worker handles | Yes: `search`, `ai-crawler`, `other-bot`, `likely-human` | `src/traffic.js`, called from `src/worker.js`, written to Workers Analytics Engine |

The beacon count is a floor for real people (privacy blockers stop it). The Worker's `likely-human` count is a ceiling (some bots pass as browsers). The true figure sits between the two.

## Cloudflare prerequisites (do these before the first deploy)

1. **Web Analytics site.** Dashboard > Analytics & Logs > Web Analytics > Add a site, hostname `fares.apswood.uk`. Leave **automatic setup off**, or views are counted twice. The site ID in the snippet is public, not a credential.
2. **Enable Analytics Engine**, once per account: Workers & Pages > Analytics Engine > enable. Without it the deploy fails with `You need to enable Analytics Engine [code: 10089]`. (Already done if apswood.uk uses it.)
3. **API token for queries (later).** My Profile > API Tokens > Create Token > Custom, permission Account > Account Analytics > Read. Keep it on your own machine; the site never uses it.

## Beacon

- The site ID lives in `site.config.json` as `cfWebAnalyticsBeacon` (no "token" or "key" in the name, so secret scanners such as gitleaks do not flag it). `CF_WEB_ANALYTICS_SITE_ID` overrides it at build time.
- `npm run build` injects the script tag into every `dist/*.html`. `npm run dev` builds with `--no-analytics`, so local runs send nothing.
- `public/_headers` CSP allows `https://static.cloudflareinsights.com` in `script-src` and `https://cloudflareinsights.com` in `connect-src`.
- `scripts/check-site.mjs` extracts every `<script src>` (safe on minified one-line HTML), allows exactly the beacon URL as third-party, and with `--dist` fails if the beacon is missing from `index.html` or `404.html`.
- The service worker ignores cross-origin requests, so the beacon is never cached.

## Worker labels

`classifyRequest(request)` returns the first match:

1. `request.cf.verifiedBotCategory`: "Search Engine Crawler" is `search`; "AI Crawler", "AI Search", "AI Assistant" are `ai-crawler`; any other verified category is `other-bot`.
2. AI user agents (GPTBot, ChatGPT-User, OAI-SearchBot, ClaudeBot, Claude-User, PerplexityBot, CCBot, Bytespider, Amazonbot, meta-externalagent and others), checked before search because some contain search-engine names.
3. Search user agents (Googlebot, bingbot, Applebot, DuckDuckBot, YandexBot, Baiduspider and others).
4. Empty user agent, no `Mozilla/`, or one naming a bot, crawler, library, headless browser or link preview: `other-bot`. `\bbot\b` is matched rather than `bot`, so a Cubot phone stays human.
5. Everything else: `likely-human`.

`recordTraffic(env, request, response)` writes one data point to the `TRAFFIC` binding (dataset **`fares_apswooduk_traffic`**, separate from the apswood.uk dataset). It never throws, is skipped when the binding is missing, and is not awaited. `src/worker.js` wraps `handleRequest`, records, and returns the same response object.

`wrangler.jsonc` sets `run_worker_first` to everything except `/js/*`, `/styles/*` and `/fonts/*`, so page loads (including 404s) pass through the Worker and are labelled.

### Data point fields

| Field | Content |
| --- | --- |
| `index1` | label |
| `blob1` | label |
| `blob2` | agent name (`browser`, `Googlebot`, `empty-ua`, ...) |
| `blob3` | verified bot category, or empty |
| `blob4` | path |
| `blob5` | method |
| `blob6` | country |
| `blob7` | host (use it to tell sites apart if a dataset is ever shared) |
| `blob8` | user agent, first 256 characters |
| `blob9` | response kind: `html`, `markdown`, `json`, `other` |
| `double1` | 1 |
| `double2` | HTTP status |
| `double3` | verified: 1 or 0 |

## Queries

Send SQL to the Analytics Engine SQL API. Count with `SUM(_sample_interval)`, not `COUNT()`.

```sh
curl "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/analytics_engine/sql" \
  --header "Authorization: Bearer $API_TOKEN" \
  --data "SELECT blob1 AS label, SUM(_sample_interval) AS requests FROM fares_apswooduk_traffic WHERE timestamp > NOW() - INTERVAL '7' DAY AND double2 = 200 AND blob9 IN ('html','markdown') GROUP BY label ORDER BY requests DESC FORMAT JSON"
```

Page views per day by label:

```sql
SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, blob1 AS label, SUM(_sample_interval) AS requests
FROM fares_apswooduk_traffic
WHERE timestamp > NOW() - INTERVAL '30' DAY AND double2 = 200 AND blob9 = 'html'
GROUP BY day, label ORDER BY day FORMAT JSON
```

Named crawlers and whether they were verified:

```sql
SELECT blob2 AS agent, double3 AS verified, SUM(_sample_interval) AS requests
FROM fares_apswooduk_traffic
WHERE timestamp > NOW() - INTERVAL '7' DAY AND blob1 IN ('search','ai-crawler')
GROUP BY agent, verified ORDER BY requests DESC FORMAT JSON
```

Unknown bots worth adding to the patterns:

```sql
SELECT blob8 AS user_agent, SUM(_sample_interval) AS requests
FROM fares_apswooduk_traffic
WHERE timestamp > NOW() - INTERVAL '7' DAY AND blob2 = 'unknown-bot'
GROUP BY user_agent ORDER BY requests DESC LIMIT 50 FORMAT JSON
```

## Failures to avoid

| Failure | Cause | Fix |
| --- | --- | --- |
| Deploy: `You need to enable Analytics Engine [code: 10089]` | Analytics Engine not switched on | Enable it once in the dashboard, retry the build |
| GitHub gitleaks: `generic-api-key` on the site ID | A param or key named like a credential | Keep the name `cfWebAnalyticsBeacon`; if a finding exists, add its fingerprint to `.gitleaksignore` with a comment that it is a public site ID |

After deploying, open the site with the console open: no CSP errors, and a request to `cloudflareinsights.com/cdn-cgi/rum` should succeed.
