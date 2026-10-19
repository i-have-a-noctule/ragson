---
type: concept
title: Finance close automation ideas
description: Finance Systems ideas to automate the Ledgerbat to Wren reconciliation during month-end close.
tags: [team-wiki, finance, automation]
status: draft
verified: [{by: human:sofia.renner, at: 2026-09-19T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Finance close automation ideas

Ideas from Finance Systems, September 2026. This is a proposal page; nothing is approved and
the [month-end close](../finance/month-end-close.md) procedure is unchanged.

- Month-end close takes **4 business days**. About **1.5 days** of that is matching Ledgerbat
  invoices against Wren expense reports and the Talon feed, by hand, across three tabs.
- September dry run: an automatic match on invoice reference plus amount cleared **98% of
  1,240 invoices**. The remaining 24 had rounding differences above €5 or missing references,
  which is exactly the set a human should look at.
- Proposal: a nightly matcher that flags any variance above **€5**, plus a Weft job writing
  the results into a reconciliation mart. Insights says the mart is about a day of work; the
  existing marts are listed in [analytics datasets](../engineering/analytics-datasets.md).
- Step zero, before any automation: the Lisbon ledger still lives in a spreadsheet next to
  Wren, even though the [financial systems list](../finance/financial-systems-list.md) bans
  shadow spreadsheets. Moving it is a week of data entry and no budget.
- Open question: who owns the matcher afterwards, Finance Systems or Insights. Our vote is
  Finance Systems, because the matching rules are accounting rules, not analysis.
- We will pitch this with the September numbers at the Nightfall budget round, together with
  the [budget approval process](../finance/budget-approval-process.md) owners.
