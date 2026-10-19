---
type: guide
title: Myotis dashboards guide
description: The five standard Myotis dashboards, their 15-minute refresh and the sharing roles.
tags: [guide, analytics, product]
status: stable
verified: [{by: human:marta.kowalczyk, at: 2026-09-16T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Myotis dashboards guide

Myotis ships five standard dashboards. All of them refresh every **15 minutes**; the refresh
timestamp is shown in the top right corner of each dashboard. Myotis availability per plan is
listed in the [product comparison matrix](product-comparison-matrix.md).

1. **Fleet Overview** — vehicles active today, plans solved, share of partial plans.
2. **Excursions** — every temperature excursion with duration and peak value, filterable by
   trailer and date range.
3. **Route Compliance** — share of stops delivered inside the temperature band, per depot and
   per week.
4. **Sensor Health** — battery percentage, missed uploads and door sensor faults per trailer.
5. **Audit History** — audit packs generated, by whom, and when each one expires.

## Roles and sharing

| Role | Capabilities |
|---|---|
| Viewer | View dashboards shared with them, apply filters |
| Dispatcher | Viewer, plus personal dashboards and CSV export |
| Admin | Dispatcher, plus workspace sharing and signed PDF audit pack generation |

Sharing is done per workspace: a dashboard shared into a workspace is visible to all its
members. Audit packs are valid for **30 days** after generation; expiry is tracked in the
Audit History dashboard and mirrors the [Myotis analytics](myotis-analytics.md) description.

## Data windows

Dashboards query the last **400 days** of raw readings directly; anything older comes from the
hourly aggregates, so very old ranges show aggregated min, max and mean only. Field meanings
for both are in the [data dictionary](myotis-data-dictionary.md); the same reports can be
pulled programmatically through the [Myotis API](myotis-api-reference.md).
