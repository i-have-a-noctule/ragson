---
type: concept
title: Security badge audit findings
description: Draft findings on outdated badge reader firmware in the Valencia office, with a November 2026 remediation plan.
tags: [team-wiki, security, office]
status: draft
verified: [{by: human:lukas.brandt, at: 2026-10-02T08:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Security badge audit findings

Draft findings from the badge reader audit, week of 21 September 2026. Not reviewed, and the
numbers may still move when the Rotterdam walk-through closes in October.

- **14 doors** across the Valencia office run reader firmware older than the 2025 baseline.
  **6 of them** are on the floor 4 corridor, including the server room door; see the
  [office floor plan](../company/office-floor-plan-valencia.md).
- The readers still accept the current badge format. The gap is revocation: the old firmware
  cannot sync the revocation list, so a revoked badge can take up to **24 hours** to stop
  working on those doors.
- Remediation plan: firmware pushes in the 03:00–05:00 CET window, **7 doors per week**,
  complete by **20 November 2026**. Until the floor 4 doors are done, the server room keeps a
  manual log next to the reader.
- Nobody has reported misuse. This came out of the audit, not out of an incident, so the
  [security incident response](../operations/security-incident-response.md) process was not
  triggered.
- Follow-up we owe anyway: managers are behind on the quarterly
  [access review](../policies/access-review-policy.md) confirmations, and the badge findings
  go into the same [information security policy](../policies/information-security-policy.md)
  reporting line.
