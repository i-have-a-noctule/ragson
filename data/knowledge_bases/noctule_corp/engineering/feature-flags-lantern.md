---
type: concept
title: Feature flags (Lantern)
description: How Lantern flags are created, rolled out, and removed at Noctule Corp.
tags: [engineering, flags]
status: stable
verified: [{by: human:noor.haddad, at: 2026-09-15T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Feature flags (Lantern)

Lantern is the feature flag service. Every change that alters customer-visible behaviour, or
that touches the solver or the gateway, ships behind a flag.

## Rollout stages

1. **Internal:** enabled for Noctule employees only (about 1 week).
2. **Canary:** enabled for 5% of customer accounts, chosen at random per account.
3. **Broad:** 50% of accounts for 3 days, then 100%.

Each stage needs a check in the Insights dashboards: no increase in error rate and no change in
the route API p99 latency beyond 10%.

## Cleaning up

A flag must be removed within **30 days** of reaching 100%. The owning team opens a removal
ticket on the day it reaches 100%. Flags older than 90 days show up in the monthly Platform
report.

Flags are never used for access control. Access is decided by [Roost](roost-identity-service.md).
