# Ticket TICK-P06-01: Enforce RDM Open Licence Compliance Gate, Attribution & Secret Hygiene

## Metadata
- **Ticket ID:** `TICK-P06-01`
- **Priority:** `P1` (Mandatory legal compliance prerequisite before ingesting or displaying any Rail Data Marketplace data)
- **Task Plan / Design Reference:** Task 6.1 / [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md)
- **Phase:** Phase 6 (Rail Data Marketplace, Multi-Terminus Planner & Cross-London Pathfinding)
- **Milestone:** Milestone M6 (Live Rail Data, Multi-Terminus Planner & Cross-London Pathfinding)
- **Stream Classification:** Critical Path
- **Target Branch:** `chore/m6-phase6-rdm-licence-compliance`

---

## 1. Context & Objectives
Before connecting `ticket-tapper` to Rail Data Marketplace (RDM) feeds (Live Departure Board `P-d81d6eaf-8060-4467-a339-1c833e50cbbe`, Knowledgebase Stations, Fares Data), the repository must enforce all obligations of the attached RDM Data Sharing Agreement (Open Licence): mandatory attribution to **National Rail** and **Rail Delivery Group** without implying endorsement (Clause 3.3.1, Schedule 1 §8), `"as is"` accuracy and liability disclaimers (Clause 3.3.2, Clause 7.2), secret/integrity hygiene (Clause 3.1), and automated static enforcement in `scripts/check-site.mjs`.

---

## 2. Dependencies & Execution Order
- **Input Prerequisites (Must be fulfilled before start):**
  - None (unblocked at `T = 0` for Milestone M6)
- **Blocks (Downstream tickets waiting on this):**
  - `TICK-P06-02`, `TICK-P06-03`
- **Concurrency Compatibility:**
  - Can run concurrently with: `TICK-P06-05`, `TICK-P01-01`
  - Cannot run concurrently with: tickets modifying `scripts/check-site.mjs` or `.gitignore`

---

## 3. Scope Boundaries & Deliverables
### In-Scope (Primary Deliverables)
- `.gitignore`: Ensure `.dev.vars` and `.env*` local secret files are strictly ignored.
- `.dev.vars.example`: Document required local RDM environment variables (`RDM_LDBWS_API_KEY`, `RDM_KB_API_KEY`, `RDM_FARES_API_KEY`) with placeholder values only.
- `public/index.html`: Add clear, accessible RDM attribution footer/disclaimer citing **National Rail** and **Rail Delivery Group**, non-endorsement notice, and `"as is"` accuracy/liability disclaimer.
- `scripts/check-site.mjs`: Add automated compliance checks verifying RDM attribution (`National Rail`, `Rail Delivery Group`), non-endorsement notice, `"as is"` disclaimer, and absence of hardcoded `x-apikey` secrets in `public/` and `src/`.

### Out-of-Scope (Explicit Non-Goals)
- Implementing RDM ETL scripts (`TICK-P06-02`) or Cloudflare Worker endpoints (`TICK-P06-03`).

---

## 4. Technical Constraints & Governance Alignment
- Must strictly satisfy [ADR-0007](../adr/0007-rdm-data-integration-and-licence-compliance.md) Clauses 3.1, 3.3.1, 3.3.2, 3.3.3, 3.5, 7.2, and Schedule 1 §8 & §10.
- Preserve strict `script-src 'self'` CSP ([ADR-0004](../adr/0004-strict-self-hosted-csp-and-privacy-by-construction.md)).
- Conventional Commit prefix: `chore:` or `feat:`.

---

## 5. Acceptance Criteria
- [ ] `.gitignore` ignores `.dev.vars` and `.env*`, and `.dev.vars.example` documents RDM API key placeholders.
- [ ] `public/index.html` displays attribution to **National Rail** and **Rail Delivery Group**, states no endorsement is implied, and includes an `"as is"` accuracy/liability notice.
- [ ] `scripts/check-site.mjs` enforces the RDM attribution/disclaimer presence and scans for leaked API keys, exiting non-zero on violation.

---

## 6. Verification Method & Commands
```bash
npm test
npm run check
python scripts/verify-ticket-queue.py --by-wave --strict --check-bidirectional
```
