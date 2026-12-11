---
type: concept
title: Myotis analytics
description: The Myotis compliance and analytics product, its data warehouse, retention periods and report types.
tags: [product, analytics]
status: stable
verified: [{by: human:noor.haddad, at: 2026-09-15T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Myotis analytics

Myotis turns route and sensor data into dashboards and compliance reports. It is sold as a
paid add-on to Growth and Enterprise plans, at €240 per month.

## Data and retention

Data lands in **Cavern**, the warehouse behind Myotis:

- Raw sensor readings are kept for **400 days**.
- Hourly aggregates (min, max, mean per trailer) are kept for **7 years**, which covers the
  record-keeping requirement that customers cite for food safety audits.
- Route records are kept for **7 years** in aggregate form. Individual driver identifiers are
  pseudonymised after 90 days.

Retention is governed by the [data retention policy](../policies/data-retention-policy.md).

## Report types

1. **Excursion report** — every temperature excursion, with duration and peak value.
2. **Route compliance report** — share of stops delivered inside the temperature band.
3. **Audit pack** — a signed PDF bundle for external food safety auditors, generated on
   request and valid for 30 days.

Dashboards refresh every 15 minutes. The Insights team in Engineering owns Myotis; see the
[service catalog](../engineering/service-catalog.md).
