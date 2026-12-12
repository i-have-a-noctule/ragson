# Ragson v1 To-do: a smaller MCP server and custom evaluators

> "Sixty-six tools, and the agent still asks which one builds an index. Custom evaluators: because the judge was not opinionated enough."
> - El Barto

## Overview

**Request**: Plan the To-do issues of the Linear project "Ragson v1": CER-121 (simplify the MCP server) and CER-120 (custom evaluators).

**Created**: 2026-12-11

## What

**CER-121, a smaller MCP server.** The MCP server in `apps/agent-interface` goes from 66 tools to 20. Tools that do the same work merge into one tool with a `kind` or `action` parameter. Provider and store administration leaves the MCP server; the console does it. One `delete` tool replaces six delete tools. The server adopts two features of the MCP 2026-07-28 revision, which FastMCP 4.2.7 already supports:

- **Tasks.** The long jobs (index build, testset generation, experiment, re-score) run as MCP tasks for clients that support them. Other clients get the job id at once and read it with `get_job`.
- **Skills.** Four skills hold the main workflows of the app: `compare-configurations`, `build-knowledge-base`, `make-testset` and `read-experiment-result`. They replace the `compare_rag_configurations` prompt and the `ragson://status` resource.

**CER-120, custom evaluators.** A user writes an evaluator: an instruction with `{{placeholders}}` for the case data, a pass criterion and a fail criterion. The decision model scores each answer with one call per evaluator. The score is the probability of pass, in `[0, 1]`. Four built-in evaluators ship as examples. The editor can try an evaluator on built-in sample answers or on a real answer of a saved experiment before save. An experiment picks 0 to 8 evaluators for all contenders, and Re-score can change them.

## Why

- **CER-121.** Too many tools, and tools that overlap, distract an agent and fill its context. Most tools served administration, not the comparison that is the purpose of the product.
- **CER-120.** The four judge criteria are fixed. A team often needs its own rule ("answers in Spanish", "names the policy number"). Without custom evaluators, the user can not compare contenders on that rule.

## Impact

- **SDK** (`rag_sdk.evaluation`): a new `CustomEvaluator` component, namespaced metric keys `custom:<evaluator_id>`, and the case category in `EvaluationCase`.
- **Server**: a new `saved_evaluators` table, a `/evaluators` router, evaluator copies on each experiment, and an optional body on `POST /experiments/{id}/rescore`.
- **Web**: an Evaluators tab in the Prompts section, an evaluator picker in New experiment and in a new Re-score drawer, and a Custom group in the Scoreboard.
- **MCP**: 20 tools, the tasks extension, 4 skills, and no provider or store tools.

## Flow

```mermaid
flowchart LR
  E[Evaluators tab] -->|save| L[(saved_evaluators)]
  L -->|pick 0..8| X[New experiment]
  X -->|full copy| EXP[(Experiment.evaluators)]
  EXP --> R[Run each answer]
  R --> J[Judge: 1 decision call]
  R --> C[Custom: 1 decision call per evaluator]
  C --> S["Scorecard keys custom:&lt;id&gt;"]
  S --> UI[Scoreboard Custom group, Questions drawer]
  EXP -->|Re-score drawer| R
```

```text
MCP tools today: 66                 MCP tools after: 20
Providers 12  Infrastructure 9  ─►  (console only)
Experiments 11 ───────────────────► create_experiment, get_experiment, get_experiment_case, compare, rescore_experiment
Knowledge bases 11 + Indexes 6 ───► get_knowledge_base, upload_documents, finish_draft, read_knowledge_base_file, preview_chunking, build_index
Testsets 11 ──────────────────────► get_testset, create_testset, edit_testset
Status 2 + Catalog 3 + Query 1 ───► get_status, get_catalog, ask_question
(new) ────────────────────────────► delete, get_job, save_evaluator
```

## Watch out

> [!WARNING]
> Update the tests that name removed MCP tools in the same unit that removes them. This plan lists no test work, and `make check` fails until those tests use the new names.

> [!WARNING]
> Never add a custom key to the closed metric literals. Stored experiments validate their keys against them, so a renamed literal makes an old experiment unreadable.

> [!WARNING]
> Run `pnpm generate:api` after each server unit that changes a wire shape. The pre-push hook fails when `schema.gen.ts` is stale.
