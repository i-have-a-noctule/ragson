---
type: concept
title: Open source license policy
description: MIT, Apache-2.0 and BSD are allowed, AGPL is prohibited in hosted services, and Perch produces an SBOM per build.
tags: [legal, engineering, licensing]
status: stable
verified: [{by: human:tobias.ferrer-lund, at: 2026-10-01T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Open source license policy

Rules for using and publishing open source software at Noctule Corp.

## Inbound: using open source in our products

| License | Status |
|---|---|
| MIT, BSD-2, BSD-3, Apache-2.0, ISC | **Allowed** |
| MPL-2.0, LGPL | Allowed at file or library boundary, recorded in the dependency register |
| AGPL-3.0 | **Prohibited** in services and in anything linked into a hosted service |
| GPL-3.0 | Build tools only, never in shipped or hosted code |
| Repos without a license | Treated as all rights reserved, not used |

## Compliance mechanics

- Every Perch build produces a **software bill of materials (SBOM)** with license facts; the scan is
  part of the [Perch pipeline reference](../engineering/perch-pipeline-reference.md).
- A new dependency with a license outside the allowed table needs approval from Legal and the CTO
  before the first merge.
- Attribution files are kept per product and shipped with release artefacts.

## Outbound: publishing our code

- Engineering may publish samples and SDK snippets under **MIT** with Head of Engineering approval.
- Product source is not published. Documentation examples that reference internal tools such as
  **nctl** are reviewed by Legal before publication.

Questions go to `legal@noctule.example`. License questions that touch customer contracts are checked
against the [master services agreement summary](msa-summary.md).
