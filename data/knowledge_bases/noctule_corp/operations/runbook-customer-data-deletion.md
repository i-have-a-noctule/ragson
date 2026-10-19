---
type: guide
title: Runbook — customer data deletion
description: How to execute a GDPR erasure for a customer user or driver within 30 days, and what is deleted versus pseudonymised.
tags: [operations, runbook, privacy, gdpr]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-30T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — customer data deletion

Erasure requests arrive through the
[GDPR data subject request process](../policies/gdpr-data-subject-requests.md). The internal target is
25 calendar days; the hard deadline for completing the deletion is **30 days** from verification.

## What is deleted

| Data | Action |
|---|---|
| Roost account, name, email | Deleted |
| User preferences and API tokens | Deleted |
| Driver assignments in route records | Driver ID pseudonymised; route kept |
| Raw sensor readings in Cavern | Kept to the 400-day retention limit; readings link to a trailer, not a person |

## What is pseudonymised instead

Route records are kept for 7 years in aggregated form for compliance, so the driver identity is
replaced with a random identifier and the mapping is discarded. Pseudonymisation already happens
automatically **90 days** after a driver leaves a customer's account, so most erasure requests find
nothing left to pseudonymise.

## Steps

1. Confirm the request is verified and log it in the privacy queue (owner: Security and Infrastructure).
2. Run `nctl privacy erase --account <id> --user <id>`. The command deletes Roost records, Cavern user
   rows and Myotis dashboard shares, and prints a manifest of everything it touched.
3. Backups are not edited. Deleted data leaves live systems immediately and disappears from backups at
   the normal **35-day** rotation; see the [backup and restore policy](backup-and-restore-policy.md).
4. Answer the requester with the manifest summary and close the privacy queue entry.

If the account is under a [legal hold](../legal/legal-hold-process.md), stop and route the request to
Legal before deleting anything. Retention rules that override deletion are in the
[data retention policy](../policies/data-retention-policy.md).
