---
type: concept
title: DR failover test schedule
description: The twice-yearly disaster recovery game days, past results, and the 45-minute failover achieved in the September 2026 Paris test.
tags: [operations, disaster-recovery, testing]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-30T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# DR failover test schedule

The full regional failover to eu-west-3 (Paris) is rehearsed **twice a year**, in March and September,
on a Saturday. The exercise is a game day: production traffic is mirrored, the primary is declared lost,
and the team fails over for real.

## Objectives

The targets are the ones in [disaster recovery objectives](disaster-recovery-objectives.md): an RTO of
**2 hours** and an RPO of **15 minutes**. The quarterly restore drills in that document exercise backup
restoration only; the game day exercises the whole region, including Roost, Ember and the gateway's
Paris capacity.

## Results

| Date | Scenario | Failover time | Result |
|---|---|---|---|
| 22 March 2025 | Loss of eu-south-1 | 1 h 51 min | Met RTO |
| 13 September 2025 | Loss of eu-south-1 and one Paris zone | 2 h 26 min | Missed RTO by 26 min |
| 21 March 2026 | Loss of eu-south-1 | 1 h 12 min | Met RTO |
| **12 September 2026** | Loss of eu-south-1 and the database primary | **45 min** | Met RTO, best result so far |

The September 2026 run finished in **45 minutes**, the first run under one hour. Two changes made the
difference: the DNS step that was scripted after the April 2026 restore drill, and the failover decision
moving into a pre-authorised playbook entry in the
[database failover runbook](runbook-database-failover.md).

## Next test

The next game day is **13 March 2027**, with a harder scenario: failover during a simulated
[change freeze](change-freeze-calendar.md) with a release half-deployed. The scenario list is agreed with
the Head of Security four weeks ahead, and results are reported to the executive team the following
Wednesday.
