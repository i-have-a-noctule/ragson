---
type: concept
title: Change management process
description: The standard, normal and emergency change types, the Wednesday change advisory board, and the 48-hour emergency change review.
tags: [operations, process, change-management]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-17T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Change management process

Every production change is one of three types. The type decides who approves it and how fast it can ship.

| Type | Examples | Approval | Lead time |
|---|---|---|---|
| **Standard** | Routine releases on the release train | Automatic, through the Perch pipeline gates | None |
| **Normal** | New service, schema change, new vendor, capacity change | CAB, Wednesdays 15:00 CET | Submitted by Monday 12:00 CET |
| **Emergency** | SEV-1 or SEV-2 fix, security patch | On-call lead plus one senior engineer | None |

## The CAB

The change advisory board meets **Wednesdays at 15:00 CET** for 30 minutes. It is deliberately
lightweight: the requester presents the change, the risk and the rollback in 3 minutes, and the CAB
decides in the meeting. Standing members are the VP Engineering, the Head of Security and one team lead
on rotation. Decisions are recorded in the change log the same day.

## Emergency changes

An emergency change ships immediately with two approvers. Within **48 hours** the requester runs a
retro: what the change did, whether the rollback was tested, and whether it can become a standard
change. The retro is attached to the incident document. Emergency changes during the
[change freeze](change-freeze-calendar.md) that were not SEV-1 hotfixes still need a written exception
from the VP Engineering afterwards.

## What always applies

- Database migrations follow the [migration guide](../engineering/database-migration-guide.md) and are
  never a last-minute addition to a release.
- Releases ride the weekly train in [ADR-0011](../engineering/adr-0011-release-train.md), with a 48-hour
  staging soak.
- Every change names an owner who is reachable for the following 24 hours.
