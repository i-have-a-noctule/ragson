---
type: concept
title: Postmortem — route solver timeouts, 14 February 2026
description: Incident review of the 47-minute route solver outage on 14 February 2026, caused by a memory limit change.
tags: [operations, postmortem, routing, incident]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Postmortem — route solver timeouts, 14 February 2026

- **Severity:** SEV-2 (upgraded to SEV-1 at 09:20 CET because more than 10% of customers were affected).
- **Duration:** 47 minutes, from 08:31 to 09:18 CET.
- **Customers affected:** 12 accounts, of which 3 were on the Enterprise plan.
- **Incident commander:** Lucía Ferrándiz (on-call lead, Routing).
- **Published:** 19 February 2026.

## Summary

After release `2026.02.10`, the route solver began returning `partial` plans for large orders. Plans
were returned after the 8-second limit, and dispatchers had to re-plan by hand.

## Root cause

Release `2026.02.10` contained a configuration change that reduced the solver's memory limit from
**4 GB to 2 GB**. The change was meant for the staging environment, but the shared configuration
template applied it to production. Orders with more than 200 stops exceeded 2 GB and triggered
garbage collection pauses that pushed solves past the 8-second limit.

## Contributing factors

- The staging and production configuration files were generated from one template with no
  environment check.
- The canary stage for the release covered 2% of accounts, all with fewer than 100 stops. The
  problem only appeared above 200 stops.
- The on-call alert for `partial` plans had a 15-minute evaluation window, which delayed the page.

## Actions

| Action | Owner | Status |
|---|---|---|
| Raise the production solver memory limit to 4 GB and restore the template | Routing | Done, 14 February 2026 |
| Add an environment check to the configuration generator | Platform | Done, 27 February 2026 |
| Make the canary include at least one account with more than 200 stops | Routing | Done, 6 March 2026 |
| Shorten the `partial` plan alert window to 5 minutes | Platform | Done, 20 February 2026 |

Related: [Pipistrelle solver limits](../products/pipistrelle-route-planner.md) and the
[incident severity levels](incident-severity-levels.md) used for this incident.
