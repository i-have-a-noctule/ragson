---
type: concept
title: Insights warehouse cost notes
description: Insights team debate on Cavern storage growth, raw reading retention and the columnar storage fix.
tags: [team-wiki, analytics, cost]
status: draft
verified: [{by: human:marta.kowalczyk, at: 2026-09-24T15:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Insights warehouse cost notes

Working notes from Insights, September 2026. Not reviewed and not a policy change.

- The Cavern storage line on the Halcyon invoice is up **30% since April**: €11,200 in April
  against €14,600 in September. Most of the growth is `readings_raw`, which scales with the
  sensor fleet; the table layouts are in the
  [data dictionary](../products/myotis-data-dictionary.md).
- The debate: cutting raw retention from **400 days to 300** would shrink `readings_raw` by
  roughly a quarter. Customer Success pushed back, because food safety auditors do ask for
  12 months of raw readings and 400 days is what the
  [product page](../products/myotis-analytics.md) promises. Nothing decided; we parked it for
  the Nightfall budget round.
- The real fix is probably [columnar storage](../engineering/adr-0015-cavern-columnar-storage.md),
  which the warehouse estimate puts at 35% cheaper. If that lands on schedule, the retention
  debate is moot for another year.
- Two August backfills double-counted storage because Weft reruns wrote into the same
  partition twice. We cleaned up 4.1 TB by hand. The rerun flag is now documented in the
  [loader lag runbook](../operations/runbook-cavern-loader-lag.md).
- Rough numbers for ourselves: Cavern costs about €89 per customer per month on average, with
  Enterprise accounts above 800 trailers far above that. Do not quote either figure.
