---
type: guide
title: Runbook — Roost outage
description: How to handle a Roost sign-in outage, when to open the break-glass accounts, and how to word the Ember updates.
tags: [operations, runbook, roost, identity]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-08-27T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — Roost outage

Roost issues the tokens used by every internal tool and by the customer APIs. When Roost cannot issue
tokens, sign-ins fail everywhere while tokens already issued keep working for up to **12 hours**.

## Severity

- Customer API sign-ins failing: SEV-2 at minimum, SEV-1 if more than 10% of accounts are blocked
  (see the [incident severity levels](incident-severity-levels.md)).
- Internal tools only: SEV-3, unless a release or migration is also blocked.

## Login storm handling

1. Check whether Roost is failing or only slow: `nctl roost status` prints the token issuance rate and
   the error rate.
2. If the trigger is a login storm, for example the 05:00 CET dispatcher shift start after an outage,
   enable the login queue: `nctl roost login-queue --enable`. Logins are then admitted at a controlled
   rate instead of failing outright.
3. Do not restart the token-signing nodes during a storm. A restart flushes the key cache and adds
   about 4 minutes of full re-signing per node.

## Break-glass accounts

Two administrator accounts exist outside Roost SSO. They are the only way to reach infrastructure when
Roost itself is down. Credentials are sealed in Halcyon KMS; opening them requires the incident
commander and the Head of Security together, and every use is logged and reviewed within 2 business
days. All internal tools sit behind Roost SSO by policy
([ADR-0014](../engineering/adr-0014-roost-sso-mandate.md)); break-glass access is the documented exception.

## Ember wording

Post the first update within 15 minutes using the
[incident communication templates](incident-communication-templates.md). Name the affected surface
("sign-in to the Pipistrelle API") and not internal components. A workable first line is: "We are
investigating sign-in failures for some accounts; API tokens already issued continue to work."
