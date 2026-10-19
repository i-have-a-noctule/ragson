---
type: guide
title: Postmortem process
description: How Noctule Corp writes blameless postmortems, when they are required, and how actions are tracked.
tags: [operations, postmortem]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Postmortem process

Postmortems are **blameless**. They describe what the system allowed to happen, not who made a
mistake. Names appear only as roles.

## When one is required

- Every SEV-1 and SEV-2 incident.
- Every SEV-3 that breached a customer's contractual SLA.
- Any near miss that the IC decides is worth learning from.

## Timeline

1. Draft written by the incident commander within **3 business days**.
2. Review meeting within **5 business days**, attended by the owning team and the on-call lead.
3. Published to the internal wiki within **5 business days** of the incident being closed.

## Action items

Each action item becomes a ticket in the Tracker with an owner and a due date. Due dates are at
most **60 days** out. Postmortems list open actions, and the Platform team reviews them every month.

An action item that is not complete after its due date is escalated to the VP Engineering.

The February 2026 postmortem is the reference example: see
[route solver timeouts](postmortem-2026-02-14-route-solver-timeouts.md).
