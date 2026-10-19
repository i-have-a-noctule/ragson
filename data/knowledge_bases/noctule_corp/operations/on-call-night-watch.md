---
type: concept
title: On-call rotation (Night Watch)
description: How the Night Watch rotation is staffed, paid, and what is expected of each shift.
tags: [operations, on-call]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# On-call rotation (Night Watch)

Night Watch is the on-call rotation for all production services. Every engineer who owns a service
in the [service catalog](../engineering/service-catalog.md) is in a rotation.

## Shape of the rotation

- Shifts last **one week**, starting Monday at 09:00 CET.
- Each shift has a **primary** and a **secondary**. The primary receives pages; the secondary is
  called after 10 minutes without acknowledgement.
- A rotation has at least four engineers. Teams with fewer must join a shared rotation with the
  Platform team.

## Pay

- Shift stipend: **€350 per week** for the primary, and €175 per week for the secondary.
- A page outside working hours that needs more than 30 minutes of work is paid as overtime at
  1.5 times the hourly rate, claimed in Nest.
- Engineers on a SEV-1 during a public holiday receive a day off in lieu.

## Expectations

- Acknowledge pages within the [severity time limits](incident-severity-levels.md).
- Hand over at the start of each shift in the team channel, listing open risks.
- Fatigue is a real risk: no engineer takes more than two consecutive shifts. The
  [runbooks](runbook-sensor-gateway-restart.md) are written so that someone new to the service can
  follow them.
