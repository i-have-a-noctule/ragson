# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Collapsing system+user into one rendered string changes model behavior for rerank/answer prompts | med | Keep instruction wording byte-identical; render = instruction + "\n\n" + payload. Prompt text stays diffable; run existing strategy tests to catch regressions. |
| `Metric._measure` signature change breaks the 12 metrics or their fakes | med | One mechanical sweep; pyright strict catches every missed hook. |
| `CompletionRequest.prompt_name` leaks into wire contracts (frontend expects strict request shape) | low | SDK DTO, not an API body; FastAPI request models unaffected. Frontend only reads Langfuse/history. |
| Evaluation concurrency (`max_concurrent_runs > 1`) races on shared clients/caches | med | Default stays 1 (today's behavior); semaphore only wraps the already-thread-offloaded `execute_query`; tracing is per-run scope. |
| Experiment payload bloat in history store (full cases × runs) | low | Same size class as today's `EvaluationJob` payloads; `list_summaries` never reads payload. |

## Integration Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| `ExperimentRun` rename ripples into frontend response shapes | med | JSON field stays `runs` with same inner fields — only the Python class name changes; no wire change. |
| New SQL table `experiments` on existing installs | low | Created via `METADATA.create_all` at boot (existing pattern); no migration of old data needed — old evaluations remain under `executions`. |
| `build_calibration` signature change (random_seed) breaks direct callers | low | Only caller is `jobs/service.py:289`. |
| Mongo/SQL store divergence for experiments | med | Mirror the `executions` store implementation exactly; same upsert + summary projection pattern. |

## Edge Cases Identified

- Empty `metric_reasons` for non-applicable/errored metrics: reasons only for measured values; `applicable=False`/`error` carry the explanation instead (mirrors `MetricValue` semantics).
- Experiment `name` uniqueness: not enforced by store (no unique index) — documented as label, not key; `experiment_id` (uuid4 hex) is the addressable key.
- Comparing experiments with disjoint strategies/indexes: `ScorecardDifference` only for matched `(strategy, index_id)` pairs; unmatched scorecards omitted from deltas.
- `generate()` with no dynamic values (ForcedAnswerPrompt): request DTO holds the gathered conversation; render always takes the DTO (uniform contract).
- `current_date` determinism in tests: optional `now` parameter; production calls without it.
