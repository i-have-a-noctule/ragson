---
type: concept
title: Capacity management process
description: The quarterly capacity review, the 70% utilisation alert threshold, and the sensor fleet forecast to mid-2027.
tags: [operations, capacity, process]
status: stable
verified: [{by: human:hugo.serra, at: 2026-09-29T13:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Capacity management process

Capacity is reviewed **quarterly**, in the week after Nightfall, by the Platform and Edge leads with the
VP Engineering. The review covers compute, database storage, Quill throughput and the sensor fleet.

## Alert thresholds

Every capacity metric has a warning threshold at **70% utilisation** of the provisioned limit. Sustained
use above 70% for 7 days opens a capacity ticket automatically; above 85% the metric pages the owning
team's on-call. Headroom below 20% blocks feature launches on that service until the next review.

## Current position (September 2026)

| Resource | Utilisation | Provisioned limit |
|---|---|---|
| Gateway concurrent sensors | 11,900 devices | 14,000 devices |
| Cavern storage | 62% | 210 TB |
| Quill peak throughput | 41% | 120,000 msg/s |
| PostgreSQL route tables | 55% | 4.8 TB |

## Forecast

The registered sensor fleet is forecast to reach **15,000 devices by June 2027**, driven by the trailer
rollout pace in the [customer onboarding playbook](../customers/customer-onboarding-playbook.md). That
crosses the 14,000-device gateway limit during the first quarter of 2027, so the Edge team carries a
standing item to raise the gateway memory allocation and re-run load tests before the limit is reached.
Database growth follows the partitioning rules in
[ADR-0012](../engineering/adr-0012-partitioned-route-tables.md); partitions older than 25 months leave
the hot set, which keeps route-table growth roughly linear.

Actions from the review become tickets with due dates before the next review. The output is stored in
the operations shared drive and summarised in `#exec-notes`.
