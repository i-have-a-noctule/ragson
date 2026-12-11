---
type: concept
title: Roost API reference
description: Token issuance endpoints, scopes, service accounts and token lifetimes for the Roost identity API.
tags: [engineering, identity, api]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-25T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Roost API reference

Roost is the identity service described in the [Roost identity service](roost-identity-service.md)
overview. This page is the reference for the machine-facing API. All endpoints are behind
[Burrow](../policies/zero-trust-access-burrow.md) for internal callers.

## Endpoints

| Endpoint | Purpose |
|---|---|
| `POST /v1/oauth/token` | Exchange credentials for an access token |
| `POST /v1/oauth/introspect` | Check whether a token is valid and list its scopes |
| `POST /v1/service-accounts` | Create a service account (Platform team approval required) |
| `GET /v1/service-accounts/{id}` | Read a service account and its scopes |

Errors use the shared [error handling standard](api-error-handling-standard.md) envelope; the
token endpoint allows 120 requests per minute per client before returning `429` with
`Retry-After`.

## Scopes

Scopes are strings of the form `<resource>:<action>`. The ones issued today:

| Scope | Allows |
|---|---|
| `read:routes` | Read route plans through the [route plan API](../products/pipistrelle-api-reference.md) |
| `write:plans` | Create and update route plans |
| `read:sensors` | Read the trailer registry and sensor metadata |
| `read:analytics` | Read the [Myotis reports API](../products/myotis-api-reference.md) |

## Service accounts and token lifetimes

- A **service account** belongs to an owning team, never to a person. Its tokens last **12 hours**
  and are renewed automatically by the client library.
- Human access tokens last 15 minutes with 24-hour refresh tokens, as described in the
  [identity overview](roost-identity-service.md).
- Requests to create a service account need a ticket stating the scopes and the owning on-call
  channel, per the [new service checklist](new-service-checklist.md). Scopes wider than
  `read:routes` need a second approval from Security.
