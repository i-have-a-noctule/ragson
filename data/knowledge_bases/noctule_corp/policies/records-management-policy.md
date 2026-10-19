---
type: concept
title: Records management policy
description: Each record type has a system of record (Nest, Ledgerbat, Wren, SharedDrive) and legal holds suspend deletion.
tags: [policy, governance, finance]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-30T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Records management policy

Business records live in the system of record for their type, not in personal drives or inboxes.

## Where records live

| Record type | System of record |
|---|---|
| Employment records, policies, declarations | **Nest** |
| Invoices, credit notes, accounting | **Ledgerbat** |
| Expense receipts and approvals | **Wren** |
| Contracts and signed agreements | Contract register, see the [contract approval workflow](../legal/contract-approval-workflow.md) |
| Customer production data | Pipistrelle, Lasiurus and Myotis systems |
| Everything else | SharedDrive, in a department folder with a named owner |

Personal mailboxes are not a record system. Decisions worth keeping are exported to SharedDrive or
logged in the [executive decision log](../company/executive-decisions.md).

## Retention

Periods per data class are set by the [data retention policy](data-retention-policy.md). For
customer production data the headline periods are **400 days** for raw sensor readings and
**7 years** for aggregates. Local law overrides the default table when it is longer; Spanish tax
law requires **10 years** for accounting records.

## Holds and deletion

- A [legal hold](../legal/legal-hold-process.md) suspends deletion for the named records until Legal lifts it.
- The monthly clean-up deletes records past retention and logs the count and date.
