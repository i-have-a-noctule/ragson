# Implementation Tasks

## Task Breakdown

### 1. SDK contracts (`06-implementation/01-sdk-contracts`)
- [x] Add `ToolChoice` + `CompletionRequest.tool_choice`; send it from `LiteLLMLanguageModel._complete`; add it to the generation trace metadata
- [x] Add `rag_sdk/core/progress.py` (`ProgressUpdate`, `ProgressListener`, `ignore_progress`)
- [x] `BundleComposer.compose(request, *, progress=ignore_progress)` → `_compose(request, progress)`; update all three composers
- [x] `IngestionPipeline.ingest(request, *, progress=ignore_progress)`: per-concept chunking progress, batched embed+upsert (`IngestionConfig.embed_batch_size`), linking step
- [x] Add the `ConceptPlanner` port (`authoring/planning.py`) + schemas; refactor `AgenticComposer` to use it; delete the JSON-array path and SDK authoring prompts
- [x] Add `FakeConceptPlanner` to `rag_sdk/testing/authoring.py`; update the SDK tests

### 2. Pydantic AI adapter (`02-pydantic-ai-adapter`)
- [x] `uv add` the `pydantic-ai` extra (pinned) to rag-sdk and `all`; add pydantic-ai-slim to rag-server
- [x] `rag_sdk/integrations/pydantic_ai/language_model_adapter.py` (`LanguageModelAgentModel`) + `messages.py` (mapping)
- [x] `.importlinter`: forbid `pydantic_ai` in the families, `rag_server.api` and `rag_server.application`
- [x] Tests: message mapping, tool calls, `tool_choice` required, usage summing, auth error propagation

### 3. Agents layer (`03-agents-layer`)
- [x] Create `rag_server/agents/__init__.py` and add the `agents` layer to `server-layers` in `.importlinter`
- [x] Add `agent_request_limit`, `agent_output_retries` and the dataset generation settings to `config.py`
- [x] AGENTS.md: agents section (location, anatomy, model rule, progress-listener exception)

### 4. Bundle-authoring agent (`04-bundle-authoring-agent`)
- [x] `rag_server/agents/bundle_authoring/` (`planner.py`, `agents.py`, `prompts.py`)
- [x] Wire `AgentConceptPlanner` in `knowledge_base_drafts/factory.py`
- [x] Organiser availability: agentic is unavailable when the resolved model reports no tool calling
- [x] Tests: planner with scripted tool-call output; the existing agentic draft test passes

### 5. Dataset-generation agent (`05-dataset-generation-agent`)
- [x] `schemas.py`, `profiling.py`, `sampling.py`, `evidence.py`, `prompts.py`, `tools.py`, `agents.py`, `pipeline.py`
- [x] Quota normalisation (sum, ≥10% unanswerable, unsupported types removed) + top-up rounds
- [x] Tests: profile, quota normalisation, sampling determinism, evidence check, pipeline with a scripted fake model

### 6. Dataset-generation job + persistence (`06-dataset-generation-job`)
- [x] `DatasetSource` + `"generated"`, `DatasetGenerationSummary`, the `generation` column (SQL + Mongo)
- [x] SQL migration: CHECK constraint (Postgres drop/add, SQLite 12-step rebuild) + add the `generation` column
- [x] `tool_calling_support` in `model_listing.py`
- [x] `application/dataset_generation/` (schemas, errors, service); extend `JobRegistry`; `DatasetService.create_generated`
- [x] API endpoints + error mapping + composition getter/state
- [x] Tests: migration on an old SQLite file, job happy path, tool-less model 422, unknown KB 404

### 7. Dataset import + single KB, server (`07-dataset-import-single-kb`)
- [x] `infrastructure/datasets/uploaded_files.py`: `parse_uploaded_dataset` for CSV/JSON
- [x] `POST /datasets/import-file` + `dataset_upload_max_bytes`
- [x] Tests: comma/semicolon/tab, BOM, quoted newlines, missing column (row number), JSON, size limit, unknown KB

### 8. Datasets UI (`08-datasets-ui`)
- [x] `pnpm generate:api`; type aliases
- [x] Revert the "Test sets" label to "Datasets" (+ test)
- [x] `KnowledgeBaseSelect` (single) replaces `KnowledgeBasePicker` in create, import, generate and the editor; legacy "+N" display
- [x] `DatasetImportForm` (CSV/JSON, KB, name) via `useImportDatasetFile`; remove `parseDatasetFile` and `DatasetImportButton`
- [x] Polished `DatasetsPage` (action bar, table list with source badges) and editor (generated badge, generation summary)
- [x] `routes/datasets/generate.tsx` + `DatasetGenerationPage` (KB, `LanguageModelPicker`, size, name, progress, plan)
- [x] `KnowledgeBaseDatasets` slot becomes a read-only list + links
- [x] Vitest: generation step labels / percent, KB display label

### 9. Build progress (`09-build-progress`)
- [x] Server: draft `progress` wiring (convert, compose, validate); index `progress` wiring
- [x] `shared/ui/ProgressBar.tsx` + CSS; `shared/lib/shuffled-cycle.ts` (+ test); `shared/hooks/useRotatingMessage.ts`
- [x] Message pools: `knowledge-bases/model/progress-messages.ts`, `datasets/model/generation-messages.ts`
- [x] Step label constants: `knowledge-bases/model/progress-steps.ts` (+ test)
- [x] `DraftProgress`, `IndexStep.BuildStatus` and the KB page index rows show the bar + caption + rotating message; poll fast while active
- [x] Tests: draft progress reaches validating; index progress counts chunks

### 10. Organiser cards (`10-organiser-cards`)
- [x] `.choice-grid-rows` modifier (one card per row, horizontal option layout); `overflow-wrap:anywhere` on notes and code
- [x] Apply it in `OrganiseStep.tsx` (cards + skeleton)

### 11. End-to-end verification (browser, running app)
- [x] Datasets: import CSV (`;` + BOM) and JSON, create empty, edit cases, change KB, export, delete
- [x] Generate a dataset on `general_example` with the default LLM; check the progress, plan, saved cases, `generated` badge and editor summary
- [x] Wizard: organiser cards at 1280px and mobile; build a bundle with each organiser; watch the progress bar and messages; build an index and watch the chunk counts
- [x] Run an experiment on a generated dataset

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently applied change:
  - [x] **Bug sweep:** launch a subagent to search the modified code for possible bugs, issues and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish:** launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximise readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.

## Task Order

```
1 SDK contracts ──▶ 2 adapter ──▶ 3 agents layer ──┬─▶ 4 bundle agent
        │                                          └─▶ 5 generation agent ─▶ 6 job ─┐
        └──────────────▶ 9 build progress (server) ─────────────────────────────────┤
7 import (server) ─────────────────────────────────────────────────────────────────┤
                                                    generate:api ─▶ 8 datasets UI + 9 UI ─▶ 11 e2e
10 organiser cards (independent)
```

## Implementation Notes (2026-10-22)

Deviations from the plan, with reasons:

- **Pydantic AI version:** pinned `pydantic-ai-slim==1.107.9`, the latest 1.x as the plan asked. 2.x (2.59.0) exists; moving to it is a separate upgrade. The agents use `retries={"output": ...}` because `output_retries=` is deprecated in 1.107.
- **Adapter location:** `rag_sdk/integrations/pydantic_ai/__init__.py` stays empty like every other integration; import from `language_model_adapter`.
- **Tool-calling check:** lives in `ProviderSelectionResolver.resolve_tool_calling_language_model`, raising `ModelCannotCallToolsError` (a `ProviderError`, 422). The organiser listing, draft start and dataset generation all go through it.
- **Model picker:** `ModelCombobox` is a `<datalist>`, so options cannot be disabled. Tool-less catalog models are labelled "can't call tools" in `describeModelOption`; the server still rejects them with 422.
- **Trust traps:** concepts default to `trust_tier: unverified`, so "unverified" only marks a trap when the knowledge base also has reviewed concepts. Otherwise every knowledge base would qualify. Pairing is bounded to 3 current siblings per outdated concept (sibling buckets by folder and tag), so it stays linear on large knowledge bases.
- **Planner focus:** `focus_concept_paths` from the plan is honoured; those concepts are seeded first.
- **Hybrid composer progress:** each stage reports 0/1 when it starts, and assembling ends at 1/1. That avoids a "1 / 3" caption reading like a count of sections.
- **Live plan:** `generate_dataset` takes a `plan_listener`, so the plan shows in the progress view as soon as planning ends.
- **Import endpoint:** `POST /datasets/import-file` returns `Dataset` (the plan named a non-existent `DatasetMutationOutcome`). An unknown knowledge base gives 422, the same as the other dataset routes. `POST /datasets/generations` gives 404, because the knowledge base is the subject.
- **KB page slot:** the page lists every knowledge base in one slot, so `KnowledgeBaseDatasets` is a read-only list grouped by knowledge base, with a "Generate a dataset" link per group.
- **ProgressBar** takes `percent` (computed by `shared/lib/progress.ts`) instead of value/max. The caption and percent helpers are shared by both features, with per-feature label maps.
- **Tests** live flat in `apps/server/tests/` like the existing suite (no `tests/agents/` folder).
- **Accepted risk:** a failed batch during a rebuild leaves a partly upserted collection without a manifest, as risks.md already accepts. The next build re-embeds what is missing.

Verification: `make check` passes (310 pytest, ruff, pyright, import contracts, web build). `pnpm check`, `tsc` and 229 Vitest tests pass. The end-to-end pass in the running app covered:

- CSV import (`;` + BOM + quoted fields) and JSON import;
- a knowledge base change in the editor;
- a 15-case generation on `general_example` with the default LLM (15 kept, 0 dropped, $0.0072, plan saved, shown in the editor);
- organiser cards at 1280px and mobile with no overflow;
- a local-clustering bundle and an agentic bundle with live progress;
- an index build with chunk counts;
- an experiment on the generated dataset (2 cases, both passed).
