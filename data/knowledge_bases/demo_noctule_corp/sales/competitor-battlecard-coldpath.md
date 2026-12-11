---
type: concept
title: Battlecard for ColdPath Systems
description: ColdPath Systems strengths, weaknesses and objection handling; strong in frozen logistics, weak on sensors and EU data residency.
tags: [sales, competitor, battlecard]
status: stable
verified: [{by: human:gabriel.osei, at: 2026-09-14T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Battlecard for ColdPath Systems

ColdPath Systems is a frozen-logistics platform from Hamburg. We meet them most often on frozen
and mixed-fleet deals in Germany and the Nordics.

## What they are good at

- Frozen operations: F1 cold-class handling is their home ground, and their reference base is
  frozen carriers.
- Pricing: list prices run about **15% below** ours on comparable plans.
- Warehouse-side features we do not have: dock scheduling and pick-face temperature zones.

## Where they are weak

- Sensors are third-party: they integrate two sensor vendors, sampling every 5 minutes at best.
  Our sensors sample every 30 seconds with the door closed.
- No EU data residency commitment in writing, and their cloud footprint is not documented per
  region.
- No cold-class enforcement in the solver: a C2 vehicle can be planned onto a frozen stop.

## Objection handling

| They say | We say |
|---|---|
| "15% cheaper" | Compare excursion costs; one rejected frozen pallet usually costs more than a year of the difference |
| "We cover frozen and chilled" | Ask for C2-to-frozen enforcement in writing; ours is in the [planner](../products/pipistrelle-route-planner.md) |
| "Our sensors are fine" | Ask for the sampling interval, and who replaces the batteries |

## Rules

- Never claim ColdPath cannot do something without checking this card first. If the card is wrong
  or stale, tell the Head of Sales instead of improvising.
- Deals against ColdPath are tagged `comp-coldpath` in Talon so this card can be updated from
  real loss reasons, not anecdotes.
