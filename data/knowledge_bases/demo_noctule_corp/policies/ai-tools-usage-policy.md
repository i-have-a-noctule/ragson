---
type: concept
title: AI tools usage policy
description: Echo is approved for internal text only; customer data goes only into Tier-1 tools and AI output must be reviewed.
tags: [policy, security, ai]
status: stable
verified: [{by: human:lukas.brandt, at: 2026-09-24T11:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# AI tools usage policy

**Echo** is the only approved internal AI assistant. It is approved for internal text only:
drafting, summarising and translating Noctule documents. Customer data must not be pasted into Echo.

## Rules

- Customer data, anything Confidential or Restricted in the
  [data classification policy](data-classification-policy.md), goes only into tools on the Tier-1
  approved list: Pipistrelle, Lasiurus, Myotis, **Hearth** and Ledgerbat.
- Echo never receives customer names, trailer keys, sensor readings or support ticket bodies.
- Every AI-generated output that leaves the company is reviewed by a named employee before it is
  sent. The reviewer is accountable for the text.
- Code generated with AI assistance follows the same review rules as any other code; see the
  [secure development policy](secure-development-policy.md).
- Do not connect personal AI accounts to Noctule systems, calendars or mail.

## Prohibited uses

- Uploading contracts, price lists or the
  [confidential customer list](../customers/confidential-customer-list.md) to any external tool.
- Using Echo to make hiring, performance or disciplinary decisions.
- Sending AI output to customers without review.

## Exceptions

Tool evaluations run through the vendor review in
[approved vendors](../operations/approved-vendors.md) with sign-off from the Head of Security.
Approved exceptions are logged in the security register and expire after **90 days**.

Violations are reported like any other security concern: to `#security-alerts`. This policy is part
of the annual **SEC-101** refresher.
