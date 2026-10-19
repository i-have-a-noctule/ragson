---
type: concept
title: VAT and invoicing rules
description: The VAT treatment of Noctule Corp customer invoices and the VAT details required before invoicing.
tags: [finance, tax, billing]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-01T09:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# VAT and invoicing rules

Invoices follow the schedule in [invoicing and payment terms](invoicing-and-payment-terms.md). The prices
in [product pricing plans](../customers/product-pricing-plans.md) are quoted excluding VAT.

## Output VAT on customer invoices

- **Spanish customers:** 21% VAT is added to plan fees, sensor add-ons, Myotis and onboarding.
- **Intra-EU business customers:** no Spanish VAT. The invoice is issued under the reverse-charge rule,
  shows the words "Reverse charge" and carries both VAT numbers.
- **Customers outside the EU:** no Spanish VAT. The invoice carries the export reference.
- Credit notes repeat the VAT treatment of the invoice they correct.

## VAT identification numbers

Every customer record in Talon must hold a valid VAT identification number before the first invoice is
issued. Finance validates EU numbers against the VIES register. An invalid or missing number blocks the
invoice run, and the account moves to the following month's cycle.

## Input VAT on purchases

Supplier invoices and expense receipts carry their own VAT code in Wren: 21% for most purchases, 10%
for restaurant meals in Spain. Recoverable input VAT is summed at the [month-end close](month-end-close.md);
non-recoverable VAT stays in the expense line. Splitting one receipt across cost centres divides the VAT
proportionally, see [how to split an expense](../guides/how-to-split-an-expense.md).
