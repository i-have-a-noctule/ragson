---
type: concept
title: Secure development policy
description: Security review gates in Perch, blocked secrets in merges, yearly external penetration testing with fix deadlines.
tags: [policy, security, engineering]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-10-05T13:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Secure development policy

## Review gates

- Every change to production services passes the security checks in **Perch**; the stages are
  documented in the [Perch pipeline reference](../engineering/perch-pipeline-reference.md).
- Secrets scanning blocks merges that contain credentials. Approved secrets live in Halcyon KMS and
  follow the [secrets management](../engineering/secrets-management.md) standard.
- Security-sensitive code such as authentication, billing or anything touching Restricted data needs
  **2 approvers**, one of them from Security & Infrastructure.

## Dependencies and artefacts

- Dependency scanning runs on every build; critical findings block the release.
- A software bill of materials is produced per build and kept for **7 years**; licensing rules are
  in the [open source license policy](../legal/open-source-license-policy.md).

## Testing

- External penetration test at least **yearly**. The last test ran in **May 2026**; its findings
  were closed by 31 July 2026.
- Threat modelling is required for new services before the first production deploy; the method is in
  the [security engineering practices](../engineering/security-engineering-practices.md).

## Vulnerability handling

| Severity | Fix deadline |
|---|---|
| Critical | 48 hours |
| High | 7 days |
| Medium | 30 days |
| Low | Next quarter |

Suspected vulnerabilities in production go to `#security-alerts` and are handled as security
incidents under [security incident response](../operations/security-incident-response.md).
