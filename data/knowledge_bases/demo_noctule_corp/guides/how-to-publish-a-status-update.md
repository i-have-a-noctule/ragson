---
type: guide
title: How to publish a status update
description: How the on-call engineer posts a customer-facing incident update to the Ember status page.
tags: [guide, operations, incidents]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-10-01T08:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# How to publish a status update

**Ember** (status.noctule.example) is the public status page. Only the on-call engineer or the incident
commander posts to it. Updates are public and stay in the history for **90 days**; write them so a
customer with no internal context understands them.

1. Declare the incident first with `nctl incident declare --severity <1-4>`, per the
   [incident response process](../operations/incident-response-process.md). An Ember update is never the
   first notification.
2. Open Ember, select the affected components, and set the state: *Investigating*, *Identified*,
   *Monitoring* or *Resolved*.
3. Post the first update within **30 minutes** for a SEV-1, even if it only says the team is
   investigating. After that, keep the cadence from the
   [severity table](../operations/incident-severity-levels.md).
4. Use the template below: what is affected, what customers experience, and the time of the next update
   in CET. No root-cause speculation, no customer names, no internal hostnames.
5. Copy the update into the incident channel so Customer Success answers tickets with the same wording.
6. When monitoring has been green for **60 minutes**, set every component back to *Operational* and post
   the *Resolved* update with the start time, the end time and the affected components.
7. Do not edit a published update. Post a new one; the history on the component page is the audit trail.

## Template

```
[Investigating] Slower route planning on Pipistrelle
Started 14:20 CET. Route plans are taking longer than usual and some plans return partial
results. Lasiurus sensors and Myotis dashboards are not affected. Next update by 15:20 CET.
```
