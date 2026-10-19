---
type: concept
title: Invoicing and payment terms
description: Customer invoice schedule, payment terms, late fees and the billing system used for collection.
tags: [finance, billing]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-10T16:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Invoicing and payment terms

- **Billing cycle:** monthly in advance, on the 1st of each month. Annual prepayments are invoiced once
  in advance.
- **Invoices** are issued from Tallybird, the billing system, and synced into the ledger by the
  Ledgerbat bridge.
- **Payment terms:** Net 30 days from the invoice date.
- **Late fee:** 1.5% per month on overdue balances, applied after a 10-day grace period.
- **Currency:** euros for all customers.

## Collections

Overdue invoices are chased on day 15, day 30 and day 45. After day 45 the account is placed on hold
for new sensor orders, and Customer Success calls the account owner. Service is only suspended with
the CFO's approval.

Pricing is in [product pricing plans](../customers/product-pricing-plans.md).
