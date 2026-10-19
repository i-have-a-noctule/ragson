---
type: guide
title: Incident response process
description: Roles, the incident bridge, communication rules and handover during a Noctule Corp incident.
tags: [operations, incidents, process]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Incident response process

## Roles

- **Incident commander (IC):** owns the response and makes the decisions. Does not debug.
- **Technical lead:** the engineer who investigates and proposes fixes.
- **Communications lead:** writes customer updates and the internal status page. For SEV-1 this is
  always someone from Customer Success.
- **Scribe:** records the timeline in the incident document.

## Steps

1. Declare the incident in `#incidents` with `nctl incident declare --severity <1-4>`. This opens the
   bridge (video call "Incident bridge") and the incident document.
2. The on-call engineer acknowledges the page within the time in the
   [severity table](incident-severity-levels.md).
3. The IC is assigned from the on-call rotation: the on-call lead for the affected service, or the
   CTO's delegate if that person is also responding.
4. Customer updates go out at the cadence in the severity table. The first update must be sent
   within **30 minutes** for SEV-1, even if it only says the team is investigating.
5. When the impact stops, the IC declares the incident **mitigated**. The incident is closed when
   the monitoring is green for 60 minutes.

## After the incident

A postmortem is required for every SEV-1 and SEV-2. Follow the [postmortem process](postmortem-process.md).
The IC writes a short summary for the executive team within 24 hours.
