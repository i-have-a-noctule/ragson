---
type: concept
title: Engineering overview
description: The Noctule Corp technology stack, deployment regions and the main building blocks.
tags: [engineering, architecture]
status: stable
verified: [{by: human:tobias.ferrer-lund, at: 2026-09-18T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Engineering overview

## Stack

- **Backend services:** Python 3.12 (Pipistrelle, Myotis APIs), Go 1.23 (Lasiurus gateway).
- **Web application:** TypeScript with React. The customer web app is built and deployed
  from the same monorepo as the backend services.
- **Databases:** PostgreSQL 16. Route tables are partitioned monthly
  ([ADR-0012](adr-0012-partitioned-route-tables.md)). Telemetry goes to Cavern, the warehouse.
- **Messaging:** [Quill](adr-0007-quill-event-bus.md), the in-house event bus.
- **Identity:** [Roost](roost-identity-service.md).
- **Feature flags:** [Lantern](feature-flags-lantern.md).
- **Cloud:** Halcyon Cloud. Production runs in region **eu-south-1 (Madrid)**. Disaster recovery
  replicates to **eu-west-3 (Paris)**.

## Environments

| Environment | Purpose | Refresh |
|---|---|---|
| dev | Personal and feature environments | On every push |
| staging | Release candidate testing with anonymised data | Every release train |
| production | Customers | Release train, see [git branching and releases](git-branching-and-releases.md) |

Production data is never copied to dev. Staging uses anonymised customer fixtures that are
regenerated monthly.

## Ownership

Each service has one owning team, listed in the [service catalog](service-catalog.md).
Security-sensitive code (Roost, billing, anything that reads Restricted data) needs two
approvals; see [code review guidelines](code-review-guidelines.md).
