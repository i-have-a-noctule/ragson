---
type: concept
title: Disaster recovery objectives
description: Recovery point and recovery time objectives, backup schedule, and the quarterly restore drill results.
tags: [operations, disaster-recovery]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Disaster recovery objectives

| Objective | Value |
|---|---|
| Recovery point objective (RPO) | **15 minutes** |
| Recovery time objective (RTO) | **2 hours** |
| Backup frequency (write-ahead log shipping) | Continuous, shipped every 5 minutes |
| Full backup | Daily at 02:00 CET |
| Backup retention | 35 days |
| Cross-region copy | eu-west-3 (Paris), see [engineering overview](../engineering/engineering-overview.md) |

## Restore drills

A full restore is rehearsed every quarter by the Security and Infrastructure team in staging.

| Drill date | Restore time | Result |
|---|---|---|
| 14 January 2026 | 2 h 21 min | Missed RTO; cause was a manual step in the DNS change |
| 15 April 2026 | 1 h 52 min | Met RTO after the DNS step was scripted |
| 22 July 2026 | 1 h 38 min | Met RTO; 2 manual steps remain |

The next drill is scheduled for 14 October 2026. The two remaining manual steps are on the
Security and Infrastructure backlog with a due date of 31 December 2026.

For the failover steps themselves, see the [database failover runbook](runbook-database-failover.md).
