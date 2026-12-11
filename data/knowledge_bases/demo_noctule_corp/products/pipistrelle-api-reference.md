---
type: concept
title: Pipistrelle API reference
description: REST endpoints for creating and retrieving route plans, with authentication, rate limits and pagination rules.
tags: [product, api, routing]
status: stable
verified: [{by: human:paulina.witt, at: 2026-09-22T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Pipistrelle API reference

The Pipistrelle REST API is served from `https://api.noctule.example/pipistrelle/v1/`.
Versioning follows the [API versioning policy](../engineering/api-versioning-policy.md);
the current major version is v1.

## Authentication

- Requests carry a bearer token issued by [Roost](../engineering/roost-identity-service.md).
- Tokens are account-scoped: a token for one account cannot read another account's plans.
- The write scope `write:plans` is separate from the read scope `read:routes`. Integrations
  use Roost service accounts; see the [Roost API reference](../engineering/roost-api-reference.md).

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/plans` | Submit stops, vehicles and windows; returns a solve job |
| GET | `/plans/{plan_id}` | Plan status: `solving`, `complete` or `partial` |
| GET | `/plans?planned_after=...&planned_before=...` | List plans; both date parameters are required |
| GET | `/plans/{plan_id}/routes` | Routes of a plan with stop sequences and ETAs |

POST requests accept an idempotency key header; a retry with the same key returns the same
plan instead of solving again. Errors use the shared envelope from the
[API error handling standard](../engineering/api-error-handling-standard.md). A list query
without a date range is rejected with `400 missing_date_range`, as decided in
[ADR-0012](../engineering/adr-0012-partitioned-route-tables.md).

## Limits

- Rate limit: **600 requests per minute** per account. Above that the API returns `429`
  with a `Retry-After` header.
- Pagination: **100 items** per page, cursor-based, on every list endpoint.
- Solver limits (8 second solve budget, 250 stops per route) are described in the
  [solver constraints reference](pipistrelle-solver-constraints.md).
