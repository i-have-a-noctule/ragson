---
type: guide
title: Customer support process
description: How support tickets are triaged, prioritised, handed to engineering, and closed at Noctule Corp.
tags: [customers, support, process]
status: stable
verified: [{by: human:malik.rahman-ortiz, at: 2026-09-14T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Customer support process

## Triage

Every ticket gets a category (routing, sensors, dashboards, billing, access) and a priority:

- **P1:** a customer's dispatch is stopped or temperature alerts are not being delivered.
- **P2:** a feature is wrong for many users but there is a workaround.
- **P3:** a question, a request, or a single-user issue.

P1 tickets page the on-call engineer for the category, per the [incident response process](../operations/incident-response-process.md).

## Escalation to engineering

Support creates a ticket in the engineering tracker with the account ID, the trailer keys involved and the
time of the first failure. Engineering responds within the time in the
[support tiers table](support-tiers-and-sla.md).

## Closing

A ticket is closed only after the customer confirms the fix, or after five working days without reply.
Support summarises recurring problems each month for the Product team.
