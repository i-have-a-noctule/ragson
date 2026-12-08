# Testset depth presets: Quick, Balanced, Extensive

> "Three ways to ask a robot to quiz you: barely, politely, and until you cry."
> - El Barto

## Overview

**Request**: Work on Linear issue CER-97, "Improve test cases creation". The agentic mode is the most common way to create a testset. Give it prebuilt options, so the agent creates more or fewer test cases and scenarios. Names: a small option (name to choose), Balanced, Extensive.

**Created**: 2026-12-08

## What

The "Generate with an agent" screen replaces the 15 / 30 / 60 case count with three depth presets:

| Depth | Cases | Query types | Personas and styles |
|---|---|---|---|
| **Quick** | 10 | `single_hop_fact`, `exact_term`, `paraphrase`, `unanswerable` | 1 persona, 1 style |
| **Balanced** (default) | 30 | Quick + `multi_hop`, `comparative`, `abstract` | 3 personas, 2 styles (today's prompt) |
| **Extensive** | 80 | All eight types (adds `trust_trap`) | 6 personas, 5 styles |

The server owns the presets. The request sends `depth`, and the server derives the case count, the allowed query types and the persona list. The testset records its depth, and the "How it was made" tab shows it.

## Why

Today the user picks only a number. Every run uses the same scenario mix and the same personas. A first quick check costs as much per case as a deep audit. A preset gives one clear choice: a cheap smoke test, a normal comparison, or a deep testset that tells architectures apart on hard cases.

## Impact

- `POST /testsets/generations` takes `depth` instead of `case_count`. The web UI is the only client.
- The generation agent filters the query types and the personas by depth.
- The default cap `testset_generation_max_cases` goes from 60 to 80.
- `TestsetGenerationSummary` gets an optional `depth`. Old testsets read it as missing.

## Flow

```mermaid
flowchart LR
  UI[Generate screen<br/>depth cards] -->|depth| API[POST /testsets/generations]
  API --> SVC[TestsetGenerationService.start<br/>case_count = DEPTH_PROFILES depth]
  SVC --> PIPE[generate_testset]
  PIPE --> PLAN[planner prompt<br/>allowed query types only]
  PIPE --> Q[normalised_quotas<br/>supported AND allowed]
  PIPE --> W[case writer prompt<br/>personas and styles of the depth]
  SVC --> SAVE[TestsetGenerationSummary.depth]
```

## Watch out

> [!WARNING]
> Keep `unanswerable` in every depth. `normalised_quotas` always adds 10% unanswerable cases.

> [!WARNING]
> Expect fewer cases than the depth on a small knowledge base. The pipeline still caps the target at three cases per concept.

> [!WARNING]
> Update the existing server tests that send `case_count` in the same unit. Otherwise `make check` fails.
