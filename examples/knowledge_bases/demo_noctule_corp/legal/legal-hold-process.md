---
type: concept
title: Legal hold process
description: Litigation holds issued by Legal suspend retention-based deletion, and Security enforces the hold in the systems.
tags: [legal, governance]
status: stable
verified: [{by: human:yusuf.abara, at: 2026-09-21T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Legal hold process

A legal hold freezes deletion for records that may be relevant to a dispute, investigation or claim.
It overrides retention schedules until it is lifted.

## Issuing a hold

1. Legal, with the CFO as accountable owner, issues the hold notice in writing, naming the
   custodians, the record types and the date range.
2. The notice is logged in the contract register with a hold ID, for example **LH-2026-004**.
3. Custodians confirm receipt within **2 business days**.

## What a hold suspends

- Scheduled deletion under the [data retention policy](../policies/data-retention-policy.md) for the
  named record types.
- The monthly clean-up described in the
  [records management policy](../policies/records-management-policy.md).
- Routine mailbox and SharedDrive cleanup for named custodians.

## Enforcement in systems

- Security & Infrastructure applies the hold in the systems: backups are kept past their normal
  cycle, deletion jobs exclude the hold scope, and the change is recorded as an emergency change
  with a retrospective review.
- Customer production data is never deleted for a held customer account, including data that would
  normally be pseudonymised after **90 days**.

## Lifting a hold

Legal lifts the hold in writing. Deletion resumes on the next scheduled clean-up, and systems return
to normal retention within **10 business days**. Questions go to `legal@noctule.example`.
