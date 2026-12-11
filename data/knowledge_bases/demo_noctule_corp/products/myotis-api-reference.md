---
type: concept
title: Myotis API reference
description: Report, export and audit pack endpoints of the Myotis API, with rate limits and data window rules.
tags: [product, api, analytics]
status: stable
verified: [{by: human:marta.kowalczyk, at: 2026-09-29T11:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Myotis API reference

The Myotis REST API is served from `https://api.noctule.example/myotis/v1/`. It exposes the
same reports as the [Myotis dashboards](myotis-dashboards-guide.md) for programmatic access.

## Authentication

Requests carry a bearer token issued by Roost with the `read:analytics` scope; see the
[Roost API reference](../engineering/roost-api-reference.md). Generating an audit pack
additionally requires the account role Admin.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/reports/excursions/query` | Excursion report as JSON or CSV |
| POST | `/reports/route-compliance/query` | Route compliance report |
| POST | `/audit-packs` | Queue a signed PDF audit pack; returns a job id |
| GET | `/audit-packs/{job_id}` | Job status and download link |
| GET | `/exports/readings?trailer_key=...&from=...&to=...` | Raw readings as CSV |

## Rules and limits

- Rate limit: **120 requests per minute** per account; excess requests get `429` with a
  `Retry-After` header.
- Reading exports accept at most **31 days per request** and only cover the last **400 days**
  of raw data. Older periods come from the hourly aggregates.
- Audit pack generation takes 2 to 5 minutes. The signed PDF link is valid **30 days**.
- CSV output is UTF-8, comma separated, RFC 4180 quoting.
- Errors use the shared envelope from the
  [API error handling standard](../engineering/api-error-handling-standard.md).

Field definitions for every column are in the [Myotis data dictionary](myotis-data-dictionary.md);
the underlying warehouse and its load schedule are described in the
[data platform overview](../engineering/data-platform-overview.md).
