---
type: concept
title: ADR-0014 — Roost SSO mandate for internal tools
description: Decision record requiring every internal tool to authenticate through Roost single sign-on with MFA.
tags: [engineering, adr, security, identity]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-01T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0014 — Roost SSO mandate for internal tools

- **Status:** accepted, 14 April 2026.
- **Deciders:** Lukas Brandt (Head of Security), Inés Caldeira (VP Engineering).

## Context

The February 2026 access review found 11 internal tools with local password databases, and 3 with
shared administrator accounts. After [Burrow](../policies/zero-trust-access-burrow.md) replaced
the VPN on 1 March 2026, the network was no longer the control point; identity had to be.

## Decision

Every internal tool must authenticate users through [Roost](roost-identity-service.md) single
sign-on with MFA. The deadline was **30 June 2026**. Details:

- Local accounts are disabled when a tool migrates; shared admin accounts are replaced by named
  accounts with hardware security keys.
- Vendor tools that support neither SAML 2.0 nor OpenID Connect can get a written exception from
  Security, valid for at most 12 months, recorded in the access review.
- 41 tools migrated by the deadline. Two exceptions were granted, both vendor portals with
  read-only access.

## Alternatives considered

- **Tool-by-tool hardening (password rules per tool).** Rejected: 34 tools means 34 rotation
  schedules, and offboarding would still depend on each tool's admin remembering to act.
- **Group-based passwords in a password manager.** Rejected as a compromise that keeps shared
  credentials, which was the finding in the first place.

## Consequences

- Offboarding revokes access in one place; the quarterly
  [access review](../policies/access-review-policy.md) checks the exceptions list.
- New internal tools must support SSO from day one; the
  [new service checklist](new-service-checklist.md) includes it.
- Customers are unaffected: their accounts are separate from employee identities.
