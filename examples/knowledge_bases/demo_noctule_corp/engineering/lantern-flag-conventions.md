---
type: guide
title: Lantern flag conventions
description: Naming rules for Lantern flags, the 90-day expiry, and the permanent kill switches.
tags: [engineering, flags]
status: stable
verified: [{by: human:tobias.ferrer-lund, at: 2026-08-28T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Lantern flag conventions

Lantern's rollout stages and the 30-day removal rule after 100% are in
[feature flags (Lantern)](feature-flags-lantern.md). This page is the naming and hygiene
convention.

## Naming

Flags are named `<team>.<feature>.<intent>`:

- `routing.solver_partial_results.rollout`
- `edge.gateway_batch_writes.rollout`
- `myotis.audit_pack_pdf.rewrite`

The team segment matches the owner in the [service catalog](service-catalog.md). The intent segment
is one of `rollout`, `experiment`, `ops` or `kill_switch`.

## Expiry

- Every flag is created with an expiry of **90 days**. The expiry is not optional; the Lantern UI
  asks for it at creation.
- After the expiry passes, Lantern notifies the owning team daily. A flag past expiry fails the
  [Perch](ci-pipeline-perch.md) build if any code still references it, which forces the removal
  ticket that the rollout rule already requires.
- Extensions are possible once, for another 30 days, with the team lead's approval in the flag's
  audit trail.

## Kill switches

Each product has one permanent kill switch, exempt from expiry, that turns off the risky path
without a deploy:

| Flag | Effect |
|---|---|
| `pipistrelle.solver.kill_switch` | Stops new plan solves; the dispatcher keeps showing cached plans |
| `lasiurus.ingest.kill_switch` | Pauses OTA firmware pushes, not sensor ingestion |
| `myotis.dashboards.kill_switch` | Serves read-only cached dashboards |

Triggering a kill switch is a page to the owning on-call, not a silent change, per
[on-call night watch](../operations/on-call-night-watch.md).
