---
type: concept
title: ADR-0015 — Columnar storage for Cavern
description: Decision record for moving the Cavern warehouse to columnar files, which cut storage cost by 35%.
tags: [engineering, adr, data]
status: stable
verified: [{by: human:marta.kowalczyk, at: 2026-09-10T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0015 — Columnar storage for Cavern

- **Status:** accepted, 10 June 2026.
- **Deciders:** Marta Kowalczyk (Insights lead), Tobias Ferrer-Lund (CTO).

## Context

Cavern, the warehouse behind [Myotis](../products/myotis-analytics.md), stored raw readings as
rows in PostgreSQL-compatible tables. Storage cost grew 22% year on year, and 94% of queries scan
aggregates rather than individual readings. Row-level indexes for 400 days of readings were the
single largest infrastructure line item for the Insights team.

## Decision

Cavern tables move to a **columnar file format** on Halcyon object storage. The
cavern-loader writes batches every 5 minutes; the nightly load that rebuilds the marts still runs
at 06:00 CET. Migration ran in three waves in July 2026 and finished on **18 August 2026**.
Monthly storage cost fell from **€11,800 to €7,670**, a 35% reduction. Retention periods are
unchanged: 400 days of raw readings, 7 years of hourly aggregates.

## Alternatives considered

- **Shorter raw retention.** Rejected: the 400-day window is a customer commitment, not ours to cut.
- **Moving marts only, keeping rows for raw data.** Rejected: raw storage was the cost driver.

## Consequences

- Point lookups on a single raw reading take about 2 seconds instead of 200 milliseconds; report
  and dashboard queries are unaffected and mostly faster.
- Writers batch, so a reading can take up to 5 minutes to become queryable; the dashboards refresh
  every 15 minutes, so nothing customer-visible changed.
- Loader lag is monitored and handled in the
  [cavern-loader lag runbook](../operations/runbook-cavern-loader-lag.md).
- Backups follow the [backup and restore policy](../operations/backup-and-restore-policy.md);
  snapshots are taken daily.
