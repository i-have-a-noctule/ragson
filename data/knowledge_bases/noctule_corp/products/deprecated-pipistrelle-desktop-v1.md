---
type: concept
title: Pipistrelle desktop v1
description: Reference notes on the retired Windows desktop planner v1, which reached end of life on 31 December 2026.
tags: [product, routing, legacy]
status: deprecated
verified: [{by: human:paulina.witt, at: 2026-08-15T10:00:00Z}]
stale_after: 2026-06-30
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

> Superseded on 30 June 2026 by [Pipistrelle end-of-life schedule](pipistrelle-end-of-life-schedule.md).
# Pipistrelle desktop v1

Pipistrelle desktop v1 is the Windows planner sold between 2016 and 2024. The last release is
v1.9.4, from March 2025. The product is retired; these notes are kept for support reference.

## Behaviour of v1

- Runs on Windows 7 SP1 or later and needs .NET Framework 3.5.
- Solves locally on the workstation: up to **30 seconds** per solve and **120 stops** per
  route. There is no `partial` status; the solver returns the best route found when the time
  runs out.
- Traffic packs are downloaded manually and are refreshed at most every **30 days**. There is
  no live traffic.
- No temperature-compliance checking. Cold classes and frozen stop rules were introduced with
  the web app, so v1 plans can violate them.
- Plans are stored in a local `plans.db` file in the user profile. The export menu writes CSV;
  there is no API.
- Licences are checked against the activation server on launch. The server stays up until
  **31 January 2027**, after which the app no longer opens.

## Known issues in v1.9.4

- On Windows 10 22H2 the map tiles render blank after resume from sleep; resizing the window
  redraws them.
- Route printouts omit stop notes longer than 120 characters.

## Support position

Tickets about v1 are answered with a pointer to this page and to the
[dispatcher web app](pipistrelle-dispatcher-web-app.md) documentation. Current solver
behaviour is described in the [route planner](pipistrelle-route-planner.md) page.
