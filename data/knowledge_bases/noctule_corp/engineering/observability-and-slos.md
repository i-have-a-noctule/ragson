---
type: concept
title: Observability and SLOs
description: Logging format, dashboards, tracing, and the service level objectives for the route API and sensor ingestion.
tags: [engineering, observability, slo]
status: stable
verified: [{by: human:inés.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Observability and SLOs

## Logs and traces

Services emit structured JSON logs. Each log line has `event`, `service`, `trace_id` and
`customer_account_id` when known. Logs with Restricted data are not allowed; the logging library
redacts coordinates automatically. Traces are sent to the Beacon tracing backend and kept for 14
days.

## Service level objectives

| Service | Objective | Measured over |
|---|---|---|
| Route plan API | p99 latency under **900 ms** | Calendar month |
| Route plan API | Availability of **99.95%** | Calendar month |
| Sensor ingestion (Lasiurus gateway) | Availability of **99.9%** | Calendar month |
| Myotis dashboards | Data no older than **15 minutes** | Any 24-hour window |

Error budgets are published on the Platform dashboard. When a service burns more than half its
monthly error budget, feature work on that service pauses until the budget recovers. The
[service credit rules](../customers/service-credits-and-cancellation.md) are based on the
sensor ingestion availability.

## Dashboards

Each service has a dashboard named after the service. The Beacon overview dashboard shows all
SLOs on one screen and is the first thing on-call engineers open in an incident.
