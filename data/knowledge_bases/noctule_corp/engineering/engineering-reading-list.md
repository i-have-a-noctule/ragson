---
type: guide
title: Engineering reading list
description: An unordered, opinionated reading list for engineers in their first weeks at Noctule Corp.
tags: [engineering, onboarding, draft]
status: draft
verified: [{by: human:ines.caldeira, at: 2026-09-07T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Engineering reading list

Unordered and opinionated. Read what your first ticket needs, then come back for the rest. This
list is a draft; the formal onboarding steps are in the [onboarding overview](../people/onboarding-overview.md).

## Start here

- [Engineering overview](engineering-overview.md) - the whole system in two minutes. If something
  here contradicts a service doc, trust the service doc and tell us.
- [Service catalog](service-catalog.md) - find your team, your on-call channel and your service.
- [Local development setup](local-development-setup.md) - do this on day one, before the laptop
  grows unrelated problems.

## How we ship

- [Git branching and releases](git-branching-and-releases.md) - the train leaves without you if
  you miss the Friday cut-off. Learn the cutoff before you need it.
- [Code review guidelines](code-review-guidelines.md) - one business day, and why the author never
  approves their own change.
- [ADR-0007](adr-0007-quill-event-bus.md) and [ADR-0012](adr-0012-partitioned-route-tables.md) -
  the two decisions that explain most of our architecture.

## When things break

- [Incident response process](../operations/incident-response-process.md) - read it before your
  first on-call week, not during it.
- [On-call night watch](../operations/on-call-night-watch.md) - what the rotation expects.

## Skip for now

The [API error handling standard](api-error-handling-standard.md) and
[Lantern flag conventions](lantern-flag-conventions.md) matter once you write production code, not
before. Feedback on this list goes to your buddy or straight to Inés.
