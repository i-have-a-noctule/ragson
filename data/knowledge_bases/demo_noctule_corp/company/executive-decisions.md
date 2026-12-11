---
type: concept
title: Executive decision log
description: Cross-department decisions from the Wednesday exec meeting are logged within 2 business days and kept for 7 years.
tags: [company, governance]
status: stable
verified: [{by: human:chloe.marchetti, at: 2026-09-11T12:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Executive decision log

Decisions taken in the Wednesday exec meeting are written to the executive decision log
within **2 business days**. The [VP People](leadership-team.md) keeps the log; the
[CFO](leadership-team.md) reviews it monthly.

## What gets logged

- Decisions with cross-department impact: budget, hiring freezes, roadmap priorities.
- Decisions that change a policy document or an
  [architecture decision record](../engineering/engineering-overview.md).
- Anything the CEO or a VP asks to have logged.

Not logged: status updates without a decision, personnel matters, and anything Legal has
marked privileged.

## Entry format

| Field | Example |
|---|---|
| ID | EX-2026-041 |
| Date | 2026-09-30 |
| Decision | Myotis add-on discount ceiling set at 15% |
| Owner | Gabriel Osei |
| Follow-up | Update the [discount approval matrix](../sales/discount-approval-matrix.md) before 15 October |

Entries are numbered sequentially per calendar year. IDs are never reused.

## Where and how long

The log is linked from the #exec-notes channel. Retention is **7 years**, in line with the
[records management policy](../policies/records-management-policy.md). Any employee may read
the log; confidential entries are marked and summarised instead of copied.
