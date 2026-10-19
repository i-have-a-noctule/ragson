---
type: concept
title: Ember status page
description: The public status page at status.noctule.example, its components, 90-day history and subscription options.
tags: [operations, status-page, ember]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-09-28T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Ember status page

Ember is the public status page at **status.noctule.example**. It is the first place customers are
pointed to during an incident and the only approved public statement of Noctule service health.

## Components

| Component | Covers |
|---|---|
| Route planning API | Plan creation and retrieval for Pipistrelle |
| Dispatcher web app | The browser application dispatchers use |
| Sensor ingestion | Lasiurus gateway reading intake in eu-south-1 |
| Myotis analytics | Dashboards, reports and audit packs |
| Sign-in | Roost-issued tokens for customer accounts |

Components show operational, degraded performance, partial outage or major outage. There is no
maintenance component; planned work goes into the in-app notice banner instead.

## Rules

- Only the on-call engineer posts updates; the mechanics are in
  [how to publish a status update](../guides/how-to-publish-a-status-update.md).
- The first SEV-1 update goes out within 15 minutes, using the
  [communication templates](incident-communication-templates.md).
- Incident history is kept for **90 days**, then removed. Per-component availability for the same 90-day
  window is computed from the same probe data as the [SLO dashboards](../engineering/observability-and-slos.md).

## Subscriptions

Customers can subscribe by email, RSS or webhook. The webhook payload carries the component, the new
status and an incident id. Ember runs on infrastructure outside eu-south-1, so the page stays up when
Madrid does not; that separation was made permanent after the
[July 2026 network event](postmortem-2026-07-08-madrid-network-event.md).
