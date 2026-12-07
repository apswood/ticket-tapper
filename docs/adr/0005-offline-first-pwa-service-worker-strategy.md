# ADR-0005: Offline-First PWA Service Worker Strategy

- **Status:** Accepted
- **Date:** 2026-12-07
- **Decision ID:** D5
- **Related Tickets:** `TICK-P01-03`, `TICK-P02-03`, `TICK-P03-03`

## Context
Commuters frequently check fares inside underground stations, tunnels, or rural stretches of UK rail corridors with poor or zero mobile reception. Because all fare data and calculation logic live client-side, the app can function 100% offline once installed or visited once.

## Decision
1. Register a root-scoped Service Worker (`public/sw.js`) served with `Cache-Control: public, max-age=0, must-revalidate` so browsers always check for updates.
2. Precache the complete application shell and all runtime JS/CSS/font modules in `PRECACHE_ASSETS` during `install`, and purge superseded `CACHE_NAME` buckets on `activate`.
3. Use **network-first with cache fallback** for HTML navigations (`request.mode === 'navigate'`) so fresh deployments appear immediately when online while falling back to `/index.html` offline.
4. Use **stale-while-revalidate** for same-origin static assets, and align `sw.js` with `scripts/build-dist.mjs` fingerprinted URLs (`TICK-P01-02`, `TICK-P01-03`) so query-busted vs bare-path cache fallbacks never serve mismatched module versions.
5. Enforce `PRECACHE_ASSETS` completeness in `scripts/check-site.mjs` (`TICK-P02-03`) and add an in-app update-ready banner (`TICK-P03-03`).

## Consequences
- **Positive:** Full offline fare calculation, Fares DB browsing, TfL Zone lookup, and Fare Anomalies viewing on trains and Tube platforms.
- **Negative:** Missing a dynamically imported module (such as `/js/anomalies.js`, caught in audit and tracked in `TICK-P01-03`) causes silent offline failures unless checked automatically in CI.
