---
type: concept
title: Pipistrelle solver constraints
description: The solver constraint flags, cold class rules, stop splitting, partial results and the unsatisfiable windows error.
tags: [product, routing, solver]
status: stable
verified: [{by: human:paulina.witt, at: 2026-09-14T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Pipistrelle solver constraints

Every solve request carries constraint flags. Defaults are listed below; each flag can be
overridden per request within the allowed range.

| Flag | Default | Allowed range |
|---|---|---|
| `solve_time_limit_ms` | 8000 | 1000 to 8000 |
| `max_stops_per_route` | 250 | 1 to 250 |
| `allow_stop_splitting` | true | true, false |
| `min_window_minutes` | 15 | 15 to 240 |
| `break_after_driving_minutes` | 315 | 315 to 480 |

The driver break length is fixed at 30 minutes; only the driving threshold can move, and it
cannot go below 315 minutes (5 h 15 m). Depot dwell defaults to 720 seconds per stop.

## Cold classes

A vehicle is tagged with one cold class: **C2** (compartment held between −2 °C and +8 °C)
or **F1** (compartment held below −18 °C). F1 vehicles can serve chilled and frozen stops.
C2 vehicles cannot serve frozen stops; the planner removes such assignments before solving.

## Stop splitting

Orders with more stops than `max_stops_per_route` are split across routes before solving when
`allow_stop_splitting` is true. When it is false, an order above 250 stops cannot be served by
one route and the request fails with `422 unsatisfiable_windows`.

## Partial results

If the time limit expires before the solver finishes, the plan is returned with
`status: partial` and an `unserved_stops` array. About 3% of production solves ended partial
in Q3 2026, down from 5% in Q1 2026 after the fixes from the February
[postmortem](../operations/postmortem-2026-02-14-route-solver-timeouts.md). The remaining
error case is `422 unsatisfiable_windows`, which lists the offending stops: typically a frozen
stop with only C2 vehicles available, or a window pair with no feasible drive time. Experiments
with higher budgets are tracked in the
[route solver tuning notes](../team-wiki/route-solver-tuning-notes.md); the published limits
above are unchanged. The API surface around these flags is in the
[Pipistrelle API reference](pipistrelle-api-reference.md).
