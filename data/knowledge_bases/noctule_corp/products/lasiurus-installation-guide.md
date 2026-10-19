---
type: guide
title: Lasiurus installation guide
description: How to mount, align and activate a Lasiurus L2 sensor in a trailer.
tags: [guide, iot, installation]
status: stable
verified: [{by: human:hugo.serra, at: 2026-08-27T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Lasiurus installation guide

One [L2 sensor](lasiurus-hardware-specifications.md) per trailer. Installation takes about
15 minutes per trailer; activating a fleet of 100 trailers takes one working day.

1. **Check the contents.** Each box holds the sensor, one adhesive pad, one strap and a quick
   card. The 12-character trailer key is printed on the enclosure and must match the trailer
   the sensor goes into.
2. **Choose the position.** Inner roof or upper side wall, at least **20 cm from the door
   opening**, out of the direct airflow from the evaporator.
3. **Mount the sensor.** Adhesive: clean the surface with isopropyl alcohol, press the pad for
   30 seconds and wait 1 hour before the trailer is washed. Strap: run the strap around a
   fixed rail and tighten until it no longer slides; avoid cooling fins.
4. **Align the door sensor.** The reed switch must read "closed" with a door gap below
   **10 mm**. A misaligned door sensor leaves the device at the 5-minute door-open sampling
   rate and shows `door_open` as true in Myotis while the trailer is parked.
5. **Activate.** Register the trailer key in trailer-registry, through its web UI or API.
   The first reading arrives within **15 minutes** of registration when a gateway is in range.
6. **Verify.** Open and close the door and confirm the `door_open` state flips on the live map
   of the [dispatcher web app](pipistrelle-dispatcher-web-app.md).

Fleet installations above 100 trailers can be contracted to **Cadena Consulting**. If a device
does not report within 48 hours of activation, open a ticket through the help centre; check
the [battery replacement guide](lasiurus-battery-replacement-guide.md) first if the device was
in storage. Gateway outages are handled by Noctule, not the installer, per the
[gateway runbook](../operations/runbook-sensor-gateway-restart.md).
