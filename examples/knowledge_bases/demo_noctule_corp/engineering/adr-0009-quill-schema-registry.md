---
type: concept
title: ADR-0009 — Quill schema registry
description: Decision record for a single schema registry inside Quill with a backward-compatibility rule for every topic.
tags: [engineering, adr, messaging]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-02T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0009 — Quill schema registry

- **Status:** accepted, 8 September 2022.
- **Deciders:** Tobias Ferrer-Lund (CTO), Felix Arnarson (Platform team).

## Context

By mid-2022 nine services published events to [Quill](adr-0007-quill-event-bus.md), but payload
shapes were agreed in chat threads. In one quarter, three consumers broke because a producer
renamed a field. None of the breaks was visible before deploy.

## Decision

Quill hosts one **schema registry**. Every topic has exactly one registered schema, versioned by
number. The rules are:

1. A producer must register a new schema version before the deploy that uses it.
2. A new version must be **backward compatible**: it may add optional fields, never remove or
   retype existing ones. The registry rejects incompatible versions.
3. A breaking change requires a new topic name, so old and new consumers run side by side during
   migration.

The registry is part of the Platform team's Quill service; it is not a separate product.

## Alternatives considered

- **Per-team registries.** Rejected: no global search, and the same event ended up defined twice.
- **No registry, only convention.** Rejected: this was the situation that caused the breaks.

## Consequences

- Consumers never receive an unknown required field from a registered topic.
- A registry outage blocks deploys, not the event bus itself; published events keep flowing.
- A schema linter runs in [Perch](ci-pipeline-perch.md) and fails builds that publish code
  referencing unregistered topics or versions.
- The list of topics and their owners is in the [Quill topic catalog](quill-topic-catalog.md).

Related: [ADR-0007](adr-0007-quill-event-bus.md) covers why Quill exists.
