---
type: guide
title: Runbook — missing partition insert failures
description: How to tell `400 missing_date_range` read errors apart from month-rollover insert failures, and how to create a missing monthly partition.
tags: [operations, runbook, database, postgres]
status: stable
verified: [{by: human:paulina.witt, at: 2026-09-15T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — missing partition insert failures

Route tables are partitioned by month
([ADR-0012](../engineering/adr-0012-partitioned-route-tables.md)). Partitions older than 25 months move
to cold storage, and the API rejects any query without a date range with `400 missing_date_range`.

## Two different failures

| Symptom | Cause | Fix |
|---|---|---|
| `400 missing_date_range` on reads | The caller sent no date range | Caller adds `from` and `to`; not an incident |
| Inserts fail at month rollover | Next month's partition was never created | Create the partition manually |

## The 25th-of-the-month check

A scheduled job creates next month's partitions on the **25th** of each month. If that job fails,
inserts start failing on the 1st at 00:00 CET and route plans cannot be recorded.

1. Confirm the gap: `nctl db partitions --table route_plans --month 2026-11`.
2. Create the partition: `nctl db create-partition --table route_plans --month 2026-11`. The command is
   safe to run under live traffic and takes under 10 seconds.
3. Repeat for `route_stops` and `route_legs`; the scheduled job normally creates all three together.
4. Retry the failed inserts. They are queued for 30 minutes, so nothing is lost unless the gap ran longer.
5. File a defect against the partition job so the 25th run is fixed, and note the gap in the incident
   document following the [incident response process](incident-response-process.md).

Insert failures at rollover are a SEV-2: route recording is degraded for every account until the
partition exists.
