---
type: guide
title: Customer onboarding playbook
description: The standard three-week implementation for a new Noctule Corp customer, week by week.
tags: [customers, onboarding, playbook]
status: stable
verified: [{by: human:malik.rahman-ortiz, at: 2026-09-14T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Customer onboarding playbook

The standard implementation takes **three weeks** from contract signature to go-live. Premium onboarding
([pricing](product-pricing-plans.md)) compresses it to two weeks with a dedicated engineer.

## Week 1: set up

- Sensors ship within **5 business days** of contract signature. Each trailer gets its sensor pair; trailer
  keys are registered in the trailer registry.
- The customer's fleet and depots are loaded into Pipistrelle using the CSV template.
- Roost single sign-on is configured if the customer uses SAML or OpenID Connect.

## Week 2: calibrate

- Sensors are installed and checked in a dry run. The check passes when every sensor reports within
  one minute of the trailer's clock.
- Temperature thresholds per product class are agreed with the customer's quality team.
- Two dispatchers complete a supervised route plan.

## Week 3: go live

- Routes run in parallel with the customer's old process for two working days.
- The customer's quality lead signs the go-live checklist.
- Myotis dashboards are switched on, and the first excursion report is generated after 24 hours.

## After go-live

The customer moves to their support tier ([support tiers and SLA](support-tiers-and-sla.md)). A 30-day
review covers adoption, sensor health and open tickets.
