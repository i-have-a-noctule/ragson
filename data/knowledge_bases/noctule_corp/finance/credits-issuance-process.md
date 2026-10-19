---
type: concept
title: Service credits issuance process
description: How Customer Success requests service credits and how Finance validates and applies them to the next invoice.
tags: [finance, customers, sla]
status: stable
verified: [{by: human:elena.vidal, at: 2026-09-29T09:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Service credits issuance process

The credit formula and the availability commitment are defined in
[service credits and cancellation](../customers/service-credits-and-cancellation.md). This page is the
internal path from measurement to invoice.

1. Myotis produces the monthly availability figure per account. Customer Success reviews it in the first
   week of the following month.
2. CS raises a credit request in **Talon** within **60 days** of month end, attaching the availability
   figure and, for incident-driven credits, the incident reference.
3. Finance validates the request against the contract formula for the plan. Only Growth and Enterprise
   have an availability commitment; Seed has none.
4. The credit is applied to the next invoice issued from Ledgerbat. Credits are never paid in cash.
5. Finance records the credit against revenue in the month of application, see
   [revenue recognition basics](revenue-recognition-basics.md).

Credits issued after the Madrid network event of 8 July 2026 went to 38 Growth and Enterprise accounts
and followed the same path, triggered by the
[incident postmortem](../operations/postmortem-2026-07-08-madrid-network-event.md).
