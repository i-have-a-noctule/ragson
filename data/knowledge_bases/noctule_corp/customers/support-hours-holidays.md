---
type: concept
title: Support hours and holidays
description: Support cover per tier and how public holidays reduce Standard and Gold cover, with Platinum unaffected except two dates.
tags: [customers, support, holidays]
status: stable
verified: [{by: human:malik.rahman-ortiz, at: 2026-08-20T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Support hours and holidays

Support cover follows the [support tiers](support-tiers-and-sla.md). This page lists the
exceptions around public holidays; the calendar itself is in the
[Valencia holiday list](../policies/holidays-valencia-es.md).

## Standard cover

| Tier | Cover | First response |
|---|---|---|
| Standard | Mon-Fri, 09:00-18:00 CET | 8 business hours |
| Gold | 24 hours, Mon-Fri | 2 hours |
| Platinum | 24 hours, 7 days a week | 30 minutes |

## Holiday exceptions

- On Valencia public holidays, Standard and Gold run a reduced team: chat and phone are closed,
  email is monitored twice a day, and the first-response target doubles.
- Platinum cover is unaffected on every holiday **except 25 December and 1 January**, when the
  30-minute target becomes 2 hours.
- Gold weekend cover stays with the on-call engineer, and non-urgent weekend tickets are answered
  on the next working day, as in the tier table.

## Outages

- An outage is never subject to holiday reductions. SEV-1 acknowledgement is 10 minutes around
  the clock ([severity levels](../operations/incident-severity-levels.md)).
- Planned reductions are announced on [Ember](../operations/status-page-ember.md) at least five
  business days in advance.
