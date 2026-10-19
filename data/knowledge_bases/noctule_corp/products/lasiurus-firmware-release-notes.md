---
type: concept
title: Lasiurus firmware release notes
description: Version history of Lasiurus sensor firmware and the over-the-air rollout rules.
tags: [product, iot, firmware]
status: stable
verified: [{by: human:hugo.serra, at: 2026-09-25T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Lasiurus firmware release notes

The current stable Lasiurus firmware is **4.2.1**, released 8 September 2026.

| Version | Released | Highlights |
|---|---|---|
| 4.2.1 | 8 September 2026 | Deduplicates excursion alerts raised during buffer flushes; cuts uplink retries on weak gateway signal by about 30% |
| 4.2.0 | 15 June 2026 | Signed firmware images; door-open sampling profile lowered to one reading per 5 minutes |
| 4.1.4 | 24 February 2026 | Fixes clock drift of up to 4 seconds per day that shifted reading timestamps |
| 4.1.0 | 11 November 2025 | First 4.1 release; battery gauge reporting in 1% steps |

## Rollout rules

- Upgrades go over the air in a canary wave of **5% of devices**, then to the rest after
  **48 hours** with no alerts from the canary group.
- A device that misses three consecutive uploads during an upgrade rolls back to the previous
  image automatically.
- Upgrades only apply while the trailer reports a parked state, so a rolling fleet upgrades
  over several days.

## Cadence

One maintenance release per quarter, planned with the Edge team's roadmap. Security fixes
ship outside the cadence with the same canary rules. The draft plan for the release after
4.2.1 is in the [firmware upgrade notes](../team-wiki/lasiurus-firmware-upgrade-notes.md)
(unreviewed). Device-side behaviour these releases depend on is described in the
[Lasiurus sensor gateway](lasiurus-sensor-gateway.md) page, and gateway-side effects are in
the [restart runbook](../operations/runbook-sensor-gateway-restart.md).
