---
type: concept
title: Monorepo layout
description: The top-level paths of the Noctule Corp monorepo, the route-owners file, and where generated clients live.
tags: [engineering, repository]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-08-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Monorepo layout

All production code lives in one repository: `git.noctule.example:platform/monorepo.git`.
Cloning and bootstrapping it is described in the [local development setup](local-development-setup.md).

## Top-level paths

| Path | Contains |
|---|---|
| `services/` | One directory per backend service, named after the catalog entry (`services/routing/`, `services/lasiurus-gateway/`, `services/roost/`, and so on) |
| `web/` | The TypeScript web apps, today the planner web app |
| `infra/` | Halcyon Cloud infrastructure definitions, reviewed as code |
| `clients/generated/` | API clients generated from published definitions; never edited by hand |
| `docs/adr/` | Architecture decision records, including [ADR-0007](adr-0007-quill-event-bus.md) |
| `tests/quarantine.yml` | The flaky-test quarantine list used by [Perch](ci-pipeline-perch.md) |

A new service gets its own directory under `services/` and follows the
[new service checklist](new-service-checklist.md).

## The route-owners file

`route-owners.yml` at the repository root maps paths to owning teams. Perch uses it to assign
reviewers, and the release manager uses it to decide whose sign-off a change needs. Changing an
entry needs the team lead of both the old and the new owner.

## Generated clients

A nightly Perch job regenerates `clients/generated/` from the published API definitions and the
[Quill schema registry](adr-0009-quill-schema-registry.md). A failing regeneration blocks the next
release train, which is intentional: it means a producer changed a contract without a new version.

Branching and the release train rules are in
[git branching and releases](git-branching-and-releases.md).
