---
type: concept
title: API error handling standard
description: The shared error envelope, idempotency keys for POST requests, and the Retry-After rule for rate limits.
tags: [engineering, api, standards]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-19T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# API error handling standard

Every Noctule Corp API returns errors in one envelope. The shape is part of the contract covered
by the [API versioning policy](api-versioning-policy.md): changing a field here is a breaking
change.

## The envelope

```json
{
  "error": {
    "code": "missing_date_range",
    "message": "A date_from and date_to query parameter is required.",
    "trace_id": "7f3c9a1e2b"
  }
}
```

- `code` is stable, lowercase and snake_case; customers match on it. Codes are never renamed, only
  added.
- `message` is for humans and may change; it must not contain internal hostnames or stack traces.
- `trace_id` matches the log and trace entry, so support can find the request. Support asks for it
  through the [customer support process](../customers/customer-support-process.md).

Codes in production today include `400 missing_date_range` from the route tables
([ADR-0012](adr-0012-partitioned-route-tables.md)) and `422 unsatisfiable_windows` from the solver
(see the [solver constraints](../products/pipistrelle-solver-constraints.md)).

## Idempotency

`POST` requests that create resources accept an `Idempotency-Key` header. The key is remembered for
**24 hours**; a retry with the same key returns the original response with the original status
code instead of creating a second plan. Customers integrating the
[route plan API](../products/pipistrelle-api-reference.md) are told to generate one key per plan.

## Rate limits

A `429` response includes a `Retry-After` header in whole seconds. Limits per account are 600
requests per minute for the route plan API and 120 for the
[Myotis API](../products/myotis-api-reference.md). The limit is documented in the response headers
`X-RateLimit-Limit` and `X-RateLimit-Remaining`.
