---
type: concept
title: Lasiurus sensor gateway
description: The Lasiurus temperature sensors, their sampling and battery rules, and the gateway service that receives their data.
tags: [product, iot, sensors]
status: stable
verified: [{by: human:tobias.ferrer-lund, at: 2026-09-18T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Lasiurus sensor gateway

Lasiurus is a battery-powered temperature and humidity sensor mounted inside each trailer.
Every sensor is identified by its **trailer key**, a 12-character code printed on the device.

## Hardware and sampling

- Samples temperature and humidity **every 30 seconds** while the trailer door is closed.
- Sampling drops to **every 5 minutes** while the door is open (door sensor is built in).
- Battery life is **18 months** under the standard profile; the battery is replaced by the
  customer, not by Noctule.
- Operating range: −40 °C to +60 °C, accuracy ±0.3 °C between −20 °C and +40 °C.
- Current stable firmware: **4.2.1**. Upgrades are pushed over the air in a canary wave of 5% of
  devices, then the rest after 48 hours with no alerts. Upgrade notes are in the
  [team wiki](../team-wiki/lasiurus-firmware-upgrade-notes.md) (unreviewed).

## The gateway service

The gateway is a Go 1.23 service owned by the Edge team. It receives readings over
MQTT, validates them against the trailer key registry, and publishes them to
[Quill](../engineering/adr-0007-quill-event-bus.md). It runs in the Halcyon Cloud region
**eu-south-1 (Madrid)**. Its operational runbook is
[restart and recovery](../operations/runbook-sensor-gateway-restart.md).

Readings are classified as **Restricted** because they can be linked to a vehicle's
location. See the [data classification policy](../policies/data-classification-policy.md).

## Alerting

A sensor reading above the customer's threshold for more than 10 minutes raises a
"temperature excursion" alert. Excursions are recorded in
[Myotis analytics](myotis-analytics.md) for compliance reports.
