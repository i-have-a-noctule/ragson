---
type: concept
title: Approved vendors
description: Suppliers Noctule Corp has security-reviewed, with what each one is used for.
tags: [operations, vendors, procurement]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Approved vendors

A vendor can only be used once its security review is complete. The review is required for any vendor
that touches Confidential or Restricted data (see [data classification](../policies/data-classification-policy.md)).

| Vendor | Used for | Data it touches | Review valid until |
|---|---|---|---|
| Halcyon Cloud | Cloud infrastructure (eu-south-1 and eu-west-3) | Restricted | 30 June 2027 |
| Keystone Vault | Password manager | Confidential | 31 March 2027 |
| Corvina Health | Employee health insurance | Confidential (employee health data) | 31 December 2026 |
| Atlas Travel | Business travel bookings | Confidential | 30 September 2027 |
| Wren | Expense reimbursement | Confidential | 30 June 2027 |
| Tallybird | Customer invoicing and payment collection | Confidential | 31 March 2027 |
| Greenhollow Ventures | Investor reporting portal | Internal | Not applicable |
| Beacon Tracing | Distributed tracing | Internal (logs are redacted) | 31 August 2027 |

Vendors whose review expired are blocked automatically in the procurement system until renewed.
Purchases from new vendors follow the [procurement approval matrix](../finance/procurement-approval-matrix.md).
