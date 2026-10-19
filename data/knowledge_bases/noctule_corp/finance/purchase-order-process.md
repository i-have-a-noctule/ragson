---
type: concept
title: Purchase order process
description: When a purchase order is required, how long it takes to issue, and how emergency purchases are handled.
tags: [finance, procurement]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-09T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Purchase order process

A purchase order is required for every purchase above **€1,000**, including software subscriptions and
renewals. For software, the threshold applies to the total yearly cost of the licence. Who approves the
spend is decided by the [procurement approval matrix](procurement-approval-matrix.md); the purchase
order itself is raised in the procurement system.

## Standard flow

1. Raise the request in the procurement system with the vendor, the amount and the business reason.
2. Approvers sign according to the matrix. The request also checks the vendor against the
   [approved vendors](../operations/approved-vendors.md) list.
3. Finance issues the numbered purchase order within **5 business days** of the final approval.
4. Send the purchase order number to the vendor. Invoices above €1,000 without a valid purchase order
   number are returned to the vendor unpaid.

## Emergency purchases

When work would stop without the purchase, the department head can approve buying first and recording
it later. The purchase order must be raised retroactively within **3 business days**, with the reason
for the delay written in the description. Emergency purchases are reviewed at the next month-end close.
