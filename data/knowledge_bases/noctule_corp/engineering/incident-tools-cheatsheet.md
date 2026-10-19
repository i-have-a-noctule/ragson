---
type: guide
title: Incident tools cheatsheet
description: The commands for declaring an incident, paging a team, and writing the timeline.
tags: [engineering, incidents, oncall]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-26T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Incident tools cheatsheet

The full process is in the [incident response process](../operations/incident-response-process.md);
this is the command reference. Keep it open during your first on-call shift.

## Declare an incident

Run `nctl incident declare --severity <1-4>`. This opens the bridge video call and the incident
document, and posts the incident number to `#incidents`. The bridge for incident N is called
`#inc-bridge-N` (for example `#inc-bridge-214`). Join the bridge before you start investigating;
the incident commander needs to know who is in the room.

## Page a team

Run `nctl page --team <routing|edge|insights|platform|finance-systems> --severity <1-4>`.
Acknowledgement targets come from the [severity table](../operations/incident-severity-levels.md):
SEV-1 within 10 minutes around the clock, SEV-2 within 30 minutes. Paging a team outside your own
rotation is expected when customer impact crosses services; do not wait for permission.

## Write the timeline

The scribe records events in the incident document with
`nctl incident note --text "14:32 route API p99 over 900 ms for 5 minutes"`. Notes are timestamped
automatically, so write what you observed: what was seen, from which dashboard, at what time.

## Communicate

- Internal: the first update goes to `#incidents` within 30 minutes for SEV-1, even if it only says
  the team is investigating.
- Public: the communications lead posts to [Ember](../operations/status-page-ember.md) using the
  [incident communication templates](../operations/incident-communication-templates.md).
- Vendor-related incidents: contacts are in
  [vendor incident contacts](../operations/vendor-incident-contacts.md).

After the incident, the [postmortem process](../operations/postmortem-process.md) applies to every
SEV-1 and SEV-2.
