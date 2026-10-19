---
type: concept
title: ADR-0007 — Quill as the event bus
description: Decision record for building Quill, the in-house event bus, instead of adopting an off-the-shelf broker.
tags: [engineering, adr, messaging]
status: stable
verified: [{by: human:tobias.ferrer-lund, at: 2026-09-18T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0007 — Quill as the event bus

- **Status:** accepted, 14 May 2021.
- **Deciders:** Tobias Ferrer-Lund (CTO), Inés Caldeira (VP Engineering), Platform team.

## Context

When the monolith was split into services in 2019, services communicated through the database. By
2021 there were 11 services and the coupling caused three incidents in one quarter.

## Decision

Build **Quill**, a small event bus with at-least-once delivery, per-topic ordering, and a
single schema registry. Quill runs as a Go service on Halcyon Cloud.

## Alternatives considered

- **A hosted broker** (managed Kafka). Rejected: the team's data retention needs were met by
  Quill's 72-hour replay window, and the hosted option would have doubled monthly infrastructure cost
  at the time (about €4,100 versus €1,900).
- **Direct HTTP calls between services.** Rejected because it recreated the coupling we were leaving.

## Consequences

- The Platform team owns Quill and its on-call rotation.
- Replay window is 72 hours. Events older than that cannot be replayed; use the warehouse instead.
- Schema changes must be backward compatible in the registry.

Later decisions about data storage are in [ADR-0012](adr-0012-partitioned-route-tables.md).
