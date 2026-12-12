---
type: concept
title: ADR-0017 — Driver mobile app pilot
description: Proposal for a six-month pilot of a read-only driver mobile app, not yet accepted.
tags: [engineering, adr, mobile]
status: draft
verified: [{by: human:paulina.witt, at: 2026-10-05T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# ADR-0017 — Driver mobile app pilot

- **Status:** proposed, 2 October 2026 — not yet accepted.
- **Deciders:** Paulina Witt (Routing lead); awaiting the engineering leadership group.

## Context

Drivers today receive printed manifests or read the dispatcher's plan over the phone. Two Routing
engineers built an iOS prototype that renders a plan and its stop list offline; it is described in
the [team wiki](../team-wiki/mobile-app-skunkworks.md). Dispatchers report that roughly 1 in 6
customer support calls about a route start with "the driver had an old manifest".

## Proposal

Run a **6-month pilot**: a read-only app that shows the driver's plan, stop order, time windows
and cold class. No driver edits, no signature capture, no navigation in the pilot. Scope:

- 10 vehicles across 2 volunteer customers, iOS only.
- Plans are cached on the device at shift start; updates arrive as push notifications.
- Budget: €40,000, mostly contract iOS review and device costs.
- A decision gate at month 3: continue only if fewer than 5% of pilot stops are served from a
  stale manifest.

## Alternatives considered

- **Do nothing; dispatchers call drivers.** Cheap, but the support-call volume stays.
- **Third-party driver apps.** Rejected for the pilot: none understands cold classes, and
  integrating them costs more than the pilot budget.

## Consequences if accepted

- Routing and Edge each contribute roughly half a person for the pilot; the work is tracked
  outside the release train until it reaches production.
- The app reads plans through the same authenticated API as the planner web app; no new customer
  commitment is made before the month-3 gate.
- This ADR stays in draft until the engineering leadership group accepts or rejects it; it is not
  on the [product roadmap](../products/product-roadmap-overview.md) yet.
