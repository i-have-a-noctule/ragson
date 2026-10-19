---
type: guide
title: Runbook — restarting the Lasiurus sensor gateway
description: Step-by-step recovery when the Lasiurus gateway stops receiving sensor readings.
tags: [operations, runbook, iot]
status: stable
verified: [{by: human:edge.team, at: 2026-08-28T12:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Runbook — restarting the Lasiurus sensor gateway

Use this when the sensor ingestion availability alert fires, or when no readings arrive for
more than 10 minutes across a region. Owned by the Edge team.

## Check first

1. Open the Beacon "Gateway overview" dashboard. Note which region is affected.
2. Run `nctl gateway status --region eu-south-1`. A healthy gateway reports `RECEIVING`.
3. Check whether the MQTT broker is reachable: `nctl gateway broker-ping`.

If the broker is down, follow the broker's own runbook in the Edge team wiki. Do not restart the gateway.

## Restart

1. Drain traffic: `nctl gateway drain --region eu-south-1 --minutes 5`. Sensors buffer readings
   for up to 5 minutes on the device.
2. Restart: `nctl gateway restart --region eu-south-1`.
3. Confirm: `nctl gateway status` must show `RECEIVING` within 2 minutes.
4. Check the backlog: readings buffered on devices are replayed. Expect a spike in ingestion for
   about 3 minutes; this is normal.

## Afterwards

- Record the restart in the incident document, even if no incident was declared.
- If the gateway needed a restart twice in one week, open an incident (SEV-3 minimum) and inform the
  Edge lead.

Never restart all regions at once. Restart one region, wait 10 minutes, and check the next. The gateway
is described in the [Lasiurus product page](../products/lasiurus-sensor-gateway.md).
