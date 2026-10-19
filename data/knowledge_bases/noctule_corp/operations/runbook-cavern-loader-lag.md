---
type: guide
title: Runbook — Cavern loader lag
description: What to do when the Cavern load runs more than 2 hours behind, including skipping poison batches, backfills and Weft reruns.
tags: [operations, runbook, cavern, myotis]
status: stable
verified: [{by: human:marta.kowalczyk, at: 2026-09-08T09:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — Cavern loader lag

The cavern-loader copies raw readings into Cavern daily at **06:00 CET**; Weft then rebuilds the marts
that feed [Myotis](../products/myotis-analytics.md). Dashboards refresh every 15 minutes from the
marts, so loader lag shows up as stale dashboards.

## When to act

- Alert: loader lag above **2 hours** against the daily schedule pages the Insights on-call.
- Check the lag: `nctl cavern loader-status` prints the last completed partition and the lag.

## Steps

1. Declare the severity. Lag under 4 hours with no customer complaint is a SEV-3; above 4 hours, or
   during the quarterly audit-pack windows, it is a SEV-2 (see
   [incident severity levels](incident-severity-levels.md)).
2. Look for a failed batch: `nctl cavern loader-status --verbose`. A poison batch is the usual cause.
   Skip it with `nctl cavern skip-batch --id <id>` and record the id in the incident document.
3. If the warehouse itself is slow, check for running Weft jobs before restarting anything; a rerun on
   top of a running job doubles the load.
4. Rerun the affected transformations once the load completes:
   `nctl weft rerun --mart <mart> --date <date>`. The [marts list](../engineering/analytics-datasets.md)
   maps each mart to its owner.
5. Confirm recovery by checking that dashboards show data newer than 15 minutes.

## Backfill

Backfills for missed days run outside 06:00 to 10:00 CET so the daily load is never delayed. A backfill
older than **30 days** touches partitions that may already be compacted and needs the Insights lead's
approval. Raw readings are kept **400 days**, so nothing can be backfilled from further back than that.
Storage layout changes are described in
[ADR-0015](../engineering/adr-0015-cavern-columnar-storage.md).
