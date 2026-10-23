---
type: concept
title: "file-examples — fictional enterprise document corpus"
description: "A massive, deliberately messy dump of internal documents from **NorthPeak Systems, Inc.** (fictional cold-chain monitoring SaaS, ~1,150 employees, offices in Denver / Austin / Porto / Osaka)."
tags: ["seed", "cluster", "docs", "examples", "exports"]
status: stable
sources: [{id: src-13, resource: "upload://testing_workflow_ajustado/README.md", title: "README.md"}]
generated: {by: process:rag-sdk/semantic_topic, at: 2026-10-22T14:07:52Z}
---

# file-examples — fictional enterprise document corpus

A massive, deliberately messy dump of internal documents from **NorthPeak
Systems, Inc.** (fictional cold-chain monitoring SaaS, ~1,150 employees,
offices in Denver / Austin / Porto / Osaka). Everything is invented; any
resemblance to real companies or people is coincidental. All emails use
`@northpeaksystems.example`, all phone numbers are 555-01xx.

Purpose: test data for the company-docs parser and the OKF knowledge-base
build process (`okf-base.yaml`), and above all for **clusterization** —
related documents share entities (incident IDs, lot codes, suppliers,
projects) while being scattered randomly across the tree, so grouping must
come from content, not location.

## Layout

| Area | Contents |
|---|---|
| `HR/`, `hr_legacy_2023/` | Benefits, policies (HR-###), onboarding, comp bands; superseded 2023 versions |
| `Engineering/` | RFCs, postmortems (INC-###), runbooks, architecture, QA |
| `IT-Security/`, `Finance/`, `Legal/` | SEC-/FIN- policies, budgets, contracts, retention |
| `Sales/`, `Marketing/`, `Support/` | Playbooks, pricing, campaigns, SLAs, macros |
| `Product/`, `Data/` | PRDs, release notes, OKRs, metrics, exports |
| `Operations/`, `shared_scans/`, `meeting-notes/`, `archive/`, `downloads/` | Facilities, newsletters (.html), email exports (.eml), OCR scans, multilingual notes (pt, ja) |
| `Company Drive/`, `Teams/`, `projects/`, `exports/`, `personal/`, `misc/`, `Scans/`, `Old Exports 2024/`, `notes-from-confluence/`, `QBR/` | Generated bulk, scattered "shared drive" noise |

Counts: **2,408 documents** — 139 hand-written seed docs + 2,269 generated.
Formats: md (1,131), txt (593), csv (252), json (222), yaml (201), log (3),
eml (3), html (2), tsv (1), plus empty/truncated/latin-1 edge cases.

## Ground truth for clusterization: `_ground_truth.json`

- `clusters[]` — 12 thematic clusters (C01–C12: G1 watchdog defect, TP-9
  latch, EU residency, HQ move, Kestrel migration, Porto CSAT, TP-7 battery,
  Meridian expansion, Okta follow-ups, warehouse cost, Expo Rotterdam, open
  enrollment). Each lists `files` and `near_duplicates` (mutated-number
  "Copy of" variants).
- `traps[]` — hard negatives: docs that reuse a cluster's vocabulary
  (Halden Freight, Vantor Components, eu-west-1, …) for an *unrelated*
  event. A clusterer matching on surface terms will mis-assign these.
- `confusion_pairs[]` — which cluster pairs share surface vocabulary on
  purpose.
- `noise_files`, `big_exports`, `edge_cases` (empty / truncated /
  latin-1-encoded) — robustness cases, not part of any cluster.

## Parser notes

- Skip `_generator/`, `_ground_truth.json`, and this README.
- Expect: mixed metadata (frontmatter, footers, none), mixed date formats,
  broken Confluence links, superseded/duplicate policies, OCR artifacts
  (`[illegible]`, `FrostIine`), spaces and `(1)`/`Copy of` in filenames,
  one 0-byte file, truncated notes, ~2,000-row CSVs.
- Company bible (for validating extraction): FrostLine v3.8 (2026-05-19),
  Project Kestrel = v4, Project Sable = EU residency, Project Aurora = TP-9,
  INC-2025-014 (Relay Hub G1 fw 1.8.2 watchdog, lot H-2410), INC-2026-003
  (Okta outage 82 min), HQ move weekend 2026-11-13/14, open enrollment
  2026-11-03..14, ARR $118M / NRR 114% (Q2 2026).

## Regenerating

```bash
python3 -I file-examples/_generator/generate_corpus.py --force   # same seed → same corpus
python3 -I file-examples/_generator/generate_corpus.py --seed 7 --noise 3000 --force
```

Deterministic for a fixed seed. The hand-written seed docs are NOT produced
by the generator; regenerating only rewrites the generated bulk and the
ground truth (cluster `files` lists will change; seed paths are referenced
via `seed_refs` per cluster).

_Source: README.md_[^src-13]

## Related

- [2024 02 09 frontrange plantscaping correspondence](2024-02-09-frontrange-plantscaping-correspondence.md)

[^src-13]: README.md
