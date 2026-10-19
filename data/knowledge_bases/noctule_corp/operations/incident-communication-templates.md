---
type: guide
title: Incident communication templates
description: Deadlines and fill-in templates for Ember status updates and customer emails during incidents.
tags: [operations, incidents, communication]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-25T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Incident communication templates

## Deadlines

| Channel | SEV-1 | SEV-2 |
|---|---|---|
| Ember (public status page) | First update within **15 minutes** | Within 60 minutes |
| Customer email | Within **30 minutes** of declaration | Only if a customer reports it |
| Internal note in `#incidents` | Immediately | Immediately |

The 30-minute customer email is the same deadline as in the
[incident response process](incident-response-process.md). The Ember update is faster on purpose:
customers check the status page before they open a ticket.

## Ember templates

- Investigating: "We are investigating \<symptom\> for some accounts. Started at \<time\> CET. Next
  update by \<time\> CET."
- Identified: "We have identified the cause of \<symptom\>. A fix is in progress. Next update by
  \<time\> CET."
- Resolved: "The issue affecting \<symptom\> began at \<time\> CET and was resolved at \<time\> CET."

## Customer email template

Subject: "\<Symptom\>, service disruption on \<date\>". The body states in order: what happened in one
sentence, what we did, what the customer should do (usually nothing), and when the next update comes.
Name Noctule services, never individual employees. Send to the account's technical contact and the
account owner. Customer Success owns the send; the
[escalation matrix](../customers/customer-escalation-matrix.md) defines who takes over when a Platinum
account replies.

## Rules

- All times in the templates are CET. No template promises a fix time.
- The word "outage" is reserved for confirmed SEV-1 incidents.
- Update cadence follows the [severity table](incident-severity-levels.md); publishing mechanics are in
  [how to publish a status update](../guides/how-to-publish-a-status-update.md).
