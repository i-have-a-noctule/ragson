---
type: guide
title: Security engineering practices
description: Threat modelling for new services, dependency scanning, and the two-approver rule for security-sensitive code.
tags: [engineering, security]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-29T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Security engineering practices

Security work is part of normal engineering work, not a separate process. The requirements here
apply to all engineering teams; the governance side is in the
[secure development policy](../policies/secure-development-policy.md).

## Threat modelling

Every new service writes a one-page threat model before it receives production traffic. It lists:

1. The trust boundaries (what calls the service, what the service calls, where data is
   Restricted).
2. The three most likely abuse cases, each with a mitigation that is either built or ticketed.
3. What the service assumes about its callers' identity, and how that assumption is checked.

The threat model is linked from the service's catalog entry; see the
[new service checklist](new-service-checklist.md). It is revisited when the service gains a new
external interface.

## In the pipeline

- Dependency scanning runs in [Perch](ci-pipeline-perch.md). A critical vulnerability blocks the
  merge; a high one needs an accepted-risk ticket with a date.
- Secrets scanning is described in [secrets management](secrets-management.md).
- The annual penetration test is booked by Security; the last one was in May 2026.

## Review requirements

Security-sensitive code needs **two approvals, one from Security**, per the
[code review guidelines](code-review-guidelines.md). This covers anything in `roost/`, billing
code, and any code that reads Restricted data under the
[data classification policy](../policies/data-classification-policy.md).

## Reporting

Anything that looks like a security problem goes to Security directly, not into a public channel.
Suspected incidents follow [security incident response](../operations/security-incident-response.md).
