---
type: concept
title: Night Watch handover notes
description: Informal handover notes from the on-call rotation, including recurring alerts and quick fixes.
tags: [team-wiki, on-call]
status: draft
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Night Watch handover notes

Notes from the Night Watch handover on Mondays. Not reviewed.

- The `gateway-lag-warning` alert fires most nights between 02:00 and 03:00 CET. It is normally harmless
  because sensors upload their buffers after the morning door events. Only page if it stays for more than
  20 minutes.
- For SEV-1s, skip the bridge and start with `nctl incident declare` directly. The bridge is for the
  people who join later.
- Night shifts pay the stipend on the first payroll after the shift; it is not paid with overtime. (Check
  this with People before relying on it.)
- The Platinum customers' phone line rings in the on-call phone, not the team phone. Forward it before
  boarding a flight.
