---
type: concept
title: Platform Quill topic audit
description: Findings from the September 2026 audit of Quill topics, including the proposal to retire billing.ping.
tags: [team-wiki, platform, events]
status: draft
verified: [{by: human:felix.arnarson, at: 2026-09-21T10:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Platform Quill topic audit

We audited every Quill topic in the week of 14 September 2026. Rough findings; nothing here
has been signed off.

- The published [topic catalog](../engineering/quill-topic-catalog.md) lists **5** topics. We
  found **11** in production, so **6 are unpublished**.
- Five of the six are staging leftovers from the 2025 migration tests: no consumers, no schema
  in the registry. We propose deleting them at the end of October.
- The sixth is `billing.ping`, emitted by the Ledgerbat sync every 60 seconds, about
  **2.1 million messages a month**, with no consumer since March 2026. We propose retiring it
  on 31 October 2026 while keeping the sync itself.
- Removal is cheap: per-topic ordering and the 72-hour replay window described in
  [ADR-0007](../engineering/adr-0007-quill-event-bus.md) mean no consumer can be surprised, and
  nothing consumes this one anyway.
- What surprised us: three of the five catalog topics carry producer payloads that were never
  registered, although [ADR-0009](../engineering/adr-0009-quill-schema-registry.md) requires
  every schema in the registry. That is a compliance gap, not a performance one.
- The deletions go through the [normal change process](../operations/change-management-process.md),
  not the emergency path. If a backlog ever builds up around these topics, the
  [backlog drain runbook](../operations/runbook-quill-backlog-drain.md) is the procedure.
