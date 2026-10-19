---
type: guide
title: Analytics datasets
description: The three Cavern marts, what each row means, and when each one is rebuilt.
tags: [engineering, data, analytics]
status: stable
verified: [{by: human:marta.kowalczyk, at: 2026-09-22T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Analytics datasets

The marts are the tables that [Myotis](../products/myotis-analytics.md) reads. They are built by
Weft as described in the [data platform overview](data-platform-overview.md). Raw table fields are
in the [Myotis data dictionary](../products/myotis-data-dictionary.md).

## The marts

| Mart | Grain | Rebuilt | Used for |
|---|---|---|---|
| `excursions_daily` | One row per trailer per day | 06:00 CET daily | Excursion report, alert counts |
| `route_compliance_monthly` | One row per depot and month | 2nd working day, 06:00 CET | Route compliance report |
| `billing_reconciliation` | One row per account and month | 3rd working day, 06:00 CET | Invoice checks before the billing run |

## Fields that matter

- `excursions_daily` carries `excursion_minutes`, `peak_temperature`, `threshold_source` and the
  cold class of the trailer. A day with no excursion still has a row, so counts do not silently
  drop trailers.
- `route_compliance_monthly` carries `stops_total`, `stops_in_band` and `partial_plans`. The
  compliance percentage shown in Myotis is `stops_in_band / stops_total`.
- `billing_reconciliation` counts active vehicles and sensors per account against the plan limits
  in the [pricing plans](../customers/product-pricing-plans.md) and flags overages for Finance
  before [Ledgerbat](../finance/financial-systems-list.md) issues invoices.

## Access

- Ad-hoc SQL access needs the `analytics-read` Roost role and a Burrow-connected device; request
  access as described in [how to request system access](../guides/how-to-request-system-access.md).
- Customer-facing numbers always come through Myotis, never from a direct mart query, so that
  rounding and permissions are applied in one place.

Errors in a mart are treated as data incidents; the
[cavern-loader lag runbook](../operations/runbook-cavern-loader-lag.md) covers the backfill
procedure.
