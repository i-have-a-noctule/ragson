---
type: concept
title: Myotis data dictionary
description: The Cavern tables behind Myotis, their fields, retention periods and the driver pseudonymisation rule.
tags: [product, analytics, data]
status: stable
verified: [{by: human:marta.kowalczyk, at: 2026-10-06T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Myotis data dictionary

Myotis reads three tables in **Cavern**, fed by the daily 06:00 CET load described in the
[data platform overview](../engineering/data-platform-overview.md). All timestamps are UTC.

## readings_raw

One row per sensor reading. Retention: **400 days**.

- `trailer_key` — 12-character sensor identifier
- `reading_at` — reading timestamp, UTC
- `temperature_c` — temperature in degrees Celsius
- `humidity_pct` — relative humidity in percent
- `door_open` — true when the door sensor reports open
- `battery_pct` — battery gauge in 1% steps

## hourly_aggregates

One row per trailer and hour, built from `readings_raw`. Retention: **7 years**.

Fields: `trailer_key`, `hour_start` (UTC), `temp_min_c`, `temp_max_c`, `temp_mean_c`,
`sample_count`, `door_open_minutes`.

## route_summary

One row per route. Retention: **7 years**. Fields: `route_id` (same id as the plan API's
route), `plan_date`, `vehicle_ref` (pseudonymised vehicle identifier), `stops_total`,
`stops_in_band` (stops delivered inside the temperature band), `compliance_pct`
(`stops_in_band` divided by `stops_total`), and `driver_ref` (pseudonymised driver identifier).

## Pseudonymisation rule

Driver identifiers are replaced by `driver_ref` **90 days** after the route is planned. The
mapping table lives outside Cavern and is not readable by analysts, so reports older than
90 days cannot be attributed to a named driver.

`trailer_key` counts as [Restricted](../policies/data-classification-policy.md) data when
linked to a route. The storage format migration is tracked in
[ADR-0015](../engineering/adr-0015-cavern-columnar-storage.md); retention periods are set by
the [data retention policy](../policies/data-retention-policy.md).
