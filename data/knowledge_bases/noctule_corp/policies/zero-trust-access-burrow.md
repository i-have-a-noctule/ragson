---
type: concept
title: Zero-trust access (Burrow)
description: The Burrow remote access gateway that replaced the VPN for all production and internal systems on 1 March 2026.
tags: [policy, security, access]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Zero-trust access (Burrow)

Since **1 March 2026**, Burrow is the only way to reach internal and production systems from outside an
office. The old VPN, Hollow, was retired on the same day; see the [legacy setup](legacy-vpn-hollow-setup.md)
for history only.

## How it works

- Each request is checked against the device's health (disk encryption, agent version, OS patch level)
  and the user's Roost identity, every time. There is no "trusted network".
- A device that fails the health check is blocked with a message that says which check failed.
- Production systems are reachable only for users with a hardware security key registered in Roost.

## Using Burrow

Run `make login` in the monorepo, or open the Burrow app from the menu bar. The app asks for a hardware
key touch every 12 hours. Set-up is in the [onboarding equipment guide](../people/onboarding-equipment-and-accounts.md).

## Problems

If Burrow blocks you, check the message first. If the device check fails, update the device. If the
message says your identity is not allowed, contact IT through `#it-help`. Do not try to connect through
any other route.
