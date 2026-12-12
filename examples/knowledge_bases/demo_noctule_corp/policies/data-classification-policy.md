---
type: concept
title: Data classification policy
description: The four data classes used at Noctule Corp and examples of each, including Restricted vehicle location data.
tags: [policy, security, data]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Data classification policy

Every document, dataset and system is labelled with one of four classes.

| Class | Meaning | Examples | Handling |
|---|---|---|---|
| **Public** | Approved for anyone to see | Product brochures, published blog posts | No restrictions |
| **Internal** | For employees only | This knowledge base, meeting notes | Shared inside Noctule only |
| **Confidential** | Business-sensitive or personal data about employees | Price lists, contracts, salary bands, health data | Named access only; encrypted at rest |
| **Restricted** | Customer-identifying or location data | Vehicle GPS positions, driver names, sensor readings linked to a trailer | Encrypted in transit and at rest; access logged; never copied to dev |

## Rules of thumb

- Anything that can locate a vehicle or a driver is **Restricted**, even when it is a sensor reading
  with no name attached. Trailer keys count as Restricted when linked to a route.
- Aggregates that cannot identify a single customer vehicle are Internal.
- When unsure, choose the higher class and ask the Security team.

Retention periods for each class are in the [data retention policy](data-retention-policy.md).
Vendors that touch Confidential or Restricted data must pass the review in
[approved vendors](../operations/approved-vendors.md).
