---
type: concept
title: Postmortem — Roost login storm, 19 April 2026
description: Review of the SEV-2 Roost token cache stampede on 19 April 2026, and why no service credits were triggered.
tags: [operations, postmortem, roost, incident]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-08-24T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Postmortem — Roost login storm, 19 April 2026

- **Severity:** SEV-2.
- **Duration:** 1 h 52 min, from 05:11 to 07:03 CET.
- **Customers affected:** 61 accounts saw failed sign-ins; sensor ingestion was not affected.
- **Incident commander:** the Platform on-call lead.
- **Published:** 24 April 2026.

## Summary

Dispatchers could not sign in to the Pipistrelle web app during the Sunday 05:00 CET shift start. About
half of the sign-in attempts failed with timeouts; tokens already issued kept working.

## Root cause

A configuration change on 15 April cut the token cache from 40,000 to 8,000 entries. The shift start
brought 5,300 logins in 11 minutes, which evicted the cache continuously. Every miss went to the
token-signing path and the Roost database saturated at 100% CPU.

## Contributing factors

- The cache change shipped as a "tuning" change with no load test and no canary.
- The sign-in error alert used a 30-minute window tuned for API traffic, not for login bursts.

## Why no credits were issued

The availability commitment covers **sensor ingestion** only, per
[service credits and cancellation](../customers/service-credits-and-cancellation.md). Gateway ingestion
stayed above 99.9% for April, so the contractual credit condition was not met. Customer Success
apologised to the 61 affected accounts, and 11 accepted a one-month Myotis extension as a goodwill
gesture approved by the Head of Customer Success. Handling steps for a repeat are in the
[Roost outage runbook](runbook-roost-outage.md).

## Actions

| Action | Owner | Status |
|---|---|---|
| Restore the cache to 40,000 entries and add a minimum-size guard | Platform | Done, 19 April 2026 |
| Load test sign-in bursts in staging before every Roost release | Platform | Done, 8 May 2026 |
| Login-burst alert with a 5-minute window | Platform | Done, 24 April 2026 |
