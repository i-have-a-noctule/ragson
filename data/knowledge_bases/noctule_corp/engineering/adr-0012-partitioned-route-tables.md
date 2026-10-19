---
type: concept
title: ADR-0012 — Partitioned route tables
description: Decision record for monthly partitioning of route tables in PostgreSQL.
tags: [engineering, adr, database]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0012 — Partitioned route tables

- **Status:** accepted, 3 November 2024. Supersedes the single `routes` table.
- **Deciders:** Inés Caldeira (VP Engineering), Routing team.

## Context

The `routes` table reached 620 million rows in October 2024. Queries for a single customer's
last 30 days were slowing down, and vacuum runs took more than 6 hours.

## Decision

Partition `routes` by **month** of the planned departure date. Each partition is created one month
in advance by a scheduled job. Partitions older than 25 months move to cold storage and are queried
through Myotis only.

## Consequences

- The route plan API must always send a date filter. Queries without one are rejected with
  `400 missing_date_range`.
- A missing next-month partition blocks inserts. The job alerts the Routing on-call channel if
  it has not run by the 25th of the month.
- The planned-departure partition key means routes cannot be moved between months.

Migration rules are in the [database migration guide](database-migration-guide.md). The solver
incident of February 2026 did not involve partitioning; see the
[postmortem](../operations/postmortem-2026-02-14-route-solver-timeouts.md).
