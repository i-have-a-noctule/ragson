# Prompt Layer, Metric Reasons, Execution Tuning & Experiments

> "A prompt without an ID is just a string with delusions of grandeur."
> - El Barto

## Overview

**Request**: Create a first-class prompt layer in `rag_sdk` (prompts as components with an id and a `generate()` method producing the full text, dynamic values included, plus shared helpers like a readable current date). Apply ragas-inspired points 2, 4 and 6: reasons on evaluation results, the experiment as a versioned/comparable artifact, and a single execution-tuning DTO.

**Created**: 2026-10-19

## What

Four coordinated changes:

1. **Prompt family** (`rag_sdk/prompts/`): a `Prompt` ABC — `name: ClassVar[PromptName]`, `@final generate(request) -> str`, abstract `_render`, typed frozen request DTO per concrete prompt, empty-by-default typed `examples` contract, shared `current_date()` helper. All 6 existing prompt sites migrate; the prompt id flows into Langfuse generation metadata and persisted records.
2. **Metric reasons**: `MetricValue.reason` + `MetricReading(value, reason)` hook results; every metric writes a deterministic template reason; `AnswerEvaluation.metric_reasons` surfaces them.
3. **Execution tuning**: frozen `ExecutionTuning` (timeout, attempts, max_concurrent_runs, random_seed) built from Settings, stored on experiment records; seed feeds calibration bootstrap + retry jitter; bounded run concurrency in evaluation jobs.
4. **Experiment entity**: named, persisted, comparable evaluations — `ExperimentStore` (SQL + Mongo), `POST/GET /experiments`, and a scorecard comparison endpoint. Existing `ExperimentRun` renamed to `StrategyRun` to free the name.

## Why

- Prompts are today scattered string constants with f-strings — untestable, unidentifiable in traces, no contract.
- `MetricValue` returns bare numbers; the UI cannot explain a gate or metric verdict.
- `EvaluationRequest.parameters` and provider selections are dropped at persistence — past evaluations cannot be replayed or compared.
- Retry jitter is unseeded and tuning is two global Settings; nothing records what tuning a run used.

## Impact

`rag_sdk`: new `prompts/` family; edits in `reranking`, `strategies`, `retrieval`, `language_models` (request field), `evaluation` (MetricReading, reasons). `rag_server`: `application/jobs` (rename + concurrency + experiments), `application/execution`, new `api/experiments`, `infrastructure/app_database` (experiments store), `config.py`, `.importlinter`, `CLAUDE.md`.

## Flow

```
RAGQuery ─▶ Strategy ─▶ Prompt.generate(request) ─▶ "full text" ─▶ LanguageModel.complete
                              │ prompt_name                        │ generation metadata
                              ▼                                    ▼
                       PromptName id ──────────────▶ Langfuse trace + persisted records

POST /experiments (name, dataset, strategies, parameters, providers)
   ─▶ jobs (StrategyRun × cases, ExecutionTuning applied) ─▶ scorecards
   ─▶ ExperimentStore (sql|mongo) ─▶ GET /experiments, GET /experiments/{id}/comparison
```
