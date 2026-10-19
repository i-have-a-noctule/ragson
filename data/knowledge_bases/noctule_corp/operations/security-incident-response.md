---
type: concept
title: Security incident response
description: How security events differ from ordinary incidents — the Head of Security as incident commander, legal hold and the 72-hour GDPR notification clock.
tags: [operations, security, incidents]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-10-01T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Security incident response

A security event is any suspected breach, unauthorised access, lost device holding Restricted data, or
ransomware indicator. It is declared like any incident, with two differences: the Head of Security
(see [leadership team](../company/leadership-team.md)) is added as incident commander even for a SEV-2,
and while the facts are unclear the [severity levels](incident-severity-levels.md) floor is SEV-3.

## First hour

1. Declare in `#incidents` and add the Head of Security to the bridge.
2. Preserve evidence before changing anything: snapshot affected volumes and export the relevant logs.
   Restarting a service rotates its logs, so snapshot first.
3. Rotate credentials that may be exposed. Break-glass use is reviewed afterwards, as described in the
   [Roost outage runbook](runbook-roost-outage.md).
4. Decide containment versus monitoring explicitly with the incident commander; containment that tips
   off an attacker is a real trade-off and is never the default.

## Notification clock

If personal data of EU residents may have been exposed, the **72-hour** clock for notifying the
supervisory authority starts at awareness. The Data Protection Officer drafts the notification, and the
clock plus the draft are tracked in the incident document with hourly timestamps. Customer
notifications are coordinated with Customer Success using the
[communication templates](incident-communication-templates.md), but never go out before Legal has
reviewed them.

## Legal hold and closure

Legal can place a [legal hold](../legal/legal-hold-process.md) on affected data, which suspends deletion
and retention rules until released. Every security incident gets a postmortem under the
[postmortem process](postmortem-process.md). That postmortem is restricted to Security and
Infrastructure, Engineering leadership and Legal; the customer-facing summary is written separately.
Suspicious emails and lost devices follow their own reporting routes and are not handled in this process.
