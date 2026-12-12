---
type: guide
title: How to report a phishing email
description: How to report a suspicious email with the report button, and what to do if credentials were entered.
tags: [guide, security]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-10-06T09:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# How to report a phishing email

Noctule Mail has a **Report phishing** button in the message menu. It forwards the message with its full
headers to security@noctule.example. Use the button instead of deleting the message; the headers are
what Security needs.

1. Do not click links, open attachments, scan QR codes or reply. This includes "unsubscribe" links.
2. Click **Report phishing** in the message menu. The message stays in your inbox; leave it there until
   Security confirms it has what it needs.
3. If you already clicked a link or entered credentials, do not wait for a reply: report the message,
   then call the security hotline on extension **4411** or write in `#security-alerts`.
4. If credentials were entered, change the password in Keystone Vault and re-enrol your MFA factor
   within **one hour**. The password and key rules are in the
   [information security policy](../policies/information-security-policy.md).
5. If the message appears to come from a colleague or a known supplier, report it anyway. Spoofed
   supplier invoices are the most common case.

## What happens next

Security triages reports within one working day. Reports that mention entered credentials are treated
as suspected incidents and graded with the
[incident severity levels](../operations/incident-severity-levels.md). Do not forward the message to
colleagues to warn them yourself; Security sends the warning, using the headers from your report. The
simulated phishing emails sent during the annual security refresher are reported the same way. There is
no reward for reporting, and no penalty for reporting an email that turns out to be harmless.
