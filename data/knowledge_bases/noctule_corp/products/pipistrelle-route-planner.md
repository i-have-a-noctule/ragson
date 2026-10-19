---
type: concept
title: Pipistrelle route planner
description: What Pipistrelle does, its solver limits, and the rules customers rely on when planning routes.
tags: [product, routing]
status: stable
verified: [{by: human:noor.haddad, at: 2026-09-15T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Pipistrelle route planner

Pipistrelle takes a list of delivery stops, a fleet of refrigerated vehicles and time
windows, and produces routes that respect the vehicles' cold-storage capacity.

## Solver limits

- A solve runs for at most **8 seconds**. If the solver has not finished, the best route
  found so far is returned and marked `partial`.
- A single route carries at most **250 stops**. Larger orders are split across routes by
  the planner before solving.
- Vehicles with a cold-storage class of **C2** (−2 °C to +8 °C) cannot be assigned to
  frozen stops (below −18 °C). Frozen stops need class **F1** or better.
- Time windows shorter than **15 minutes** are widened to 15 minutes and flagged in the plan.

## Routing rules customers configure

- Driver break: 30 minutes after 5 hours and 15 minutes of driving, per EU rules.
- Depot dwell time: 12 minutes per stop unless the customer overrides it.
- Traffic data is refreshed every 10 minutes during the day shift.

Route data is stored in the partitioned route tables described in
[ADR-0012](../engineering/adr-0012-partitioned-route-tables.md). The route API's latency
target is in [observability and SLOs](../engineering/observability-and-slos.md).

See also: [Lasiurus sensors](lasiurus-sensor-gateway.md) (temperature data per stop) and
[Myotis analytics](myotis-analytics.md) (compliance reports on completed routes).

A known solver incident from February 2026 is described in its
[postmortem](../operations/postmortem-2026-02-14-route-solver-timeouts.md).
