---
type: concept
title: Access review policy
description: Quarterly access reviews by Security, manager confirmation within 10 business days, orphaned accounts disabled the same day.
tags: [policy, security, access]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-10-08T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Access review policy

Access is reviewed every quarter so that permissions match current roles.

## Cadence

- Reviews run in the first week of January, April, July and October.
- Security & Infrastructure produces a per-manager report from the identity system listing every
  direct report with every system permission.
- Managers confirm or revoke each line within **10 business days**. Silence is treated as revocation.

## Rules

- Access to systems holding Restricted data needs confirmation by **2 approvers**: the manager and
  the system owner; see the [data classification policy](data-classification-policy.md).
- **Orphaned accounts** with no active employee behind them are disabled the **same day** they are
  found.
- Administrator and production access is reviewed monthly by Security, not quarterly. Hardware keys
  are part of that check, see the [password and MFA policy](password-and-mfa-policy.md).
- External collaborator accounts, including those from the employer of record, expire after
  **90 days** unless renewed.

## Records

Completion, exceptions and revocations are recorded in the security register. The October review
doubles as the yearly access recertification referenced in
[compliance and certifications](../company/compliance-and-certifications.md).

Access requests outside the review cycle follow
[how to request system access](../guides/how-to-request-system-access.md).
