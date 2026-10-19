---
type: concept
title: Mobile app skunkworks
description: Unofficial iOS route prototype built by two Routing engineers against staging data.
tags: [team-wiki, mobile, prototype]
status: draft
verified: [{by: human:paulina.witt, at: 2026-10-09T18:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Mobile app skunkworks

Two of us on Routing spent August and September building an iOS prototype for drivers. It is
not an official project; Product found out when we demoed it at the September retro.

- What it does: a read-only route list, a stop checklist and a break timer. **6,400 lines of
  Swift**, no backend of its own.
- How it reads data: the [Pipistrelle API](../products/pipistrelle-api-reference.md) with a
  Roost service token scoped to one staging account, issued per the
  [Roost API reference](../engineering/roost-api-reference.md). It holds no customer data;
  staging runs on the anonymised fixtures from
  [ADR-0010](../engineering/adr-0010-staging-anonymisation.md).
- The break timer implements the published rule, 30 minutes after 5 hours 15 minutes of
  driving, and nags at 5 h 05 m. Drivers who tried it in the hallway liked the nag more than
  the map.
- If the mobile pilot in [ADR-0017](../engineering/adr-0017-mobile-app-pilot.md) is accepted,
  we hand the code over. The ADR is still proposed, and we are not waiting for it.
- We told Security what we were doing before the demo. If they ask us to stop, we stop. If you
  are about to clone the repo and point it at a production token: do not.
