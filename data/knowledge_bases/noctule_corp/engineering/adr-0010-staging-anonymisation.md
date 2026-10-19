---
type: concept
title: ADR-0010 — Staging anonymisation
description: Decision record for generating anonymised fixtures for staging instead of copying production data.
tags: [engineering, adr, security]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-08-24T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0010 — Staging anonymisation

- **Status:** accepted, 17 March 2023.
- **Deciders:** Inés Caldeira (VP Engineering), Lukas Brandt (Head of Security), Platform team.

## Context

Staging was refreshed from a November 2022 production snapshot. The snapshot contained real
customer names, stop addresses and vehicle coordinates, which the
[data classification policy](../policies/data-classification-policy.md) does not allow outside
production. Two contractors had staging access at the time.

## Decision

Staging never receives production data. A deterministic generator produces an anonymised fixture
set instead: roughly 1.4 million routes, 38,000 trailers and 96 customer accounts with invented
names. Coordinates are shifted by fixed per-account offsets, driver names come from a fixed list,
and temperature readings follow plausible seasonal curves. The generator runs on the **first
Monday of each month**; engineers refresh their local copy with `make fixtures-refresh`.

## Alternatives considered

- **Masking a production copy.** Rejected: masking was incomplete in practice, and a single
  missed column re-created the problem. The generator is auditable because it has no real data.
- **Empty fixtures.** Rejected: performance testing needs row counts close to production.

## Consequences

- Staging is safe to open to auditors and new joiners during onboarding.
- Bugs that only reproduce on real distributions are investigated on read-only production
  replicas by the owning on-call engineer, never on staging.
- Regeneration takes about 11 minutes of shared CI time once a month.
- The setup is part of the [local development setup](local-development-setup.md), so laptops and
  staging use the same fixture set.
