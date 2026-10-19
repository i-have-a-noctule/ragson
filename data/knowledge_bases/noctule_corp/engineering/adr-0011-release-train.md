---
type: concept
title: ADR-0011 — The release train
description: Decision record for shipping all services on a shared release train with a 48-hour staging soak.
tags: [engineering, adr, releases]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-14T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0011 — The release train

- **Status:** accepted, 11 April 2024. The cadence was weekly from June 2024; since 7 January 2025
  the train leaves every second Tuesday, as described in
  [git branching and releases](git-branching-and-releases.md). The 48-hour soak is unchanged.
- **Deciders:** Inés Caldeira (VP Engineering), Platform team.

## Context

In the first quarter of 2024 teams deployed to production whenever they liked: 14 production
deploys in a typical week, at all hours. Three rollbacks in that quarter were caused by two
services deploying conflicting schema changes on the same evening.

## Decision

All services ship on one **release train** with a single release manager on a rotation owned by
the Platform team. The train cuts a release candidate from `main` on Friday, soaks it in staging
for **48 hours**, and deploys to production after sign-off. Services use calendar versions
(`YYYY.MM.patch`) matching the train date. Anything that misses the cut-off waits for the next
train; the only exception is a hotfix with two approvals.

## Alternatives considered

- **Continuous deployment per service.** Rejected: on-call could not have covered unplanned
  customer-driven deploy windows, and the schema conflict problem would have remained.
- **A monthly train.** Rejected: batches too large; a single bad change would delay six weeks of
  work for every team.

## Consequences

- Deployment is predictable; Customer Success can name the next release date to customers.
- The release manager role rotates weekly and is staffed by all engineering teams, not only
  Platform.
- Urgent fixes use the [hotfix path](git-branching-and-releases.md); during a
  [change freeze](../operations/change-freeze-calendar.md) only SEV-1 hotfixes ship.
