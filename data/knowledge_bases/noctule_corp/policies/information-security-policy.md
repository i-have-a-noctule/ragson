---
type: concept
title: Information security policy
description: The core security rules for passwords, hardware keys, devices, access reviews and incident reporting at Noctule Corp.
tags: [policy, security]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Information security policy

## Passwords and keys

- All work passwords are stored in **Keystone Vault**, the approved password manager. Reusing a password
  across services is not allowed.
- **Hardware security keys** are mandatory for production access, for Roost sign-in, and for the
  billing system. Software authenticator apps are allowed for everything else.
- Passwords are not shared. Shared team secrets live in a Keystone Vault shared folder with named owners.

## Devices

- Laptops must have full disk encryption, automatic updates, and the endpoint agent installed.
- Personal devices can access Noctule Mail only through the managed mobile profile.
- A lost or stolen device must be reported within **one hour**, see [how to report a lost device](../guides/how-to-report-lost-device.md).

## Access

- Production access is granted per role, requested with a justification, and approved by the service owner.
- **Access reviews** happen every quarter. Managers confirm that each report still needs each permission.
  Unconfirmed access is removed after 10 working days.
- Access is removed on the last working day. Offboarding is handled by People with IT.

## Training

Everyone completes **SEC-101** within their first week and an annual refresher. Engineers also complete a
secure-coding module each year.

## Reporting

Suspected incidents go to `#security-alerts` or to the security hotline, extension **4411** from any
office phone. Do not investigate yourself. The [incident severity levels](../operations/incident-severity-levels.md)
define the response.

Classification of information is in the [data classification policy](data-classification-policy.md).
