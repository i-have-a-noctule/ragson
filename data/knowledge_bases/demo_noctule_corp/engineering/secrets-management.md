---
type: guide
title: Secrets management
description: Where service and developer secrets live, how they are rotated, and what happens when one leaks.
tags: [engineering, security, secrets]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-24T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Secrets management

## Where secrets live

- **Service secrets** (database URLs, API keys, signing keys) are stored in the Halcyon Cloud KMS
  and injected at deploy time. Services read them from the environment they are given; the values
  are never written to files in the repo.
- **Developer secrets** are read on demand from Keystone Vault with `nctl secrets pull`, as set up
  in the [local development setup](local-development-setup.md). Vault access is granted per person
  through [Roost](roost-identity-service.md) roles.

## Rules

1. No secrets in `.env` files, tickets, logs or chat. A `.env` file committed to the repo is
   treated as an incident even if the value was a placeholder, because the scanner cannot tell.
2. Perch scans every push for credential patterns. A detected secret blocks the merge until the
   commit history is cleaned.
3. Rotation: customer-facing API keys and database credentials rotate every **90 days**,
   automated through the KMS. Signing keys rotate yearly, with a migration window announced in
   the release channel.
4. Production access requires a hardware security key, per
   [ADR-0014](adr-0014-roost-sso-mandate.md).

## If a secret leaks

Revoke first, then investigate: rotate the credential immediately, then report it as a security
incident following [security incident response](../operations/security-incident-response.md).
Do not wait until you know whether the value was used; a rotation costs minutes and explains
itself.

## Exceptions

Legacy credentials that cannot rotate on schedule are listed in the quarterly
[access review](../policies/access-review-policy.md) with an owner and a removal date.
