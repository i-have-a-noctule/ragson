# Technical Design

## Architecture Decisions

**Prompts are a non-Component SDK family.** `Prompt` is an ABC (like `TracingRuntime` — the one family that does not extend `Component`): renders are pure string builds, no spans, no model calls, keyword-only constructor contract not needed (stateless singletons). Everything else follows the family contract: `base.py` (ABC), `schemas.py` (`PromptName` StrEnum + shared DTOs), `errors.py` (`PromptError(RagSdkError)`).

**`generate()` is final, injects the date, and returns one string.** Signature: `generate(request: PromptRequest, *, now: datetime | None = None) -> str` where `PromptRequest` is each concrete prompt's own frozen DTO. Every render starts with `Today's date: <current_date()>.` followed by the instruction + dynamic payload from the abstract `_render(request) -> str` hook. Callers pass the text as a single message (user role) to `LanguageModel.complete`.

**The prompt id travels on the completion request.** `CompletionRequest.prompt_name: str | None = None` (new field, default keeps backward compatibility); `LanguageModel.complete` adds `{"prompt": request.prompt_name}` to `GenerationRequest.metadata` when set. Every migrated call site sets it. This is the only tracing change; reranker/retriever spans stay as they are.

**Metric hooks return a reading, not a float.** `Metric._measure(evidence) -> MetricReading` where `MetricReading(FrozenModel)` is `value: float | None, reason: str | None = None`. The final `measure()` wraps it into `MetricValue(metric, value, reason, applicable, error)`. Every metric writes a deterministic template reason.

**Tuning is recorded, not injected per call.** `ExecutionTuning(FrozenModel)` in `rag_server/application/execution/schemas.py`, built once in composition from Settings. Stored on `Experiment`. Two real consumers: `max_concurrent_runs` bounds evaluation-run concurrency (asyncio.Semaphore around the existing `asyncio.to_thread` execution); `random_seed` threads into `build_calibration` (replacing the fixed `BOOTSTRAP_SEED` constant) and into litellm retry jitter.

**Experiments are persisted, named evaluation jobs.** `Experiment` mirrors `EvaluationJob`'s shape plus `name`, `parameters: StrategyParameterSet`, `provider_selections`, `execution_tuning`, and a stable `experiment_id`. Stored via a new `ExperimentStore` port (SQL table + Mongo collection, same pattern as `ExecutionHistoryStore`). Comparison is a paired diff of two experiments' scorecards matched on `(strategy, index_id)`.

**`StrategyRun` replaces `ExperimentRun`.** The per-strategy run inside batch/evaluation jobs is renamed (`ExperimentRun` → `StrategyRun`, `ExperimentKey` → `StrategyRunKey`) so "experiment" means exactly one thing.

## Patterns & Conventions

- New family mirrors `rag_sdk/decisions/` (smallest exemplar): `base.py` ABC, `schemas.py` with `<Family>Name(StrEnum)`, `errors.py` rooted at family error. See `packages/rag-sdk/src/rag_sdk/decisions/`.
- Store port mirrors `ExecutionHistoryStore`: ABC in `infrastructure/app_database/base.py`, SQL impl in `sql/experiments.py` (+ `sql/tables.py` entry), Mongo impl in `mongo/experiments.py`; vendor errors wrapped in `AppDatabaseOperationError`.
- API area mirrors `api/evaluations/`: `router.py`, `schemas.py`, `dependencies.py`.
- Job flow mirrors `submit_evaluation_job` / `run_evaluation_job` in `application/jobs/service.py`.
- Errors: domain errors in the module's `errors.py`; keyword-only constructor args; frozen DTOs everywhere (`FrozenModel`).
- Unabbreviated names throughout: `prompt_name`, `max_concurrent_runs`, `random_seed`, `provider_selections`.

## Dependencies

No new external dependencies. All within existing: pydantic (FrozenModel), FastAPI, SQLAlchemy/Mongo existing patterns, structlog.

## Integration Points

- `packages/rag-sdk/src/rag_sdk/language_models/schemas.py:42-44` — `CompletionRequest` gains `prompt_name`.
- `packages/rag-sdk/src/rag_sdk/language_models/base.py:18-35` — `complete()` metadata wiring.
- Prompt call sites (all six): `reranking/rerankers/llm_listwise.py:22-72`, `reranking/rerankers/evidence_judge.py:25-86`, `strategies/answer_generator.py:14-65`, `strategies/rag_strategies/agentic.py:20-39,83-154`, `retrieval/retrievers/query_expansion.py:23-100`.
- `evaluation/base.py:91-113` (`Metric.measure`), `evaluation/schemas.py:106-110` (`MetricValue`), all 12 metrics in `evaluation/metrics/`, `evaluators/answer_evaluator.py:105-109`.
- `application/jobs/schemas.py:43-50` (`ExperimentRun`), `rag_sdk/evaluation/aggregation.py:32,86` (`ExperimentKey`, `build_scorecards`), `application/jobs/service.py` (planning, batch/evaluation flows), `api/rag/router.py` + `api/evaluations/router.py` response models referencing `runs`.
- `rag_sdk/integrations/litellm/retries.py:25-37` (seeded jitter), `application/evaluation/factory.py` + `application/jobs/service.py:288-289` (calibration seed).
- `.importlinter` `ports-before-integrations` contract: add `rag_sdk.prompts` to `source_modules`.
- `CLAUDE.md`: family list, prompt contract paragraph, experiments area, rename note.

## Data Structures

```python
# rag_sdk/prompts/schemas.py
class PromptName(StrEnum):
    RERANK_LLM_LISTWISE = "rerank.llm_listwise"
    RERANK_EVIDENCE_JUDGE = "rerank.evidence_judge"
    ANSWER_GENERATE = "answer.generate"
    ANSWER_FORCED = "answer.forced"
    AGENTIC_NAVIGATE = "agent.navigate"
    AGENTIC_NAVIGATE_WITHOUT_GRAPH = "agent.navigate_without_graph"
    RETRIEVE_QUERY_VARIANTS = "retrieve.query_variants"

class ExamplePair(FrozenModel):  # typed-input-only: output side is text
    example_input: JsonObject
    example_output: str

# rag_sdk/prompts/base.py
class Prompt(ABC):
    family: ClassVar[str] = "prompt"
    name: ClassVar[PromptName]
    examples: ClassVar[tuple[ExamplePair, ...]] = ()

    @final
    def generate(self, request: FrozenModel) -> str: ...
    @abstractmethod
    def _render(self, request: FrozenModel) -> str: ...
    def current_date(self, now: datetime | None = None) -> str: ...  # "19 October 2026"

# rag_sdk/evaluation/schemas.py
class MetricReading(FrozenModel):
    value: float | None = None
    reason: str | None = None

class MetricValue(FrozenModel):  # modified
    metric: MetricName
    value: float | None
    reason: str | None = None          # NEW
    applicable: bool = True
    error: str | None = None

class AnswerEvaluation(FrozenModel):  # modified — one new field
    ...
    metric_reasons: dict[MetricName, str] = {}   # NEW

# rag_server/application/execution/schemas.py
class ExecutionTuning(FrozenModel):
    request_timeout_seconds: float
    provider_max_attempts: int
    max_concurrent_runs: int = 1
    random_seed: int

# rag_server/application/jobs/schemas.py
class Experiment(BaseModel):  # persisted entity
    experiment_id: str
    name: str                      # unique label, min_length=1
    dataset_id: str
    knowledge_base_ids: list[str]
    strategies: list[StrategyName]
    index_ids: list[str]
    parameters: StrategyParameterSet        # durability fix
    provider_selections: ProviderSelections # durability fix
    execution_tuning: ExecutionTuning       # durability fix
    baseline_strategy: StrategyName | None
    correctness_judge_configured: bool
    cases: list[EvaluationCaseResult]
    providers_used: list[ProviderProvenance]
    status: JobStatus
    scorecards: list[StrategyScorecard]
    calibration: CalibrationReport | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None

class ExperimentSummary(BaseModel):
    experiment_id: str
    name: str
    dataset_id: str
    strategies: tuple[StrategyName, ...]
    status: Literal["pending", "running", "completed", "failed"]
    created_at: datetime
    finished_at: datetime | None

class ExperimentComparison(BaseModel):
    baseline: ExperimentSummary
    comparison: ExperimentSummary
    scorecard_differences: list[ScorecardDifference]  # matched on (strategy, index_id)

class ScorecardDifference(BaseModel):
    strategy: StrategyName
    index_id: str
    metric_deltas: dict[ScorecardMetric, float]  # comparison mean − baseline mean
```

Experiment store port (mirrors `ExecutionHistoryStore`): `save(StoredExperiment)`, `get(experiment_id) -> Experiment` (raises `UnknownExperimentError`), `list_summaries(limit) -> list[ExperimentSummary]`, `iter_all()`. SQL table `experiments(experiment_id PK, name, dataset_id, status, strategies JSON, created_at, finished_at, payload)`; Mongo collection `experiments` (`_id = experiment_id`, summary fields + `payload` JSON).

Config additions (`rag_server/config.py`): `execution_random_seed: int = 20261016`, `evaluation_max_concurrent_runs: int = Field(default=1, ge=1, le=8)`.
