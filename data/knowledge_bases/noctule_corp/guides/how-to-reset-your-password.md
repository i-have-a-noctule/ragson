---
type: guide
title: How to reset your password
description: Roost self-service password reset, MFA re-enrolment and what to do when a hardware key is lost.
tags: [guide, security, accounts]
status: stable
verified: [{by: human:sofia.renner, at: 2026-09-08T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# How to reset your password

Password rules are in the [password and MFA policy](../policies/password-and-mfa-policy.md): 16
characters or more, stored in Keystone Vault, never reused across services.

1. On the Roost sign-in page, choose **Forgot password**.
2. Approve the prompt on your authenticator app. Without MFA, a reset is not possible.
3. Set the new password (16+ characters) and paste it into your Keystone Vault entry the same day.
4. Sign in again. Sessions older than 12 hours on other devices are closed automatically.

## If you cannot approve the MFA prompt

- Lost or replaced phone: open a ticket in `#it-help`. Security verifies you on a video call and resets
  your enrolment; you re-register the authenticator the same day.
- Lost hardware key: this counts as a lost device. Follow
  [how to report a lost or stolen device](how-to-report-lost-device.md) within one hour. A replacement
  key is issued the next working day.
- Five failed attempts lock the account for 15 minutes. Wait, then try again; do not open a ticket for
  a lock that has already cleared.
