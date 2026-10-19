---
type: guide
title: Legacy VPN setup (Hollow)
description: How the Hollow VPN was configured before it was retired. For reference only.
tags: [policy, security, deprecated]
status: deprecated
verified: [{by: human:lukas.brandt, at: 2026-02-20T10:00:00Z}]
stale_after: 2026-06-30
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Legacy VPN setup (Hollow)

> Hollow was retired on 1 March 2026. Do not follow these steps. Use [Burrow](zero-trust-access-burrow.md).

Previously, employees connected to the Hollow VPN with a client installed from the IT portal, then signed in
with a password and a one-time code. Split tunnelling was enabled, so only traffic to internal ranges went
through the VPN.

The retirement removed the VPN client from all devices in February 2026. Any remaining configuration
profiles on old devices were deleted by the endpoint agent.
