---
type: concept
title: Backup and restore policy
description: Backup schedules and retention for the route database, Cavern and configuration, with the restore drill rules.
tags: [operations, backup, database]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-14T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Backup and restore policy

## Route database (PostgreSQL)

- Continuous write-ahead log shipping gives a recovery point objective of **15 minutes**.
- A full backup runs daily at **02:00 CET**; retention is **35 days**; copies are kept in eu-west-3.
- These numbers are the same as in
  [disaster recovery objectives](disaster-recovery-objectives.md), which owns the RPO and RTO values.
- Point-in-time restore is available to any second inside the retention window. Restores run with
  `nctl db restore --cluster <cluster> --to <timestamp>` and need the on-call lead's approval.

## Cavern warehouse

- Daily snapshots at **03:00 CET**, kept for 35 days.
- Raw readings are retained 400 days and hourly aggregates 7 years by design; snapshots protect against
  accidental damage and are not the retention mechanism. The storage layout is in
  [ADR-0015](../engineering/adr-0015-cavern-columnar-storage.md).
- Snapshot restores land in a scratch schema first; nothing overwrites live marts until Insights has
  compared row counts.

## Configuration and secrets

Infrastructure definitions, Quill schemas and the schema registry store are backed up on every change
and daily at 04:00 CET. Secrets live in Halcyon KMS with 90-day rotation, as described in
[secrets management](../engineering/secrets-management.md); KMS copies are managed by Halcyon and are
outside our 35-day retention.

## Restore drills

A restore is drilled **quarterly** by Security and Infrastructure; dates and results are in the
[DR objectives](disaster-recovery-objectives.md). A drill that misses the RTO opens actions due before
the next drill, and the [failover game days](dr-failover-test-schedule.md) rehearse the full-region path
twice a year.
