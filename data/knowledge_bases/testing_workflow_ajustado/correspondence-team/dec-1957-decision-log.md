---
type: guide
title: "DEC-1957 — decision log"
description: "Date: 2026-03-10 Owner: Petra Novak Program: Relay Hub G1"
tags: ["decision", "dec", "health", "hubs", "incentive"]
status: stable
sources: [{id: src-23, resource: "upload://testing_workflow_ajustado/dec-1957-g1-to_20260221.md", title: "dec-1957-g1-to_20260221.md"}]
generated: {by: process:rag-sdk/semantic_topic, at: 2026-10-22T14:07:52Z}
---

# DEC-1957 — decision log

Date: 2026-03-10
Owner: Petra Novak
Program: Relay Hub G1

## Context

Firmware 1.8.3 backs the watchdog timeout out from 8 s to 45 s and writes a pre-reset health snapshot to flash for later triage.

## Options considered

1. G1-to-G2 migration incentive: 30 percent off G2 hubs ordered before 2026-12-31.
2. Defer to the next planning cycle
3. add fw health-snapshot parsing to triage tooling as an interim step

## Decision

G1-to-G2 migration incentive: 30 percent off G2 hubs ordered before 2026-12-31.

## Consequences

Field data shows the watchdog misfire on G1 boards from lot H-2410 peaks at ambient temperatures above 38 C, which matches the Meridian Denver dock profile.

_Source: dec-1957-g1-to_20260221.md_[^src-23]

## Related

- [Weekly status — David Okafor](weekly-status-david-okafor.md)

[^src-23]: dec-1957-g1-to_20260221.md
