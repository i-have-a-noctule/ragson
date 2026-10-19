---
type: concept
title: Pipistrelle dispatcher web app
description: The dispatcher web application, its three main screens, supported browsers and weekly release cadence.
tags: [product, routing, web]
status: stable
verified: [{by: human:noor.haddad, at: 2026-09-30T13:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Pipistrelle dispatcher web app

The dispatcher web app at `app.noctule.example` is where dispatchers plan and follow their
fleet's day. It replaces the Windows desktop planner, whose retirement dates are in the
[end-of-life schedule](pipistrelle-end-of-life-schedule.md).

## Screens

1. **Plan board** — routes per vehicle and day. Dragging a stop to another route triggers a
   re-solve of the two affected routes; the board paginates at 50 vehicles per view.
2. **Live map** — vehicle positions every 30 seconds, traffic overlay refreshed every
   10 minutes during the day shift, and stop pins coloured by time window risk.
3. **Exception queue** — time window violations, temperature excursions, and partial plans
   waiting for a dispatcher decision, sorted oldest first.

## Access and sessions

Sign-in goes through [Roost](../engineering/roost-identity-service.md) with MFA required,
as mandated by [ADR-0014](../engineering/adr-0014-roost-sso-mandate.md). Sessions last one
working day. Because vehicle positions are Restricted data, every board and map access is
logged under the [data classification policy](../policies/data-classification-policy.md).

## Browsers and releases

- Supported: the current and the previous major version of Chrome, Edge and Firefox.
  Safari is best effort.
- The app is React with TypeScript strict mode, built on the internal
  [Aerie design system](../engineering/frontend-guidelines.md).
- Releases ride the weekly [release train](../engineering/adr-0011-release-train.md) after a
  48-hour staging soak. Deploys are rolling; dispatchers see no downtime.

The underlying solver behaviour (8 second budget, 250 stops, cold classes) is identical to
the [route planner limits](pipistrelle-route-planner.md).
