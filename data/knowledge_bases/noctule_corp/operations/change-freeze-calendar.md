---
type: concept
title: Change freeze calendar
description: Periods in which no non-emergency releases or migrations are allowed, and who can approve exceptions.
tags: [operations, release]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Change freeze calendar

## Fixed freezes

- **Year-end:** 15 December to 5 January, inclusive.
- **Myotis audit windows:** the last 3 working days of each quarter, when customers generate audit packs.

During a freeze, only SEV-1 hotfixes can ship. Approval comes from the VP Engineering and the Head of
Security together. Database migrations are not allowed during a freeze at all, including the
"expand" step of a backward-compatible change.

## Exceptions

A team that needs an exception writes a request in the release channel with the business reason and
the rollback plan. The VP Engineering decides within one working day. The request is recorded in the
[fiscal and company calendar](../company/fiscal-and-company-calendar.md) notes.

## Past exceptions

- **December 2025:** the Lasiurus firmware 4.2.0 release went out on 18 December under an exception for
  a sensor battery bug. It was rolled back once, on 22 December, and re-shipped as 4.2.1 on 8 January.
