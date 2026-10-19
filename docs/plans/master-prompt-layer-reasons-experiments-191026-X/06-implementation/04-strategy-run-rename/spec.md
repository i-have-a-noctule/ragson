# StrategyRun Rename Implementation

## Overview

Free the word "experiment": the per-strategy run inside batch/evaluation jobs becomes `StrategyRun`; the SDK aggregation key becomes `StrategyRunKey`.

## Files to Modify/Create

- `packages/rag-server/src/rag_server/application/jobs/schemas.py:43-50` — `class ExperimentRun(BaseModel)` → `class StrategyRun(BaseModel)` (fields unchanged: `strategy`, `index_id`, `status`, `result`, `error`, `evaluation`, `evaluation_error`)
- `packages/rag-server/src/rag_server/application/jobs/service.py` — every `ExperimentRun(` construction and annotation (planning loop, `_execute_run`, `_evaluate_runs`, `_scored_answers`)
- `packages/rag-sdk/src/rag_sdk/evaluation/aggregation.py:32` — `ExperimentKey = tuple[StrategyName, str]` → `StrategyRunKey = tuple[StrategyName, str]`; update uses in `build_scorecards`/`_paired_differences`
- `packages/rag-server/src/rag_server/application/execution/execution_history.py` — any annotations referencing the class
- `tests/` — imports/annotations of `ExperimentRun`/`ExperimentKey`

## Implementation Guidelines

Pure rename — no field, wire-shape, or behavior change. JSON payloads keep the same structure (the class name is not serialized). Use global search for `ExperimentRun` and `ExperimentKey` after the rename to prove zero stragglers: `grep -rn "ExperimentRun\|ExperimentKey" packages tests` must return nothing before module 06 starts (module 06 introduces the new `Experiment` entity, and the two names must never coexist ambiguously).

## Dependencies

None. Execute before the experiment entity (module 06) to keep diffs reviewable.

## Integration Notes

Wire contract (`runs` arrays in `BatchJobSnapshot`/`EvaluationJob` payloads) is unchanged — the frontend sees identical JSON. Only Python symbols move.
