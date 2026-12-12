---
type: concept
title: Foreign exchange policy
description: The euro reporting base, the month-end ECB conversion rate, and the rule that only the CFO may hedge.
tags: [finance, treasury]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-03T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Foreign exchange policy

The accounting base currency is the **euro**. Customer contracts, plan prices and the price list are all
in euros, so revenue carries no translation exposure.

## Conversion

- Costs in other currencies, mainly PLN payroll for the Poland team and USD software subscriptions, are
  converted at the European Central Bank reference rate of the **last business day of the month**.
- Monetary balances in foreign currencies are retranslated at each [month-end close](month-end-close.md);
  the difference goes to the income statement in the same month.
- Employee reimbursements in a foreign currency use the rate Wren shows on the day the claim is
  submitted, which is also an ECB rate.

## Hedging

Only the CFO may enter a hedging contract, and only for a net exposure above **€100,000** in a single
currency. Hedging is agreed with a bank on the [approved vendors](../operations/approved-vendors.md)
list. No other employee may buy currency instruments for the company, including through personal
accounts. Open positions are reported to the board's finance committee each quarter.
