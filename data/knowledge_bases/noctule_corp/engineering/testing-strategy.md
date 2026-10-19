---
type: guide
title: Testing strategy
description: The three test layers at Noctule Corp, the coverage floor, and how contract tests are generated from Quill schemas.
tags: [engineering, testing]
status: stable
verified: [{by: human:paulina.witt, at: 2026-09-16T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Testing strategy

## Layers

1. **Unit tests** run with every push in [Perch](ci-pipeline-perch.md), sharded to stay under
   4 minutes. They own failure-path behaviour, not wiring.
2. **Contract tests** are generated from the [Quill schema registry](adr-0009-quill-schema-registry.md)
   and from published API definitions. A producer's build verifies it still satisfies the schema
   version its consumers read. This is how the backward-compatibility rule of
   [ADR-0009](adr-0009-quill-schema-registry.md) is checked mechanically.
3. **End-to-end tests** run against staging with the anonymised fixtures from
   [ADR-0010](adr-0010-staging-anonymisation.md). The suite covers 40 scenarios: plan creation,
   `partial` results, sensor ingestion, excursion alerts, report generation and login. It runs
   before every release candidate cuts.

## Coverage floor

- **80%** line coverage for the routing solver packages, measured per build.
- **70%** for other services. New modules start at the floor; the floor is not an average across
  the service.

A build under the floor fails. Skipping coverage with a flag needs the owning team lead's
approval in the ticket.

## What is deliberately not tested

- Pixel-level UI tests. Shared components are reviewed in Storybook instead; see the
  [frontend guidelines](frontend-guidelines.md).
- Load behaviour in the end-to-end suite. A separate monthly load test reproduces three times the
  September 2026 peak of 11,300 vehicles on staging.

Flaky handling follows the [quarantine policy](ci-pipeline-perch.md): a test that fails once and
passes on retry is quarantined and must be fixed or deleted within two weeks.
