---
type: concept
title: SLA schedule notes
description: The contract SLA annex mirrors the published response times and credit formula; contract text wins over the knowledge base.
tags: [legal, contracts, sla]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-16T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# SLA schedule notes

The SLA schedule is an annex to the MSA. It translates the published service levels into contract
language.

## What the schedule contains

- Response times per tier: Standard **8 business hours** (Mon-Fri 09:00-18:00 CET), Gold
  **2 hours** (24x5), Platinum **30 minutes** (24x7).
- The **99.9%** monthly availability commitment for Growth and Enterprise.
- Service credits: **5%** of the monthly fee per 0.1 percentage points below the commitment, capped
  at **50%** of the monthly fee.
- Exclusions from measurement: customer-caused incidents, scheduled maintenance announced
  **5 business days** ahead, and the announced DR failover test window.

## Precedence

1. The signed SLA schedule for that customer.
2. The knowledge base, including
   [service credits and cancellation](../customers/service-credits-and-cancellation.md) and
   [support tiers and SLA](../customers/support-tiers-and-sla.md).

**Contract text wins over the knowledge base.** When a CS answer and the schedule disagree, the
schedule is correct and the knowledge base page gets fixed.

Credit claims are calculated through the
[credits issuance process](../finance/credits-issuance-process.md); published incident history lives
on the status page [Ember](../operations/status-page-ember.md).
