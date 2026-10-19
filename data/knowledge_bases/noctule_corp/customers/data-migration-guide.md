---
type: guide
title: Data migration guide
description: CSV import formats for vehicles and stops, and the 90-day limit on historical temperature imports.
tags: [customers, migration, data]
status: stable
verified: [{by: human:elena.vidal, at: 2026-09-11T16:20:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Data migration guide

Customer data arrives as CSV files and is loaded during week 1 of the
[onboarding playbook](customer-onboarding-playbook.md). Every file is UTF-8, comma-separated,
with a header row and at most 10,000 rows per file.

## Vehicles

Required columns: `vehicle_id`, `plate`, `depot_id`, `cold_class` (C2 or F1), `capacity_stops`.
One row per vehicle. Vehicles with a capacity above 250 stops are capped at 250 per route by the
[planner](../products/pipistrelle-route-planner.md).

## Stops

Required columns: `stop_id`, `customer_ref`, `address`, `lat`, `lon`, `window_start`,
`window_end`, `cold_class`. Windows shorter than 15 minutes are widened to 15 minutes and flagged
in the plan. Depot rows carry a `depot_id` instead of a `customer_ref`.

## Temperature history

- Historical temperature readings can be imported for a maximum of **90 days** before go-live.
- Files need `trailer_key` (the 12-character code), `timestamp` (ISO 8601, CET) and `temp_c`.
- Older history stays with the customer. Myotis reporting starts from the first full day of
  readings, and the tables behind it are described in the
  [data dictionary](../products/myotis-data-dictionary.md).

## Validation

- Rows that fail validation are rejected with the file name, row number and reason in a report
  within one business day. The rest of the file is loaded.
- Re-importing the same file overwrites nothing; corrections go through Customer Success.
