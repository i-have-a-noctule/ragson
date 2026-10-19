---
type: concept
title: ADR-0016 — Python 3.12 as the minimum version
description: Decision record setting Python 3.12 as the minimum supported version for all services from 1 January 2027.
tags: [engineering, adr, python]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-28T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0016 — Python 3.12 as the minimum version

- **Status:** accepted, 23 September 2026.
- **Deciders:** Inés Caldeira (VP Engineering), Platform team.

## Context

The Pipistrelle and Myotis APIs already run Python 3.12, but four services lag behind:
cavern-loader, lantern, the ledgerbat-bridge and one internal tool still declare 3.10 or 3.11.
Python 3.10 leaves upstream support in October 2026, which means security fixes would stop for at
least one production service.

## Decision

From **1 January 2027**, every Python service in the monorepo must declare Python **3.12 or
newer**. Python 3.13 is allowed but not required. The rule is enforced by Perch: a build whose
`.tool-versions` or package metadata declares an older version fails at the lint stage. The
version pin in `.tool-versions` remains the single source of truth, as described in the
[local development setup](local-development-setup.md).

## Alternatives considered

- **Jump straight to 3.13.** Rejected: two dependencies used by cavern-loader had no 3.13 wheels
  at the time of the decision; the floor should not wait on them.
- **Per-team versions.** Rejected: shared tooling and generated clients assume one minimum.

## Consequences

- The ledgerbat-bridge upgrade ships in the December 2026 train, the last before the deadline.
- New dependencies must not require a version above the floor until every service is on 3.12;
  after that, raising the floor is a new ADR.
- Go services are unaffected; the gateway stays on Go 1.23 per the
  [service catalog](service-catalog.md).
