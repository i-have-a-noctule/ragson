---
type: concept
title: CI pipeline (Perch)
description: What the Perch continuous integration pipeline runs, its time budget, and how releases are deployed.
tags: [engineering, ci]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# CI pipeline (Perch)

Perch runs on every push. Its target is a full run in **12 minutes** or less. Runs that exceed
18 minutes are reported to the Platform team, who own the runners.

## Stages

1. **Lint and format** (about 1 minute): ruff for Python, golangci-lint for Go, eslint for
   TypeScript. Formatting failures block the merge.
2. **Unit tests** (about 4 minutes): run in parallel shards.
3. **Contract tests** (about 3 minutes): check API changes against the published versions
   in [API versioning](api-versioning-policy.md).
4. **Container build and scan** (about 3 minutes): images are scanned for known
   vulnerabilities. A critical finding blocks the merge; a high finding needs an accepted-risk
   ticket.
5. **Deploy to dev** (automatic) and **to staging** (automatic on the release candidate).

Production deployment is manual and happens on the release train or as an approved hotfix
([git branching and releases](git-branching-and-releases.md)).

## Flaky tests

A test that fails once and passes on retry is quarantined automatically and listed in the
Platform team's weekly report. Quarantined tests must be fixed or deleted within two weeks.
