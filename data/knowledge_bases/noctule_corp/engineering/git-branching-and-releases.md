---
type: guide
title: Git branching and releases
description: Trunk-based development, the every-other-Tuesday release train, and the hotfix process.
tags: [engineering, releases]
status: stable
verified: [{by: human:ines.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Git branching and releases

Noctule Corp uses trunk-based development. Work happens on short-lived branches named
`feat/<ticket>-<summary>` or `fix/<ticket>-<summary>`, and branches are merged to `main` within
three working days. Branches older than that need a note in the daily standup.

## The release train

- Releases ship every **second Tuesday at 14:00 CET**. The train leaves `main` as a release
  candidate on the Friday before, after the staging soak.
- Staging soaks for **48 hours**. The release manager on rotation signs off in the release
  channel.
- Anything not merged by the Friday cut-off waits for the next train.

## Hotfixes

A hotfix can ship on any day, outside the train, with approval from the release manager
**and** the owning team lead. Hotfix branches start from the latest production tag, named
`hotfix/<ticket>`. They need one approval from the owning team plus the release manager's
sign-off, and must be merged back to `main` the same day.

During a [change freeze](../operations/change-freeze-calendar.md), only SEV-1 hotfixes ship.

## Versioning

Services use calendar versions: `YYYY.MM.patch`. The release train of 10 February 2026, for
example, was tagged `2026.02.10`. Release notes are written by the release manager and posted in the release channel.
