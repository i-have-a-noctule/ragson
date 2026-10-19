---
type: concept
title: API versioning policy
description: How public APIs are versioned, the nine-month deprecation window, and the Sunset header.
tags: [engineering, api]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# API versioning policy

Public APIs are versioned in the URL path: `/v1/`, `/v2/`. Breaking changes require a new major
version. Adding optional fields or new endpoints is not breaking.

## Deprecation

- A deprecated endpoint keeps working for **9 months** after the deprecation announcement.
- Responses from a deprecated endpoint include `Deprecation: true` and a `Sunset` header with
  the removal date.
- Customers are notified by email to the technical contact on the account, and in the
  customer changelog.
- Removal happens only after the sunset date and after the customer success team confirms no
  active customers still call the endpoint in the last 30 days.

## Versions in production (September 2026)

| API | Current version | Deprecated version | Sunset date |
|---|---|---|---|
| Route plan API | `/v2/` | `/v1/` | 30 June 2027 |
| Trailer telemetry API | `/v1/` | none | none |
| Myotis reports API | `/v1/` | none | none |

The route API v1 was deprecated on 1 October 2026, so the 9-month window ends on 30 June 2027.
