---
type: concept
title: Postmortem — Quill outage, 3 November 2025
description: Review of the 3 hour 6 minute Quill event bus outage on 3 November 2025, caused by schema registry corruption.
tags: [operations, postmortem, quill, incident]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-08-18T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Postmortem — Quill outage, 3 November 2025

- **Severity:** SEV-1.
- **Duration:** 3 h 6 min, from 04:07 to 07:13 CET.
- **Customers affected:** all accounts using sensor ingestion (143 were on Growth or Enterprise).
- **Incident commander:** the Platform on-call lead.
- **Published:** 10 November 2025.

## Summary

The Quill schema registry returned corrupt responses from 04:07 CET. Producers could not validate
payloads, so the gateway stopped publishing `sensor.readings` and the routes service stopped publishing
`route.planned`. Excursion alerts were delayed for the whole window.

## Root cause

A schema registry deployment at 04:02 CET wrote a partially formatted schema file to the registry store.
The store had no checksum validation, so the corrupt entry was served to every producer. The deployment
was run by hand outside the release train, with no second reviewer
([ADR-0011](../engineering/adr-0011-release-train.md)).

## Contributing factors

- The registry store had no integrity check on read.
- Producers treated a registry failure as fatal instead of falling back to the last known schema.
- The backlog alert threshold was 200,000 messages; the backlog passed 300,000 before anyone was paged.

## Actions

| Action | Owner | Status |
|---|---|---|
| Add checksum validation to the registry store | Platform | Done, 21 November 2025 |
| Producers fall back to the last known schema for 15 minutes | Platform | Done, 5 December 2025 |
| Registry deployments only through the Perch pipeline | Platform | Done, 19 November 2025 |
| Backlog alert lowered to 50,000 messages | Platform | Done, 6 November 2025 |

All actions are closed. Service credits for the November 2025 shortfall were applied to every Growth and
Enterprise account under the [service credit formula](../customers/service-credits-and-cancellation.md).
The alert threshold and the drain procedure are now the
[Quill backlog drain runbook](runbook-quill-backlog-drain.md).
