---
type: guide
title: Code review guidelines
description: How many approvals each change needs, the review time target, and what reviewers check.
tags: [engineering, review]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Code review guidelines

## Approvals

| Change touches | Approvals needed |
|---|---|
| Anything in `roost/` (identity) | 2, one of them from the Security team |
| Billing code (`billing/`) or the Ledgerbat bridge | 2, one of them from Finance Systems |
| Any code reading Restricted data (see [data classification](../policies/data-classification-policy.md)) | 2 |
| Everything else | 1 from the owning team |

The author cannot approve their own change. Bots never count as approvals.

## Review time

Reviews are expected within **one business day**. If a review waits longer, the author pings
the reviewer's team channel. Reviewers who cannot review within the day say so, so the author
can ask someone else.

## What reviewers check

1. Behaviour: does it do what the ticket asks, including failure paths?
2. Data: any change to a stored field needs a migration reviewed as in the
   [database migration guide](database-migration-guide.md).
3. Observability: new error paths log a structured event and add a metric
   ([observability and SLOs](observability-and-slos.md)).
4. Flags: risky behaviour ships behind a [Lantern flag](feature-flags-lantern.md).

Style questions are settled by the linters in [Perch](ci-pipeline-perch.md), not in review.
