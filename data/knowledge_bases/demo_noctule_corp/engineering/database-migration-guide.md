---
type: guide
title: Database migration guide
description: Rules for writing, reviewing and shipping PostgreSQL schema migrations at Noctule Corp.
tags: [engineering, database]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Database migration guide

Migrations live next to the service that owns the table. Each migration is a single file named
`YYYYMMDDHHMM_short_description.sql`, and is reviewed as code.

## Rules

1. **Backward compatible in two releases.** Add the new column, deploy code that writes both,
   backfill, then deploy code that reads only the new column. Dropping a column is a third,
   separate release.
2. **No long locks.** Index creation uses `CREATE INDEX CONCURRENTLY`. Migrations that rewrite a
   table with more than 10 million rows need a window agreed with the on-call lead.
3. **Route tables are partitioned.** New routes tables must follow
   [ADR-0012](adr-0012-partitioned-route-tables.md) and create next month's partition in advance.
4. **Test on staging first.** Staging has a copy of the production schema refreshed weekly.
5. **Rollback plan in the ticket.** Every migration states how to reverse it, or why it cannot be
   reversed.

## During a release

Migrations run before the new code starts. The release manager checks the migration log in the
release channel. A migration that runs longer than 5 minutes is cancelled by the on-call engineer
and rescheduled, following the [failover runbook](../operations/runbook-database-failover.md)
where needed.
