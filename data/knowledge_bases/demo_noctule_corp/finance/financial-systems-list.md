---
type: concept
title: Financial systems list
description: The approved systems for billing, accounting, expenses, CRM and payroll, and the ban on shadow spreadsheets.
tags: [finance, systems, tools]
status: stable
verified: [{by: human:sofia.renner, at: 2026-09-22T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Financial systems list

| System | Role | Owner |
|---|---|---|
| Ledgerbat | Billing: subscriptions, invoices, credit notes | Finance Systems |
| Tallybird | Accounting ledger, fed by the nightly Ledgerbat bridge | Finance Systems |
| Wren | Expense claims and reimbursements | Finance |
| Talon | CRM; won deals feed Ledgerbat for invoicing | Sales |
| Nest | HR data and the monthly payroll feed | People |
| Cavern | Read-only billing marts for analysis, built with Weft | Insights |

The nightly bridge and the reconciliation are described in the [month-end close](month-end-close.md).

## Shadow spreadsheets

Financial records live in the systems above. Private spreadsheets are not used for any figure that ends
up in the ledger, a customer invoice or a payslip. Extracts for analysis are read-only copies, carry a
download date, and are deleted after 90 days. A spreadsheet that a process seems to require is a signal
to fix the process: propose the change to the Finance Systems lead instead.

New finance tools go through the [procurement approval matrix](procurement-approval-matrix.md) and the
vendor security review. The billing marts in Cavern are documented with the other
[analytics datasets](../engineering/analytics-datasets.md).
