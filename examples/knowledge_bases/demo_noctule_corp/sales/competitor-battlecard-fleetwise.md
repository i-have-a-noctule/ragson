---
type: concept
title: Battlecard for FleetWise Routing
description: FleetWise Routing strengths, weaknesses and objection handling; a cheaper generic router with no temperature compliance.
tags: [sales, competitor, battlecard]
status: stable
verified: [{by: human:gabriel.osei, at: 2026-09-14T09:30:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Battlecard for FleetWise Routing

FleetWise Routing is a generic route optimisation tool for van and truck fleets of any kind. It
shows up early, competes on price, and wins deals where the buyer only compares monthly fees.

## What they are good at

- Price: entry plans start well below our Seed plan (€290 per month).
- Simple setup: a fleet can be planned the same afternoon, without sensors or onboarding.
- Brand recognition among general hauliers outside the cold chain.

## Where they are weak

- No temperature compliance at all: no sensor line, no excursion alerts, and nothing to show an
  auditor.
- Generic routing: no cold-class enforcement, and EU driver break rules only as far as the user
  configures them by hand.
- No analytics layer; there is nothing comparable to Myotis for audits or route compliance
  reports.

## Objection handling

| They say | We say |
|---|---|
| "Half your price" | For planning only. Ask what one excursion with a rejected load costs per year |
| "We can add sensors later" | Ask which ones, at what sampling rate, and who signs the audit report |
| "Setup is faster" | Our [pilot](../customers/trial-and-pilot-process.md) runs 30 days on real routes, with success criteria in writing |

## Rules

- If the deal is price-only and the fleet has no compliance requirement, qualify out early and
  record `loss-price` in Talon.
- Discounting to match FleetWise is not allowed; the bands in the
  [approval matrix](discount-approval-matrix.md) apply regardless of the competitor's price.
