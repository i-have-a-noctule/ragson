---
type: concept
title: Routing team quarterly retro
description: Unreviewed Q3 2026 retro notes from the Routing team on solver timeouts and date-filter tooling.
tags: [team-wiki, routing, retro]
status: draft
verified: [{by: human:paulina.witt, at: 2026-10-07T16:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Routing team quarterly retro

Q3 2026 retro, held 2 October 2026. Rough notes, not reviewed.

- Solver timeouts dominate the quarter: **41** timeout incidents, of which **33** hit
  Enterprise accounts running routes above 200 stops. Partial solves were 6.2% of Enterprise
  solves, up from 5.5% in Q2. Overall numbers are lower; the
  [solver constraints page](../products/pipistrelle-solver-constraints.md) has the fleet-wide
  figure.
- Of the five actions from the February
  [postmortem](../operations/postmortem-2026-02-14-route-solver-timeouts.md), three are done
  and two are still open: the partition pre-creation alert and the solver heap profile.
- Missing date ranges cost us **9 support tickets** in Q3. We want a lint rule that rejects
  plan queries without a date range before they reach the route tables, as
  [ADR-0012](../engineering/adr-0012-partitioned-route-tables.md) implies. Platform says the
  [API error standard](../engineering/api-error-handling-standard.md) may cover it; we will
  chase that in October.
- The 8-second solve budget still feels tight for big accounts. Our staging experiments live
  in the [tuning notes](route-solver-tuning-notes.md); nothing there is approved.
- What went well: the exception queue revamp cut dispatcher re-solves by 18% on the pilot
  accounts.
- Carry-over: solver time limit canary on two Enterprise accounts, no date committed.
