---
type: guide
title: Lasiurus battery replacement guide
description: When and how customers replace the LB-18 battery pack of a Lasiurus L2 sensor.
tags: [guide, iot, maintenance]
status: stable
verified: [{by: human:hugo.serra, at: 2026-08-20T09:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Lasiurus battery replacement guide

The LB-18 battery pack is replaced by the customer, not by Noctule. Expected interval is
**18 months**; the low-battery alert fires at **15%** remaining and appears on the Sensor
Health dashboard in [Myotis](myotis-dashboards-guide.md) and in the dispatcher exception queue.

## Ordering packs

Spare LB-18 packs are ordered through the account team. Lead time is **10 business days**;
packs ship 5 per box. A fleet of 60 trailers typically orders one box per month once the
first installed cohort reaches month 16.

## Replacement steps

1. Open the trailer and wipe the rear cap. Unscrew the quarter-turn cap with a coin or flat
   screwdriver.
2. Remove the old pack and insert the new one with the arrow printed on it pointing toward
   the antenna. Close the cap until it clicks.
3. The device restarts within **60 seconds**. The next reading should appear within
   **15 minutes**; confirm it on the live map.
4. Log the replacement in trailer-registry so the 18-month clock resets for that device.

Readings taken during the swap are lost. The gap shows in Myotis as a missing interval, not
as a temperature excursion, but do not swap a pack while an excursion investigation is open:
the missing interval could hide the recovery point.

## Disposal

The LB-18 is a lithium primary pack. Hand old packs to local battery recycling; do not ship
them back to Noctule. Damaged or swollen packs go to hazardous waste, per the
[hardware specifications](lasiurus-hardware-specifications.md) page and local rules at the
site described in the [installation guide](lasiurus-installation-guide.md).
