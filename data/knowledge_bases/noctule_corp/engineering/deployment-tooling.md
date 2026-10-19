---
type: guide
title: Deployment tooling
description: How nctl deploys services, the 5% canary, and the automatic rollback rules.
tags: [engineering, deployment]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-21T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Deployment tooling

Deployment is done with `nctl deploy`. The command is documented with the rest of the CLI in
[how to use nctl](../guides/how-to-use-nctl.md).

## Commands

- `nctl deploy --service <name> --env staging` deploys a release candidate. Any engineer can run it.
- `nctl deploy --service <name> --env production` deploys to production. It is available only to
  the release manager on train days, or to the owning on-call engineer for an approved hotfix, as
  defined in [git branching and releases](git-branching-and-releases.md).
- `nctl deploy --rollback --service <name>` redeploys the previous tag.

## Canary

Production deploys roll out to **5% of traffic for 60 minutes**, then to 100% if the checks are
green. The canary compares the new version against the old one on error rate and the objectives in
[observability and SLOs](observability-and-slos.md).

## Automatic rollback

Rollback triggers automatically when, during the canary or within 30 minutes after full rollout:

- the error rate is at least **2× the baseline**, or
- the service's p99 exceeds its SLO for **10 consecutive minutes**.

The rollback redeploys the previous tag and pages the owning on-call engineer. Database migrations
are not rolled back automatically; they are forward-only with the rollback plan stated in the
ticket, per the [database migration guide](database-migration-guide.md).

## What deploys are not for

Feature rollout percentages belong in [Lantern flags](feature-flags-lantern.md), not in the deploy
percentage. A deploy is 5% then 100%; a flag is what changes customer-visible behaviour gradually.
