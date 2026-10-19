---
type: concept
title: Service catalog
description: Every Noctule Corp service with its owner team, language, and on-call channel.
tags: [engineering, services]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Service catalog

| Service | Owner team | Language | On-call channel | Notes |
|---|---|---|---|---|
| pipistrelle-routing-service | Routing | Python 3.12 | #oncall-routing | Route solver and plan API |
| pipistrelle-planner-web | Routing | TypeScript | #oncall-routing | Dispatcher screens |
| lasiurus-gateway | Edge | Go 1.23 | #oncall-edge | MQTT ingestion, see [Lasiurus](../products/lasiurus-sensor-gateway.md) |
| trailer-registry | Edge | Python 3.12 | #oncall-edge | Maps trailer keys to customers |
| myotis-insights-api | Insights | Python 3.12 | #oncall-insights | Dashboards and reports |
| cavern-loader | Insights | Python 3.12 | #oncall-insights | Writes telemetry into Cavern |
| roost | Platform | Python 3.12 | #oncall-platform | Single sign-on, see [Roost](roost-identity-service.md) |
| quill | Platform | Go 1.23 | #oncall-platform | Event bus, see [ADR-0007](adr-0007-quill-event-bus.md) |
| perch-runner | Platform | Go 1.23 | #oncall-platform | CI workers, see [CI pipeline](ci-pipeline-perch.md) |
| lantern | Platform | Python 3.12 | #oncall-platform | Feature flags |
| ledgerbat-bridge | Finance Systems | Python 3.12 | #oncall-finance-systems | Syncs invoices with the billing system |

Services without an active on-call channel are listed as archived in the team wiki and must
not receive traffic.
