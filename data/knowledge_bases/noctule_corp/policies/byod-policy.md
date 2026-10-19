---
type: concept
title: BYOD policy
description: Personal phones are allowed for chat only; mail needs MDM enrolment and a wipe removes the work container only.
tags: [policy, security, devices]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-28T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# BYOD policy

Noctule Corp allows limited use of personal devices for work. The short version: chat yes,
everything else managed.

## What personal devices may do

- Chat and calendar on personal phones through the mobile apps, after accepting this policy in Nest.
- Reading Noctule Mail on a personal phone requires **MDM enrolment**: a managed profile that keeps
  work data in a separate container.

## What personal devices may not do

- Production access, customer data exports, or anything classified Restricted in the
  [data classification policy](data-classification-policy.md). These need a managed laptop.
- Local copies of work files outside the managed container.
- Jailbroken or rooted devices on any Noctule system.

## Wipe and offboarding

- A wipe removes the **work container only**. Photos, messages and personal apps are untouched.
- A wipe is triggered on the offboarding day, on the report of a lost device, or after **30 days**
  without a successful device check-in.
- Enrolment is removed automatically when the Roost account is disabled. Dormant accounts are caught
  by the [access review policy](access-review-policy.md).

## Costs

No allowance is paid for personal devices used for chat. The home office allowance covers neither
phones nor personal laptops; equipment requests go through
[how to request hardware](../guides/how-to-request-hardware.md).
