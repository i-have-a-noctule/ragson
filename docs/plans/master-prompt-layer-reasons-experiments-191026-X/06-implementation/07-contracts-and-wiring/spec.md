# Contracts & Wiring Implementation

## Overview

Register the new family in the import contracts, document the new concepts, and leave the full check suite green.

## Files to Modify/Create

- `.importlinter` — add `rag_sdk.prompts` to `ports-before-integrations` `source_modules` (after `rag_sdk.language_models`)
- `CLAUDE.md` — updates below
- `tests/conftest.py` + affected test files — import/annotation updates only (renames, `MetricReading`, prompt markers); keep the suite green without writing new tests

## Implementation Guidelines

`.importlinter` change (one line added to the existing list):

```ini
source_modules =
    rag_sdk.core
    rag_sdk.tracing
    rag_sdk.prompts
    ...existing...
```

CLAUDE.md edits (surgical, three spots):

1. **Layout table family list** — add `prompts` to the `rag_sdk` families enumeration, in alphabetical position after `language_models`.
2. **Family contract pattern section** — after the canonical example, add one paragraph:

   > `prompts` is the one non-`Component` family besides `tracing`: a `Prompt` is a stateless renderer — `generate(request) -> str` builds the complete prompt text from a frozen request DTO; concrete prompts live co-located with their consumer family (e.g. `reranking/prompts.py`). Every LLM call sets `CompletionRequest.prompt_name` so traces and persisted records name the prompt that produced them.

3. **Behaviour contracts** — append two bullets:

   > - `MetricValue` carries a `reason` (deterministic template from the metric's evidence); `AnswerEvaluation.metric_reasons` surfaces them per answer.
   > - An `Experiment` (named evaluation) persists dataset, strategies, `parameters`, `provider_selections`, `execution_tuning` and full results via the `ExperimentStore`, and is addressable/comparable by `experiment_id`. The word "experiment" never refers to a single run — a run is a `StrategyRun`.

Check suite (run from repo root; prefix `PYTHONPATH=packages/rag-sdk/src:packages/rag-server/src` if the editable-install quirk bites):

```bash
uv run ruff check --fix packages tests && uv run ruff format packages tests
uv run pyright
uv run lint-imports
uv run pytest
```

All four green (175+ passing, 0 pyright errors, 4/4 contracts kept) is the module's exit criterion. The Post-Implementation Quality Gate task in `04-tasks.md` runs after this module.

## Dependencies

All other modules (01–06) land first.

## Integration Notes

- Do not update `README.md` or write new tests in this module (scope: wiring + docs + green suite).
- If `FakeLanguageModel` prompt-marker dispatch needed updating in module 02, it is already done there; this module only sweeps remaining imports.
