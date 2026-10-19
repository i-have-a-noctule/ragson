---
type: guide
title: Perch pipeline reference
description: The five Perch stages, caching behaviour, and the mechanics of flaky-test quarantine.
tags: [engineering, ci]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-13T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Perch pipeline reference

Perch runs on every push; the stage overview, the 12-minute budget and the merge-blocking rules
are in [CI pipeline (Perch)](ci-pipeline-perch.md). This page records how the pipeline is
configured.

## Stages

| Stage | Runs | Typical time |
|---|---|---|
| `lint` | ruff, golangci-lint, eslint, the schema linter, the flag-expiry check | 1 min |
| `test` | Unit tests in parallel shards, coverage floor check | 4 min |
| `build` | Containers, the web app bundle with its 350 KB budget | 3 min |
| `scan` | Dependency and secrets scanning, SBOM upload | 1 min |
| `deploy` | Automatic to dev; to staging on the release candidate | 1 min |

Contract tests run inside `test` as a separate shard; they compare against the
[Quill schema registry](adr-0009-quill-schema-registry.md).

## Caching

- Dependency caches are keyed on lockfiles; a warm run saves about 3 minutes over a cold one.
- Container layer caches live on the runners. A cold build from scratch takes about 9 minutes,
  which is why the runners keep 120 GB of cache each.

## Runners

Runners are self-hosted and owned by the Platform team. The queue-time target is **under 90
seconds**; queue times over 5 minutes page `#oncall-platform`.

## Flaky-test quarantine

The policy (fix or delete within two weeks) is in [CI pipeline (Perch)](ci-pipeline-perch.md).
Mechanics:

1. A test that fails once and passes on retry is added to `tests/quarantine.yml` automatically,
   with the date and the failing build number.
2. Quarantined tests still run; their results are recorded but do not block merges.
3. Entries older than 14 days fail the `lint` stage, which forces the fix-or-delete decision.
4. The quarantined list is reviewed in the Platform weekly report.

Pipeline definition files live in `infra/` (see the [monorepo layout](monorepo-layout.md)); changes
to stage timeouts need Platform review.
