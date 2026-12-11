---
type: concept
title: Lasiurus hardware specifications
description: Physical and electrical specifications of the Lasiurus L2 temperature sensor.
tags: [product, iot, hardware]
status: stable
verified: [{by: human:hugo.serra, at: 2026-09-08T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Lasiurus hardware specifications

The current Lasiurus sensor model is **L2**. It measures temperature and humidity inside
trailers and reports by its 12-character trailer key printed on the enclosure.

| Property | Value |
|---|---|
| Dimensions | 84 mm disc, 22 mm thick |
| Weight | 210 g including strap |
| Enclosure rating | IP67 |
| Certification | CE |
| Operating range | −40 °C to +60 °C |
| Temperature accuracy | ±0.3 °C between −20 °C and +40 °C |
| Humidity accuracy | ±5% relative humidity |
| Battery | Proprietary pack LB-18, 18 months typical life |
| Mounting | Adhesive pad or two-point strap |

## Measurement behaviour

- Sampling is one reading every **30 seconds** with the door closed and one every
  **5 minutes** with the door open. The door state comes from the built-in reed switch.
- Readings are buffered on the device when the gateway is out of range and uploaded in a
  batch on the next connection.
- The battery gauge is reported in 1% steps; the low-battery alert fires at 15%. Replacement
  is done by the customer, following the
  [battery replacement guide](lasiurus-battery-replacement-guide.md).

## What is not in the box

The L2 ships without gateway hardware; connectivity is provided by the
[Lasiurus gateway service](lasiurus-sensor-gateway.md) over the customer's existing
telematics link. Firmware versions and the over-the-air rollout rules are in the
[firmware release notes](lasiurus-firmware-release-notes.md). Mounting position and door
sensor alignment are covered in the [installation guide](lasiurus-installation-guide.md).
