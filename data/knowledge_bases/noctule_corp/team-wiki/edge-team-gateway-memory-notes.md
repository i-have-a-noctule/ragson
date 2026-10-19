---
type: concept
title: Edge team gateway memory notes
description: Edge team notes on gateway memory growth above 14k concurrent sensors and an unapproved proposal to raise the memory limit.
tags: [team-wiki, iot, gateway]
status: draft
verified: [{by: human:hugo.serra, at: 2026-10-05T17:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Edge team gateway memory notes

Notes from the Edge team, October 2026. Not reviewed. The production settings described here
have not changed; this is a proposal page.

- Gateway RSS has climbed steadily: about 2.4 GB at 10,000 concurrent sensors in June, 3.1 GB
  at 12,500 in August, and 3.6 GB at **14,200** on 22 September. The production memory limit
  is still **4 GB**, and a pod restarted twice that night after the 02:00 buffer flush.
- We believe this is per-connection buffer growth, not a leak: memory drops after a restart
  and grows linearly with the number of connected sensors.
- Proposal: raise the gateway memory limit to **6 GB** before the fleet passes 15,000 sensors,
  which the [capacity review](../operations/capacity-management-process.md) expects around
  mid-2027. Operations has not approved it, and the current capacity model assumes 4 GB per
  pod, so this page deliberately disagrees with the
  [gateway runbook](../operations/runbook-sensor-gateway-restart.md) until then.
- Interim mitigation already in place: we split the MQTT listeners so no listener holds more
  than 9,000 connections.
- Next step: heap profiles from staging at 16,000 simulated sensors, results expected the week
  of 12 October.

If you are on call: the `gateway-lag-warning` alert between 02:00 and 03:00 CET is still
usually the buffer flush, as the [handover notes](night-watch-handover-notes.md) say. Page us
if the RSS graph passes 3.8 GB. Background on the service itself is in the
[Lasiurus gateway](../products/lasiurus-sensor-gateway.md) page.
