---
type: concept
title: Service credits and cancellation
description: The monthly availability commitment for sensor ingestion, the credit formula, and cancellation notice periods.
tags: [customers, sla, contracts]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-10T16:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Service credits and cancellation

## Availability commitment

Customers on Growth and Enterprise plans are committed to **99.9% availability** of sensor ingestion,
measured each calendar month. The measure is the share of minutes in which the gateway accepted at least one
reading from each sensor in the customer's account.

## Credit formula

For every **0.1 percentage point** the monthly availability falls below 99.9%, the customer receives a credit
of **5% of the monthly fee**. The credit is capped at **50%** of the monthly fee.

| Measured availability | Credit |
|---|---|
| 99.9% or above | None |
| 99.8% to below 99.9% | 5% |
| 99.7% to below 99.8% | 10% |
| 99.6% to below 99.7% | 15% |
| 99.5% to below 99.6% | 20% |
| 99.4% to below 99.5% | 25% |
| Below 99.4% | 5% for each 0.1 point below 99.9%, capped at 50% |

Credits are applied to the next invoice and are not paid out in cash. Seed customers have no availability
commitment. The formula reads the same numbers as the [observability SLOs](../engineering/observability-and-slos.md),
but credits use the contract definition above.

## Cancellation

- Monthly plans: **30 days' notice**, effective at the end of the billing month.
- Annual prepayments are refunded pro rata for full months remaining, minus a 15% administration fee.
- Customers can cancel immediately after a month in which availability was below 99.0%, with no fee.
