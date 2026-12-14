---
type: concept
title: Customer health scoring
description: The green, amber and red account health score, its signal weights, and the quarterly Night Survey that feeds it.
tags: [customers, health-score, success]
status: stable
verified: [{by: human:elena.vidal, at: 2026-09-24T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Customer health scoring

Every account gets a health score between 0 and 100, recomputed every Monday at 06:00 CET from
the previous full week. The score drives the [renewals process](renewals-process.md) and the
escalation rules.

## Weights

| Signal | Weight | Source |
|---|---|---|
| Usage versus account baseline | 40% | Planned routes per week and sensor readings received |
| Support experience | 25% | Ticket volume trend and reopen rate |
| Night Survey | 20% | Quarterly survey, 0 to 10 scale |
| Adoption breadth | 15% | Distinct active users and Myotis dashboards opened |

## Bands

- **Green:** 75 or above. Normal cadence, quarterly check-in.
- **Amber:** 50 to 74. The CSM calls the sponsor within ten business days and logs a plan.
- **Red:** below 50. The account goes to the Customer Success lead within five business days.

## Night Survey

The Night Survey runs each quarter and asks one question: how likely is it that you would
recommend Noctule Corp to another cold-chain operator, on a scale of 0 to 10? One named contact
per account receives it, and accounts without a reply count as 5 out of 10 for that quarter.

## Rules

- Scores are internal and are never shown to customers.
- A score is a conversation starter, not a verdict. The CSM decides; the score explains.
- Two red months in a row triggers the [escalation matrix](customer-escalation-matrix.md).
