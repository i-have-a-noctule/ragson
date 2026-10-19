---
type: guide
title: Renewals process
description: The 90/60/30-day renewal rhythm for annual contracts and the churn signals that trigger a save plan.
tags: [customers, renewals, playbook]
status: stable
verified: [{by: human:malik.rahman-ortiz, at: 2026-09-30T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Renewals process

Annual renewals run on a 90/60/30-day rhythm counting back from the contract end date. Monthly
plans are not renewed; they continue until the customer gives 30 days' notice.

## Rhythm

| Day | Action | Owner |
|---|---|---|
| T-90 | Health check, renewal forecast updated in Talon, price checked against the current [plan list](product-pricing-plans.md) | Customer Success Manager |
| T-60 | Renewal proposal sent; vehicle and sensor counts reconciled against actual usage | Customer Success Manager |
| T-30 | Signature target. Anything unsigned moves to the Customer Success lead with a call plan | Customer Success lead |
| T-14 | Unsigned renewals go to the Head of Customer Success; discount options are checked against the [approval matrix](../sales/discount-approval-matrix.md) | Head of Customer Success |

## Churn signals

- A usage drop of **40% or more** over four consecutive weeks against the account baseline.
- A change in support tone: shorter tickets, no confirmations, "just close it" replies.
- The sponsor leaves the customer, or a new operations director arrives and reopens the
  tool decision.
- Two or more [red scores](customer-health-scoring.md) within three months.

## Rules

- An account with two or more churn signals gets a save plan within five business days.
- Cancellation terms are in [service credits and cancellation](service-credits-and-cancellation.md);
  they do not change during a renewal negotiation.
- After a completed cancellation, winback follows the
  [churn and winback playbook](churn-and-winback-playbook.md).
