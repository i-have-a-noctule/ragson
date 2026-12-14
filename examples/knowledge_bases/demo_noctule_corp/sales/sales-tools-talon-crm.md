---
type: guide
title: Sales tools and the Talon CRM
description: Talon CRM hygiene rules, the four fixed deal stages, and the Monday forecast call.
tags: [sales, talon, crm]
status: stable
verified: [{by: human:gabriel.osei, at: 2026-09-07T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Sales tools and the Talon CRM

Talon is the CRM. If it is not in Talon, it did not happen: forecasts, commissions and the
[invoicing feed](../finance/financial-systems-list.md) all read from it.

## Stage definitions

- Stages are exactly the four in the [sales playbook](sales-playbook-overview.md): Lead,
  Qualified, Pilot, Contract. No custom stages and no "verbal yes" stage.
- A deal moves forward only when the exit criteria are met and recorded on the opportunity.

## Hygiene rules

| Rule | Standard |
|---|---|
| Next step | Every open opportunity has a next step with a date, never just "follow up" |
| Close date | Updated within 2 business days of any change the customer confirms |
| Stale deals | No update for 14 days: flagged and reviewed at the next forecast call |
| Contacts | One contact per role; duplicates merged weekly |

## Forecast call

- Mondays at 09:30 CET, 30 minutes, run by the Head of Sales.
- Each account executive walks their deals above €20,000 and labels each one commit, best case,
  or pipeline.
- The number presented is the Talon number. Adjustments are made in Talon before the call, not
  during it.

## Access

- Access is requested through the standard
  [access request guide](../guides/how-to-request-system-access.md), and Talon uses Roost single
  sign-on.
