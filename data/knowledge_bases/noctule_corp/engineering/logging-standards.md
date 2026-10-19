---
type: guide
title: Logging standards
description: The structured JSON log format, retention, sampling and the rule that personal data is never logged.
tags: [engineering, logging, observability]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-11T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Logging standards

## Format

Every service emits **structured JSON logs**, one event per line. Required fields:

| Field | Meaning |
|---|---|
| `event` | Dotted name, e.g. `plan.created`, `reading.rejected` |
| `service` | Service name as in the [service catalog](service-catalog.md) |
| `trace_id` | Same id as the trace, so logs and traces join |
| `level` | `info`, `warn` or `error` |
| `customer_account_id` | Set when the request is tied to one account |

Add fields rather than prose: a searchable `stops_count` beats "plan had 142 stops". The redaction
library drops coordinates and anything matching the Restricted patterns from the
[data classification policy](../policies/data-classification-policy.md).

## Retention and sampling

- Logs are kept hot for **30 days**, then deleted. Traces are kept 14 days, as set out in
  [observability and SLOs](observability-and-slos.md).
- High-volume `info` events (per-reading logs, per-request access logs) are sampled at **10%**.
  `warn` and `error` are never sampled.
- Error logs must contain the error code from the
  [API error handling standard](api-error-handling-standard.md), not only a message string.

## What must never be logged

Names, email addresses, phone numbers, exact vehicle coordinates, trailer keys tied to a customer,
or full authentication tokens. If a log line needs personal data to be useful, the design is
wrong; use a pseudonymous id that the owning service can resolve when it must.

Suspected personal data in logs is treated as a security incident; see
[security incident response](../operations/security-incident-response.md).
