# ADR-0007: Rail Data Marketplace Integration, Thin Cloudflare Worker Proxy & Open Licence Compliance

- **Status:** Accepted
- **Date:** 2026-12-07
- **Decision ID:** `D8`
- **Extends:** [ADR-0001](./0001-zero-dependency-static-assets-cloudflare-workers.md), [ADR-0003](./0003-static-generated-data-modules-and-freshness-gates.md), [ADR-0004](./0004-strict-self-hosted-csp-and-privacy-by-construction.md)

---

## Context

`ticket-tapper` has been approved for **Rail Data Marketplace (RDM)** access (`raildata.org.uk`), including the **Live Departure Board (`P-d81d6eaf-8060-4467-a339-1c833e50cbbe`)** Open Licence Data Sharing Agreement published by **Rail Delivery Group**, alongside build-time Knowledgebase Stations and Fares datasets.

Two architectural needs arise:
1. **Static-first build-time ingestion** for semi-static station facilities (accessibility, TVMs, e-ticket gates) and fare/restriction-code datasets so the core calculator remains zero-dependency, fast, and offline-capable.
2. **A single cached Cloudflare Worker endpoint (`/api/departures`)** for real-time Darwin LDBWS departures that require a server-side `x-apikey` header (which must never be exposed in client-side JavaScript).

All RDM integrations are legally bound by the **Rail Data Marketplace Data Sharing Agreement (Open Licence)**.

---

## Decision

### 1. Hybrid Static Assets + Thin Worker API
- Keep all frontend assets (`public/` / `dist/`) zero-dependency vanilla ESM served by Cloudflare Workers Static Assets (`wrangler.jsonc` `assets.directory`).
- Introduce a minimal Cloudflare Worker entrypoint (`src/worker.js`) handling **only** `/api/departures` (falling through to `env.ASSETS.fetch(request)` for all static routes).
- Store RDM API keys exclusively in Cloudflare Worker secrets (`wrangler secret put RDM_LDBWS_API_KEY`) and local `.dev.vars` (strictly gitignored).

### 2. Mandatory RDM Open Licence Compliance Rules (Enforced in Code & CI)
Every RDM build-time script, Worker endpoint, and UI surface MUST enforce the attached Data Sharing Agreement:

1. **Attribution & No Endorsement (Clause 3.3.1 & Schedule 1 §8):**
   - Attribute **Rail Delivery Group** (Data Publisher) and **National Rail** (designated licensor) wherever RDM-sourced data is displayed or served.
   - Include explicit non-endorsement wording (neither Rail Delivery Group nor National Rail endorses `ticket-tapper` or its use of the data).
2. **Accuracy & Liability Disclaimer (Clause 3.3.2 & Clause 7.2):**
   - Accompany onward display/distribution with an explicit `"provided on an 'as is' basis"` accuracy notice and exclusion/limitation of liability notice.
3. **Data Integrity & Accurate Presentation (Clause 3.1 & Clause 3.5):**
   - Protect credentials and upstream payloads against unauthorised alteration or disclosure; validate CRS codes strictly (`^[A-Z]{3}$`).
   - Cache `/api/departures` briefly at the edge (`30s` TTL via `caches.default`) and always return `generatedAt` ISO timestamps, explicit delay/cancellation statuses, and a clear degraded/offline banner when live data is unavailable.
4. **No "As-Is" Resale / Material Value-Add (Schedule 1 §10 Special Conditions):**
   - Restrict `/api/departures` to same-origin requests and return `ticket-tapper`-normalised, value-added journey/fare-compatibility structures rather than an open raw-feed passthrough proxy.
5. **Defect Reporting (Clause 3.3.3):**
   - If systematic defects or inaccuracies are detected in upstream RDM data during build-time validation or operation, log them and notify Rail Delivery Group via the Rail Data Marketplace portal.
6. **Automated CI Gate (`scripts/check-site.mjs`):**
   - Assert presence of **National Rail** and **Rail Delivery Group** attribution, non-endorsement language, and `"as is"` disclaimer in `public/index.html` and API responses.
   - Assert zero RDM API key patterns or `.dev.vars` files are shipped in `public/`, `dist/`, or `src/`.

---

## Consequences

- **Positive:** Unlocks live Darwin departures, multi-terminus quickest-train planning, and automated station/fare sync while preserving offline PWA resilience and strict CSP (`connect-src 'self'`).
- **Trade-off:** Adds a small Worker script (`src/worker.js`) alongside static assets and requires `RDM_LDBWS_API_KEY` to be configured as a Wrangler secret for live departures (gracefully falling back to schedule/offline mode when unconfigured).
