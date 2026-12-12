---
type: concept
title: ADR-0013 — Lasiurus MQTT quality of service
description: Decision record for MQTT QoS 1 on sensor readings with deduplication by trailer key and sample timestamp.
tags: [engineering, adr, iot]
status: stable
verified: [{by: human:hugo.serra, at: 2026-09-08T13:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0013 — Lasiurus MQTT quality of service

- **Status:** accepted, 21 February 2025.
- **Deciders:** Hugo Serra (Edge lead), Edge team.

## Context

The [Lasiurus gateway](../products/lasiurus-sensor-gateway.md) originally subscribed at MQTT QoS 0.
During two broker failovers in 2024 the gateway silently lost reading batches of up to 4 minutes.
Because readings feed compliance reports, gaps look like excuses to auditors. A naive switch to
QoS 1 introduced duplicates: about 0.4% of readings arrived twice while clients retried.

## Decision

1. Sensor readings are published and consumed at **QoS 1** (at least once).
2. The gateway deduplicates on the pair **(trailer key, sample timestamp)** before publishing to
   [Quill](adr-0007-quill-event-bus.md). The sensor firmware guarantees one sample per timestamp.
3. A reading that arrives more than **10 minutes** after its timestamp is counted and dropped.
   Late arrivals beyond that window are under 0.01% of traffic.

## Alternatives considered

- **QoS 2 (exactly once).** Rejected: the handshake quadruples messages per sample, which shortens
  sensor battery life, and the battery budget is 18 months.
- **QoS 0 with client-side gap detection.** Rejected: it detects gaps but cannot fill them, which
  is what auditors ask about.

## Consequences

- Downstream systems see each reading effectively once; the warehouse needs no deduplication.
- Deduplication state is a 24-hour sliding window per trailer key, about 60 MB in total at the
  current fleet size.
- Event ordering for a sensor is by sample timestamp, not arrival time; consumers must sort.
- Fleet growth past 20,000 sensors is a review point; see the
  [capacity management process](../operations/capacity-management-process.md).
