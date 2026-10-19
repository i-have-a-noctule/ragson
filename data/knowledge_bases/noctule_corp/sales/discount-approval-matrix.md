---
type: concept
title: Discount approval matrix
description: Who approves each discount band in Sales, how the annual prepayment discount stacks, and where exceptions are recorded.
tags: [sales, pricing, approvals]
status: stable
verified: [{by: human:gabriel.osei, at: 2026-10-02T08:45:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Discount approval matrix

Discounts are measured against the current [plan prices](../customers/product-pricing-plans.md).
The approver depends on the depth of the discount, not on who is asking.

| Discount | Approver | Decision within |
|---|---|---|
| 0% to 10% | Account executive | Immediate |
| Above 10% to 20% | Head of Sales (gabriel.osei) | 2 business days |
| Above 20% | CEO and CFO jointly | 5 business days |

## Rules

- The annual prepayment discount of **10%** is separate. It stacks with a negotiated discount but
  does not count toward the bands above.
- Add-ons (extra sensors, Myotis) follow the same bands as the plan they are attached to.
- Every approved discount is recorded in Talon on the opportunity, with the approver's name and
  the date. Undocumented discounts do not exist: invoicing follows Talon, not the email thread.
- The 15% pilot conversion discount is pre-approved and skips the matrix
  ([trial process](../customers/trial-and-pilot-process.md)).
- Discounts are never retroactive. A correction to something already invoiced is a
  [billing correction](../finance/billing-errors-and-corrections.md), not a discount.
