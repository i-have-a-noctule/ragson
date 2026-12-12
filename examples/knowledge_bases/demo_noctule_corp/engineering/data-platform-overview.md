---
type: guide
title: Data platform overview
description: How telemetry flows through cavern-loader and Weft into Cavern and the marts that feed Myotis.
tags: [engineering, data, analytics]
status: stable
verified: [{by: human:marta.kowalczyk, at: 2026-09-17T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Data platform overview

## The path of a reading

1. A [Lasiurus sensor](../products/lasiurus-sensor-gateway.md) publishes a reading to the gateway,
   which validates the trailer key and publishes `sensor.readings` on
   [Quill](adr-0007-quill-event-bus.md).
2. **cavern-loader** consumes the topic and writes the reading into **Cavern**, the warehouse, in
   5-minute batches. Since [ADR-0015](adr-0015-cavern-columnar-storage.md) the storage is columnar.
3. **Weft** is the SQL transformation tool, owned by the Insights team, that builds the marts from
   raw Cavern tables. Each mart is a versioned SQL file, reviewed like code.
4. [Myotis](../products/myotis-analytics.md) reads only from the marts; it never queries raw
   tables for customer-facing views.

## Schedule and retention

- The nightly load runs at **06:00 CET** and finishes before 07:00 CET; dashboards refresh every
  15 minutes from the marts.
- Raw readings are kept **400 days**, hourly aggregates **7 years**, per the
  [data retention policy](../policies/data-retention-policy.md).
- Driver identifiers are pseudonymised **90 days** after the route is completed.
- Table and field definitions are in the [Myotis data dictionary](../products/myotis-data-dictionary.md);
  the marts themselves are listed in [analytics datasets](analytics-datasets.md).

## Ownership and operations

The Insights team owns cavern-loader, Weft and the marts; the on-call channel is `#oncall-insights`
([service catalog](service-catalog.md)). Operational thresholds:

- Loader lag over 2 hours triggers the
  [cavern-loader lag runbook](../operations/runbook-cavern-loader-lag.md).
- Weft reruns are idempotent; a rerun replaces the same partition, so backfills are safe to repeat.
