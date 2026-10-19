---
type: concept
title: Customer escalation matrix
description: Who takes a customer escalation at each step, from the on-call engineer to the Head of Customer Success.
tags: [customers, support, escalation]
status: stable
verified: [{by: human:elena.vidal, at: 2026-09-21T08:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Customer escalation matrix

Escalation is about speed, not blame. Anyone in Customer Success can escalate, and nobody needs
permission to move a ticket up a step.

## Support escalations

| Step | Owner | Trigger | Responds within |
|---|---|---|---|
| 1 | Category on-call engineer | A P1 ticket, or a Platinum P2 | 30 minutes |
| 2 | Customer Success lead (elena.vidal) | No progress after 2 hours, or any SEV-2 with customer impact | 30 minutes |
| 3 | Head of Customer Success (malik.rahman-ortiz) | A SEV-1, repeated SEV-2s within 30 days, or an at-risk account | 1 hour |

Severity definitions are in [incident severity levels](../operations/incident-severity-levels.md);
the first-response targets per tier are in [support tiers and SLA](support-tiers-and-sla.md).

## Commercial escalations

- Service credits follow the [credit formula](service-credits-and-cancellation.md). Customer
  Success requests them and Finance validates the calculation before the next invoice.
- Billing disputes above €1,000 go to the Finance Systems lead after the Head of Customer Success.
- A customer asking to cancel reaches the Head of Customer Success the same day, and the account
  enters step 3 of the [renewals process](renewals-process.md).

## Rules

- Every escalation is logged in the ticket with the time and the person paged.
- An escalation never shortens the first-response target of the customer's tier; it only adds
  people.
- If the on-call engineer does not acknowledge within 30 minutes, page the
  [night watch](../operations/on-call-night-watch.md) secondary directly.
