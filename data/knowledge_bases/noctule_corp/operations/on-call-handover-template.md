---
type: guide
title: On-call handover template
description: The canonical template for the weekly Night Watch handover, posted in the team channel every Monday at 09:00 CET.
tags: [operations, on-call, template]
status: stable
verified: [{by: human:paulina.witt, at: 2026-09-07T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# On-call handover template

Night Watch shifts end and start **Mondays at 09:00 CET**. The outgoing primary posts the handover in
the team channel before leaving the shift, and the incoming primary confirms receipt in the same thread.
The rotation rules are in [on-call (Night Watch)](on-call-night-watch.md).

## Template

```
Night Watch handover, week of <date>

Primary: <name> (<team>); Secondary: <name> (<team>)
Escalation: on-call lead, then VP Engineering

Open incidents
- <SEV level, short title, incident document link, status> (write "None" if empty)

Open risks
- <service: what is fragile, what triggers it, the workaround>

Frozen changes
- <change freeze in force? exceptions granted this week?>

Follow-ups
- <postmortem actions due this week, with owners>
```

## Rules

- Post the handover even for a quiet week; "no incidents, no risks" is a valid handover.
- Open incidents are never verbal-only. What is not in the handover and the incident document is not the
  incoming shift's responsibility.
- Frozen changes come from the [change freeze calendar](change-freeze-calendar.md); the incoming primary
  is expected to know what may not ship.
- The informal first-person version lives in the
  [team wiki](../team-wiki/night-watch-handover-notes.md); it is not canonical. Page acknowledgement
  expectations are set by the [severity levels](incident-severity-levels.md).
