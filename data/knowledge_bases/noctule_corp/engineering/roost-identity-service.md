---
type: concept
title: Roost identity service
description: How Roost handles single sign-on, session lifetimes, token rotation and service accounts.
tags: [engineering, identity, security]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Roost identity service

Roost is the identity and single sign-on service for every internal and customer-facing application
at Noctule Corp. It issues short-lived access tokens and manages sessions. Roost is owned by the
Platform team and its code is listed in the [service catalog](service-catalog.md).

## Sessions and tokens

- Browser sessions expire after **12 hours** of activity, or after 8 hours without activity.
- Access tokens last **15 minutes**. Refresh tokens last **24 hours** and rotate on every use.
- Employees sign in through Burrow ([zero-trust access](../policies/zero-trust-access-burrow.md))
  and must present a hardware security key for production roles.
- Customer users sign in with email and password, or through the single sign-on configured for
  their company (SAML 2.0 and OpenID Connect are both supported).

## Service accounts

Services authenticate to each other with workload identities issued by Roost. Long-lived API keys
are not allowed for internal services. Keys issued before 2025 were rotated by 31 March 2026; any
remaining key is revoked automatically.

## Changes

Roost changes need two approvals, one from Security (see
[code review guidelines](code-review-guidelines.md)). Changes to token lifetimes are announced to
the Customer Success team at least two weeks in advance because they affect customer integrations.
