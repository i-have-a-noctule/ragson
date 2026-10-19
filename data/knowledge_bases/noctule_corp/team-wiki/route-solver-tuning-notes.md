---
type: concept
title: Route solver tuning notes
description: Routing team experiments with solver time limits and memory settings. Not approved for production.
tags: [team-wiki, routing, experiments]
status: draft
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Route solver tuning notes

Experiments from the Routing team, run on staging in September 2026. Not approved for production.

- Raising the solver time limit to **10 seconds** for Enterprise plans cut partial plans by 60% in the test
  set. This would change the published limit in the [Pipistrelle product page](../products/pipistrelle-route-planner.md),
  which is still 8 seconds.
- A memory limit of **3 GB** was stable for 250-stop routes in staging. Production stays at 4 GB, as set after
  the [February postmortem](../operations/postmortem-2026-02-14-route-solver-timeouts.md).
- Next step: a canary on two Enterprise accounts. No date set.
