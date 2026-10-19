---
type: concept
title: Postmortem — Madrid network event, 8 July 2026
description: Review of the 95-minute network degradation in eu-south-1 on 8 July 2026 and the service credits issued to 38 accounts.
tags: [operations, postmortem, network, incident]
status: stable
verified: [{by: human:hugo.serra, at: 2026-08-20T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Postmortem — Madrid network event, 8 July 2026

- **Severity:** SEV-1.
- **Duration:** 95 minutes, from 13:22 to 14:57 CET.
- **Customers affected:** sensor ingestion degraded for all accounts; 38 Growth and Enterprise accounts ended July below 99.9%.
- **Incident commander:** the Edge on-call lead.
- **Published:** 15 July 2026.

## Summary

Halcyon Cloud reported packet loss between availability zones in eu-south-1 (Madrid). The gateway could not
reach Quill reliably and about one in five publish attempts timed out; route planning stayed up.

## Root cause

A faulty switch firmware version in the provider's fabric dropped about 18% of packets between two
availability zones. The provider rolled the firmware back zone by zone; traffic recovered by 14:57 CET.

## Contributing factors

- The gateway publisher retried with no backoff ceiling, multiplying load during the packet loss.
- Every reading passes through eu-south-1; the Paris region held no gateway capacity at the time.

## Impact and credits

July availability was recalculated for every Growth and Enterprise account. The 38 affected accounts
measured between 99.71% and 99.88%, giving credits of 5% to 10% of the monthly fee under the
[service credit formula](../customers/service-credits-and-cancellation.md). Credits totalled **€4,522**, applied
to August invoices through the [credits issuance process](../finance/credits-issuance-process.md). No account
fell below 99.0%, so the free-exit clause did not apply.

## Actions

| Action | Owner | Status |
|---|---|---|
| Retry backoff ceiling of 30 seconds in the gateway publisher | Edge | Done, 22 July 2026 |
| Warm-standby gateway capacity in eu-west-3 (Paris) | Edge | In progress, due 30 November 2026 |
| Fabric change notification commitment with Halcyon | Security and Infrastructure | Done, 31 July 2026 |

Related: [vendor incident contacts](vendor-incident-contacts.md) and the [Ember status page](status-page-ember.md).
