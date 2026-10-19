---
type: guide
title: PostgreSQL upgrade plan
description: The plan and schedule for upgrading production from PostgreSQL 16 to 17 in the first quarter of 2027.
tags: [engineering, database, planning]
status: stable
verified: [{by: human:paulina.witt, at: 2026-10-01T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# PostgreSQL upgrade plan

Production runs PostgreSQL 16. This page records the agreed plan for the upgrade to **PostgreSQL
17**, scheduled inside the first-quarter 2027 change window and outside the periods marked in the
[change freeze calendar](../operations/change-freeze-calendar.md).

## Schedule

| When | What |
|---|---|
| January 2027 train | Upgrade staging; run the full [end-to-end suite](testing-strategy.md) against it |
| Weekend of 6 to 7 March 2027 | Production upgrade, Saturday 01:00 to 05:00 CET |
| For 14 days after | A PostgreSQL 16 replica is kept warm as the rollback target |

## How the upgrade runs

1. A 17 replica is built from the 16 primary and caught up over the week before the window.
2. During the window, writes are paused for the logical switchover. The budgeted stop is
   **45 minutes**, matching the recovery time objective in
   [disaster recovery objectives](../operations/disaster-recovery-objectives.md).
3. The route tables are already partitioned monthly ([ADR-0012](adr-0012-partitioned-route-tables.md)),
   so the largest single object is one month of routes; the switchover does not rewrite data.

## Known risks

- The 25-month cold-storage move and the partition-creation job both run on the 25th; neither is
  scheduled during the upgrade weekend. If a partition insert fails after the upgrade, follow the
  [missing partition runbook](../operations/runbook-missing-partition-insert-failures.md).
- Connection counts are higher on 17 with the new statistics collector; the gateway and loader
  pool sizes were checked in September 2026 and stay unchanged.

Rollback is a DNS switch back to the 16 replica, announced in the release channel. Questions go to
the Routing team, which owns the route database per the [service catalog](service-catalog.md).
