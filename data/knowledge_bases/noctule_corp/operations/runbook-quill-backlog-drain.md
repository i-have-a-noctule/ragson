---
type: guide
title: Runbook — Quill backlog drain
description: How to detect and drain a Quill event bus backlog above 50,000 messages, and what to do once messages pass the 72-hour replay window.
tags: [operations, runbook, quill]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-02T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — Quill backlog drain

Quill retains messages for **72 hours** and preserves per-topic ordering. A consumer that stops keeping
up builds a backlog; after 72 hours the oldest messages can no longer be replayed.

## Detection

- Alert: any topic with a backlog above **50,000 messages** for more than 10 minutes pages the
  Platform on-call.
- Check the depth per topic: `nctl quill backlog --topic <topic>`.
- Compare against the consumer offset lag on the Platform dashboard.

## Drain steps

1. Declare the severity using the [incident severity levels](incident-severity-levels.md). A backlog
   above 50,000 messages on `sensor.readings` is a SEV-2 at minimum, because excursion alerts are delayed.
2. Identify the slow consumer: `nctl quill consumers --topic <topic>` prints the offset lag per group.
3. Scale the consumer group: `nctl deploy scale <service> --replicas <n>`. Doubling replicas is the
   normal first step; confirm the consumer keeps per-topic ordering while scaled.
4. If the backlog grows because a downstream store is unhealthy, fix that first. The
   [Cavern loader runbook](runbook-cavern-loader-lag.md) covers the warehouse path.
5. Watch the drain rate. At a typical 4,000 messages per minute, a 200,000-message backlog clears in
   roughly 50 minutes.

## After 72 hours

Messages older than the replay window are gone from Quill. For `sensor.readings`, the lost window can
be partially reconstructed from hourly aggregates already written to Cavern; anything else is a
permanent gap. Record the gap in the incident document and notify Customer Success for the affected
accounts. Route topics cannot be reconstructed at all. The topic list and owners are in the
[Quill topic catalog](../engineering/quill-topic-catalog.md); the event bus design is in
[ADR-0007](../engineering/adr-0007-quill-event-bus.md).
