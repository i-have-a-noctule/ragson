---
type: concept
title: Data retention policy
description: How long each category of Noctule Corp data is kept, and when it is deleted.
tags: [policy, data, retention]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-22T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Data retention policy

| Data | Kept for | Then |
|---|---|---|
| Raw sensor readings (Cavern) | 400 days | Deleted |
| Hourly sensor aggregates | 7 years | Deleted after 7 years |
| Route records (aggregate form) | 7 years | Deleted |
| Individual driver identifiers in routes | 90 days, then pseudonymised | Pseudonymised, not deleted |
| Customer account data | Term of contract plus 30 days after offboarding | Deleted |
| Backups | 35 days | Overwritten |
| Application logs | 30 days | Deleted |
| Traces (Beacon) | 14 days | Deleted |
| Employee records | 10 years after the end of employment | Deleted |
| Recruitment records for unsuccessful candidates | 12 months | Deleted |
| Expense receipts | 7 years (tax law) | Deleted |

## Customer offboarding

After a customer leaves, personal data is deleted **30 days** after the contract ends, except where the
law requires it to be kept. Aggregates remain available to the customer for 90 days after offboarding.
Requests to delete data earlier are handled under the [GDPR data subject request process](gdpr-data-subject-requests.md).

Restricted data classes are defined in the [data classification policy](data-classification-policy.md).
