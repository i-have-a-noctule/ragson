---
type: guide
title: Runbook — database failover
description: How to fail over the production PostgreSQL primary to the standby in eu-west-3, and how to fail back.
tags: [operations, runbook, database]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — database failover

Failover moves the production PostgreSQL primary from eu-south-1 (Madrid) to the standby in
eu-west-3 (Paris). Only the on-call lead can start it, and only after the incident commander has
approved it in the incident bridge.

## When to fail over

- The primary is unreachable for more than **5 minutes**, and the cloud provider confirms a zone
  outage, or
- Replication lag exceeds 15 minutes and the primary is degraded.

## Steps

1. Confirm the primary is unhealthy: `nctl db status --cluster prod-primary`.
2. Freeze writes to the routes service: `nctl db freeze-writes --cluster prod-primary`.
3. Promote the standby: `nctl db promote --cluster prod-standby`. This takes about 3 minutes.
4. Point the services at the new primary: `nctl db repoint --cluster prod-standby`.
5. Unfreeze writes and watch the route plan API error rate in Beacon.

The recovery point objective is 15 minutes (see [disaster recovery objectives](disaster-recovery-objectives.md)),
so any writes committed on the old primary in the last 15 minutes may be lost. Record the last
known timestamp in the incident document.

## Failing back

Fail back only in a planned window, outside the [change freeze](change-freeze-calendar.md). The
database migration rules in the [migration guide](../engineering/database-migration-guide.md) apply
to any schema change made during the failover period.
