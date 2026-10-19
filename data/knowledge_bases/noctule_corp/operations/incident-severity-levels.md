---
type: concept
title: Incident severity levels (SEV-1 to SEV-4)
description: Definitions, acknowledgement times and escalation rules for each Noctule Corp incident severity.
tags: [operations, incidents]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Incident severity levels

| Severity | Definition | Acknowledge within | Incident commander assigned within | Update cadence |
|---|---|---|---|---|
| **SEV-1** | Customer-facing outage for more than 10% of customers, any data loss, or any security breach | **10 minutes** (24/7) | **15 minutes** | Every 30 minutes |
| **SEV-2** | Degraded service for a customer segment, or a feature unavailable for more than 1 hour | **30 minutes** (24/7) | 60 minutes | Every 60 minutes |
| **SEV-3** | Non-urgent defect with a workaround, or a single-customer problem | Next business day | Not required | Daily in the ticket |
| **SEV-4** | Cosmetic issue or internal tooling problem | Within the sprint | Not required | Ticket only |

## Choosing a level

When in doubt, declare the higher level. A SEV-2 can be downgraded to SEV-3 after an hour without
customer impact; downgrading never blocks the response. A SEV-1 is declared by any on-call engineer
without asking anyone first.

Security incidents use the same levels, but the Head of Security is always added as incident
commander, even for SEV-2.

See the [incident response process](incident-response-process.md) for the steps after declaring.
The [service credit rules](../customers/service-credits-and-cancellation.md) depend on the measured
availability, not on the severity label.
