---
type: concept
title: Quill topic catalog
description: The registered Quill topics, their producers, consumers and schema versions.
tags: [engineering, messaging, quill]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-30T13:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Quill topic catalog

This is the source of truth for topics on [Quill](adr-0007-quill-event-bus.md). Every topic is
registered in the schema registry ([ADR-0009](adr-0009-quill-schema-registry.md)) before a producer
may publish. Topic names follow `<domain>.<event-past-tense>`.

| Topic | Producer | Schema version | Main consumers |
|---|---|---|---|
| `sensor.readings` | lasiurus-gateway | v3 | cavern-loader, excursion rules in the gateway |
| `route.planned` | pipistrelle-routing-service | v2 | planner web app, cavern-loader |
| `route.completed` | pipistrelle-routing-service | v2 | cavern-loader, ledgerbat-bridge |
| `alert.excursion` | lasiurus-gateway | v1 | myotis-insights-api, notification job |
| `invoice.issued` | ledgerbat-bridge | v1 | myotis-insights-api |

## Notes per topic

- `sensor.readings` payloads deduplicate on (trailer key, sample timestamp), per
  [ADR-0013](adr-0013-lasiurus-mqtt-qos.md).
- `route.planned` v2 added the `partial` flag and the cold class per stop; the constraints it
  reflects are in the [solver constraints](../products/pipistrelle-solver-constraints.md).
- `route.completed` is the input to distance-based billing checks, so its schema needs Finance
  Systems approval for any change.
- `alert.excursion` mirrors the 10-minute threshold rule from the
  [Lasiurus gateway](../products/lasiurus-sensor-gateway.md).

## Rules

- Retention follows the [72-hour replay window](adr-0007-quill-event-bus.md); anything older is
  read from Cavern, not from Quill.
- A new topic is added through the [new service checklist](new-service-checklist.md) and a schema
  pull request reviewed by the Platform team.
- Unregistered topics are removed; topic inventory audits run roughly twice a year and are noted
  in the [platform team wiki](../team-wiki/platform-quill-topic-audit.md).
