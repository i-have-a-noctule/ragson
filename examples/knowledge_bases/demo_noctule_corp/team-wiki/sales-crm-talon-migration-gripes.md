---
type: concept
title: Sales CRM Talon migration gripes
description: Unvarnished Sales team notes on problems with the August 2026 migration to the Talon CRM.
tags: [team-wiki, sales, crm]
status: draft
verified: [{by: human:gabriel.osei, at: 2026-09-03T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Sales CRM Talon migration gripes

We moved to Talon in the last week of August 2026. Six weeks in, the honest list. This page is
a gripe list, not a status report, and it disagrees with the cheerful rollout notes on purpose.

- Duplicates: the import created **3,100 duplicate contacts**, mostly accounts that existed in
  both the Valencia and Rotterdam books. The marketing sync is still minting new duplicates
  roughly weekly until it is fixed.
- Stage mapping was lost for **27 deals** that sat in Pilot; they arrived as Qualified, so the
  Q4 forecast started out too optimistic against the
  [stage definitions](../sales/sales-playbook-overview.md). We rebuilt the Pilot list by hand
  from signed pilot agreements.
- The discount field does not keep the approval trail, so reps pass screenshots of the
  [discount approval matrix](../sales/discount-approval-matrix.md) around chat instead, which
  is exactly what Talon was supposed to fix.
- The Monday [forecast call](../sales/sales-tools-talon-crm.md) now spends 30 minutes
  reconciling two dashboards before anyone talks about an actual deal.
- What works: the invoicing feed from Talon to Ledgerbat is clean, and Finance has stopped
  emailing us about missing references, per the
  [financial systems list](../finance/financial-systems-list.md).
- Ask: Finance Systems to run a dedupe script by mid-October and to map the Pilot stage
  properly before the Q4 Nightfall planning week.
