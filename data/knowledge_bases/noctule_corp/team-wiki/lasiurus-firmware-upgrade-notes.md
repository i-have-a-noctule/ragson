---
type: concept
title: Lasiurus firmware upgrade notes
description: Draft notes from the Edge team on the next Lasiurus firmware upgrade and its rollout plan.
tags: [team-wiki, iot, firmware]
status: draft
verified: [{by: machine:wiki-linter, at: 2026-10-02T06:00:00Z}]
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Lasiurus firmware upgrade notes

Draft for the next firmware after 4.2.1.

- Target version: **4.2.2**, planned for November 2026. It reduces the battery drain while the door is open.
- Rollout: canary of 5% of devices, then the rest after 48 hours. Same as the 4.2.1 rollout.
- Rollback: devices keep a backup of 4.2.1 and roll back automatically if they miss three uploads in a row.
- Open question: whether the 30-second sampling can be relaxed to 45 seconds for Growth customers. Not decided.

Do not quote these numbers to customers until the release is approved. The official version is in the
[Lasiurus product page](../products/lasiurus-sensor-gateway.md).
