---
type: guide
title: How to connect to Burrow
description: Installing the Burrow client, enrolling a device, and fixing the common certificate error.
tags: [guide, security, access]
status: stable
verified: [{by: human:sofia.renner, at: 2026-09-14T09:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# How to connect to Burrow

Burrow replaced the VPN on 1 March 2026. What it checks and why is in
[zero-trust access](../policies/zero-trust-access-burrow.md).

1. Install the Burrow client from the managed software portal. IT installs it during onboarding on
   standard laptops.
2. Open the client and sign in with your Roost account and your hardware security key.
3. Enrol the device. The check looks at disk encryption, the endpoint agent and the OS patch level; a
   failed item is named in the message.
4. Connect. From the monorepo, `make login` does the same thing as the menu-bar app.
5. Touch the hardware key again every 12 hours to keep the session open.

## Certificate error

A certificate warning almost always means the laptop clock is wrong or the enrolment is stale. Sync the
clock to the network time source, restart the client and enrol again. If the warning stays, post the
exact message in `#it-help`; do not disable the check and do not install another client.
