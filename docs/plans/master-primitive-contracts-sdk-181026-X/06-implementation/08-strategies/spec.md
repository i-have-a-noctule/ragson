# Strategies Implementation

## Overview

Rebuild `RAGStrategy` as a template-method ABC whose `@final execute(RAGQuery) -> RAGResult` owns run tracing, latency recording, usage accounting and result assembly; implementations only produce a `StrategyOutcome`. Strategies receive exactly the ABCs they need through keyword-only constructors (no `StrategyDeps`). The SDK `RAGQuery` loses the server-only `providers` field. Trace step names stay identical (the frontend walkthrough keys on them).

## Files to Modify/Create

- `rag_sdk/strategies/base.py` — `RAGStrategy` only (delete `StrategyDeps`, `TraceStage`, `RunTrace`, `_accumulated_cost`, `MILLISECONDS_PER_SECOND`, `LATENCY_DECIMAL_PLACES`, `retrieve_hybrid_fused`, `_trace_ranked_list`, `finalize`).
- `rag_sdk/strategies/run.py` (new) — `StrategyRun`, `RunStage`.
- `rag_sdk/strategies/schemas.py` — keep the parameter hierarchy and catalog models; add `StrategyName` (moved from core), `TraceStep`, `RAGResult`, `ProviderProvenance`, `StrategyOutcome`, `AnswerRequest`, `GeneratedAnswer`; remove `providers` from `RAGQuery`; `*_SOURCE` dict constants become `ParameterSource(...)` instances; `StrategyParameterSet.for_strategy` deleted (callers use the typed attribute; the only generic caller is the server parameter catalog, which iterates `StrategyParameterSet.model_fields`).
- `rag_sdk/strategies/errors.py` — `StrategyError` root; `UnknownStrategyError(StrategyError, KeyError)` with `__init__(*, strategy: str)`; `StrategyUnavailableError(StrategyError)` with `__init__(*, strategy, reason)`; `StrategyMismatchError(StrategyError)`.
- `rag_sdk/strategies/answer_generator.py` (was `answering.py`) — `AnswerGenerator`.
- `rag_sdk/strategies/retrieve_and_answer.py` (new) — `RetrieveAndAnswerStrategy` + `SimpleRAGStrategy`, `HybridBM25RAGStrategy`, `MultiQueryRAGStrategy`, `KnowledgeGraphRAGStrategy`.
- `rag_sdk/strategies/rerank_and_answer.py` (new) — `RerankAndAnswerStrategy` + `HybridBM25RerankRAGStrategy`, `EvidenceJudgeRAGStrategy`.
- `rag_sdk/strategies/agentic.py`, `agentic_toolbox.py` (was `agentic_tools.py`).
- `rag_sdk/strategies/catalog.py` (was `registry.py`) — `STRATEGY_CLASSES`, `GRAPH_UNAVAILABLE_REASON`, `unavailable_strategies`, `available_strategies`; `build_strategy` moves to the server factory (module 13).
- Delete `simple.py`, `hybrid_bm25.py`, `hybrid_bm25_rerank.py`, `evidence_judge.py` (strategy), `knowledge_graph.py`, `multi_query.py`, `answering.py`, `registry.py`.
- `rag_server/application/execution/service.py` — `execute_query(query, strategy, provenance, scope)`; root observation stays here; `recording_latency` moves into the base.
- `rag_server/api/rag/schemas.py` (new) — `ExecuteQueryRequest` carrying `providers` (+ the `RAGQuery` fields) for the HTTP body; batch/evaluation request schemas in `application/jobs/schemas.py` keep `providers` and build SDK `RAGQuery`s.
- `tests/conftest.py:563-605` harness, `tests/test_rag_strategies_integration.py`, `tests/test_strategy_parameters.py`, `tests/test_multi_query.py` — construct strategies through the new constructors.

## Implementation Guidelines

### Result schemas

```python
# rag_sdk/strategies/schemas.py (additions)
StrategyName = Literal["simple", "hybrid_bm25", "hybrid_bm25_rerank", "evidence_judge", "knowledge_graph", "multi_query", "agentic"]


class TraceStep(FrozenModel):
    step: str
    detail: JsonObject = {}
    latency_ms: float


class ProviderProvenance(FrozenModel):
    role: str
    connection_id: str
    provider_type: str
    model: str
    via_fallback: bool = False


class RAGResult(FrozenModel):
    strategy: StrategyName
    query: str
    knowledge_base_ids: tuple[str, ...]
    index_id: str = DEFAULT_INDEX_ID
    answer: str
    chunks: tuple[RetrievedChunk, ...]
    trace: tuple[TraceStep, ...]
    token_usage: TokenUsage
    latency_ms: float
    latency_breakdown: dict[LatencyComponent, float] = {}
    model: str
    providers_used: tuple[ProviderProvenance, ...] = ()
    created_at: datetime
    trace_id: str | None = None


class StrategyOutcome(FrozenModel):
    answer: str
    chunks: tuple[RetrievedChunk, ...]


class AnswerRequest(FrozenModel):
    question: str = Field(min_length=1)
    chunks: tuple[RetrievedChunk, ...]


class GeneratedAnswer(FrozenModel):
    text: str
    usage: ModelUsage = ModelUsage()


class RAGQuery(FrozenModel):
    query: str = Field(min_length=1)
    strategy: StrategyName
    knowledge_base_ids: tuple[str, ...] = Field(min_length=1)
    index_id: str = DEFAULT_INDEX_ID
    parameters: StrategyParameterSet = StrategyParameterSet()
```

`ProviderProvenance` replaces the server's `RoleProvenance` everywhere (server code imports the SDK type; `role` holds `ProviderRole.value`). `providers_used` is filled by the server after execution (`result.model_copy(update=...)`).

### `StrategyRun`

```python
# rag_sdk/strategies/run.py
class RunStage:
    def __init__(self) -> None:
        self._details: JsonObject = {}

    @property
    def details(self) -> JsonObject:
        return dict(self._details)

    def detail(self, details: JsonObject) -> None:
        self._details.update(details)


class StrategyRun:
    def __init__(self, *, tracing: TracingRuntime) -> None:
        self._tracing = tracing
        self._steps: list[TraceStep] = []
        self._usage = ModelUsage()
        self._model_calls = 0
        self._started = perf_counter()
        self._last_mark = self._started

    @contextmanager
    def stage(self, step_name: str, *, input: JsonValue = None) -> Iterator[RunStage]: ...   # span + step (port of RunTrace.stage)

    def step(self, step_name: str, detail: JsonObject) -> None: ...                         # port of RunTrace.step

    def add_usage(self, usage: ModelUsage) -> None:
        if usage == ModelUsage():
            return
        self._usage = self._usage.plus(usage)
        self._model_calls += 1

    def record_retrieval(self, result: RetrievalResult) -> None: ...
    def record_reranking(self, step_name: str, result: RerankResult, selected: Sequence[RetrievedChunk]) -> None: ...

    @property
    def steps(self) -> tuple[TraceStep, ...]: ...
    @property
    def token_usage(self) -> TokenUsage: ...
    def elapsed_ms(self) -> float: ...
```

- `MILLISECONDS_PER_SECOND` / `LATENCY_DECIMAL_PLACES` are imported from `rag_sdk/core/latency.py` (duplicates in `strategies/base.py` and `ingestion/pipeline.py` are deleted).
- `add_usage` counts a model call only when usage is non-zero (retrieval results with zero usage do not inflate `model_calls`). `TokenUsage.cost_usd` is `None` when `model_calls == 0` (port of `RunTrace.token_usage`).
- `record_retrieval(result)` writes the **same trace step names and detail keys as today** so `rag-frontend/src/lib/run/{trace,walkthrough}.ts` keep matching:

| `result.details` | Steps written |
|---|---|
| `None` (vector) | `retrieve.vector` `{top_k, retrieved, chunks: candidates_payload(chunks)}` |
| `FusionDetails` | per ranked list `retrieve.<label>` (`label` ∈ `vector`, `bm25`) `{top_k, retrieved, chunks}`; then `fuse.reciprocal_rank_fusion` `{smoothing_constant, fused, chunks: chunks_payload(result.candidates), score_stats}` |
| `QueryExpansionDetails` | `llm.variants` `{requested, generated, variants}`; per list `retrieve.vector:<index>` `{query, top_k, retrieved, chunks}`; `fuse.reciprocal_rank_fusion` `{smoothing_constant, lists, fused, chunks, score_stats}` |
| `GraphExpansionDetails` | `graph.seed` `{concepts: seed_paths}`; `graph.expand` `{nodes, edges: links, max_hops, neighbor_score_decay}`; `graph.rank` `{candidates, selected, chunks: candidates_payload(candidates)}` |

  Then `add_usage(result.usage)`. `fuse.reciprocal_rank_fusion` for hybrid strategies uses `result.candidates` (the fused pool before the `top_k` cut), matching what `retrieve_hybrid_fused` traced (`fused_count` pool).
- `record_reranking(step_name, result, selected)` writes `rerank.llm` / `rerank.evidence_judge` with `{status, error, candidates: len(result.candidates), kept: len(selected), scored_candidates: candidates_payload(result.candidates), chunks: chunks_payload(selected), score_stats}` (+ `judged`, `dropped_irrelevant`, `selected`, `model` for the evidence judge — passed by the strategy as extra details), and `add_usage(result.usage)`.

### `RAGStrategy` ABC

```python
# rag_sdk/strategies/base.py
class RAGStrategy(ModelBackedComponent):
    family: ClassVar[str] = "strategy"
    name: ClassVar[StrategyName]
    requires_graph: ClassVar[bool] = False

    @final
    def execute(self, query: RAGQuery) -> RAGResult:
        if query.strategy != self.name:
            raise StrategyMismatchError(expected=self.name, received=query.strategy)
        run = StrategyRun(tracing=self._tracing)
        with recording_latency() as latency_recorder:
            outcome = self._execute(query, run)
        return RAGResult(
            strategy=self.name,
            query=query.query,
            knowledge_base_ids=query.knowledge_base_ids,
            index_id=query.index_id,
            answer=outcome.answer,
            chunks=outcome.chunks,
            trace=run.steps,
            token_usage=run.token_usage,
            latency_ms=run.elapsed_ms(),
            latency_breakdown=latency_recorder.breakdown(),
            model=self.model_name,
            created_at=datetime.now(UTC),
        )

    @abstractmethod
    def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome: ...
```

`execute` opens no span of its own: the server's `root_observation` (`rag.<strategy>`) wraps it, and every component inside traces itself.

### `AnswerGenerator`

```python
class AnswerGenerator:
    def __init__(self, *, language_model: LanguageModel) -> None:
        self._language_model = language_model

    @property
    def model_name(self) -> str:
        return self._language_model.model_name

    def generate(self, request: AnswerRequest) -> GeneratedAnswer:
        with measure_latency("answer_generation"):
            completion = self._language_model.complete(
                CompletionRequest(messages=(ChatMessage.system(ANSWER_SYSTEM_PROMPT), ChatMessage.user(answer_prompt(request))))
            )
        return GeneratedAnswer(text=completion.text, usage=completion.usage)
```

`answer_prompt` = `build_answer_prompt` reading `chunk.concept.trust_tier` / `chunk.concept.status` (prompt text unchanged; `MAX_ANSWER_PASSAGE_CHARS` → `MAX_ANSWER_PASSAGE_CHARACTERS`). `AnswerGenerator` is a plain collaborator, not a family (one implementation, no interchangeability requirement).

### Retrieve-and-answer strategies

```python
# rag_sdk/strategies/retrieve_and_answer.py
class RetrieveAndAnswerStrategy(RAGStrategy):
    def __init__(self, *, retriever: Retriever, answer_generator: AnswerGenerator, top_k: int, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._retriever = retriever
        self._answer_generator = answer_generator
        self._top_k = top_k

    @property
    @override
    def model_name(self) -> str:
        return self._answer_generator.model_name

    @override
    def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        retrieval = self._retriever.retrieve(
            RetrievalRequest(query=query.query, knowledge_base_ids=query.knowledge_base_ids, top_k=self._top_k, index_id=query.index_id)
        )
        run.record_retrieval(retrieval)
        return answer_with(self._answer_generator, query, retrieval.chunks, run)


class SimpleRAGStrategy(RetrieveAndAnswerStrategy):
    name = "simple"


class HybridBM25RAGStrategy(RetrieveAndAnswerStrategy):
    name = "hybrid_bm25"


class MultiQueryRAGStrategy(RetrieveAndAnswerStrategy):
    name = "multi_query"


class KnowledgeGraphRAGStrategy(RetrieveAndAnswerStrategy):
    name = "knowledge_graph"
    requires_graph = True
```

`RetrieveAndAnswerStrategy` stays abstract (`name` unset) — `STRATEGY_CLASSES` lists only the four concrete classes. `answer_with(answer_generator, query, chunks, run) -> StrategyOutcome` (module-level in `answer_generator.py`) runs the `answer.synthesize` stage (`{"passages": len(chunks)}`), adds usage and returns the outcome; every strategy ends with it.

```python
# rag_sdk/strategies/rerank_and_answer.py
class RerankAndAnswerStrategy(RAGStrategy):
    rerank_step_name: ClassVar[str]

    def __init__(self, *, retriever: Retriever, reranker: Reranker, answer_generator: AnswerGenerator, candidate_count: int, top_k: int, drop_irrelevant_passages: bool = False, tracing=None) -> None: ...

    @override
    def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        retrieval = self._retriever.retrieve(RetrievalRequest(query=query.query, knowledge_base_ids=query.knowledge_base_ids, top_k=self._candidate_count, index_id=query.index_id))
        run.record_retrieval(retrieval)
        reranking = self._reranker.rerank(RerankRequest(query=query.query, chunks=retrieval.chunks, top_k=self._top_k))
        selected = self._selected(reranking)
        run.record_reranking(self.rerank_step_name, reranking, selected)
        return answer_with(self._answer_generator, query, selected, run)

    def _selected(self, reranking: RerankResult) -> tuple[RetrievedChunk, ...]:
        if not self._drop_irrelevant_passages:
            return reranking.chunks
        eligible = tuple(chunk for chunk in reranking.candidates if chunk.signals.evidence_verdict != "irrelevant")
        return eligible[: self._top_k]


class HybridBM25RerankRAGStrategy(RerankAndAnswerStrategy):
    name = "hybrid_bm25_rerank"
    rerank_step_name = "rerank.llm"


class EvidenceJudgeRAGStrategy(RerankAndAnswerStrategy):
    name = "evidence_judge"
    rerank_step_name = "rerank.evidence_judge"
```

`record_reranking` computes the evidence-judge trace extras from the result alone: `judged` = candidates whose `signals.evidence_verdict` is set, `dropped_irrelevant` = `len(result.candidates) - len(eligible)` when dropping, `selected` = `len(selected)`, `model` = `result.model` (`RerankResult.model: str`, set by the reranker base from `self.model_name` — see module 07). No subclass hook is needed and the trace never reaches into the reranker.

### Agentic

```python
class AgenticRAGStrategy(RAGStrategy):
    name = "agentic"

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        search_retriever: Retriever,
        concept_lookup: ConceptLookup,
        graph_store: GraphStore | None,
        parameters: AgenticParameters,
        tracing: TracingRuntime | None = None,
    ) -> None: ...
```

- `model_name` → `language_model.model_name`.
- `_execute` = old `execute` body with: `LLMMessage` dicts → `ChatMessage`; `complete_with_tools` → `complete(CompletionRequest(messages=..., tools=toolbox.tool_specs()))`; `trace` → `run`; final chunks from `toolbox.touched_chunks`.
- `AgenticToolbox(*, search_retriever, concept_lookup, graph_store, knowledge_base_ids, index_id, search_result_count, max_tool_result_characters)` — no `StrategyDeps`, no `Settings`, no `VectorStore`, no `collection_name_for`.
  - `_execute_search` → `search_retriever.retrieve(RetrievalRequest(...))`; touched chunks get `signals.found_by = "search"` (was `metadata["touched_by"]`).
  - `_execute_read_concept` → `concept_lookup.find(...)`; whole-document chunk built as `RetrievedChunk(chunk_id=f"{path}{WHOLE_DOCUMENT_CHUNK_ID_SUFFIX}", ..., ordinal=0, content_hash=text_content_hash(concept.body), concept=concept_attributes_of(concept), score=WHOLE_DOCUMENT_CHUNK_SCORE, signals=ChunkSignals(found_by="read_concept"))`.
  - `_execute_follow_links` → `graph_store.neighborhood(NeighborhoodRequest(...))`.
  - `execute(call)`: `handler(**call.arguments)` stays, but validate arguments with a per-tool pydantic model (`SearchToolArguments(query: str, top_k: int | None)`, `ConceptToolArguments(concept_path: str)`) in `agentic_toolbox.py`; invalid arguments return `"invalid arguments for <tool>: <error>"` to the model (tool output is the error state here, same as the existing unknown-tool reply).
- `AgentStopReason`, `STOP_REASON_*`, prompts unchanged.

### Catalog

```python
STRATEGY_CLASSES: dict[StrategyName, type[RAGStrategy]] = {
    strategy_class.name: strategy_class
    for strategy_class in (
        SimpleRAGStrategy, HybridBM25RAGStrategy, HybridBM25RerankRAGStrategy, EvidenceJudgeRAGStrategy,
        KnowledgeGraphRAGStrategy, MultiQueryRAGStrategy, AgenticRAGStrategy,
    )
}
```

`unavailable_strategies(strategies, *, graph_enabled)` and `available_strategies()` unchanged.

### Parameters → configs (consumed by the server factory)

`HybridRetrievalParameters` gains two derived properties (the "derived property is the ceiling" rule):

```python
@property
def bm25_config(self) -> BM25Config:
    return BM25Config(term_frequency_saturation=self.bm25_term_frequency_saturation, length_normalization=self.bm25_length_normalization)
```

and `KnowledgeGraphParameters.graph_config -> GraphRetrievalConfig`, `MultiQueryParameters.query_expansion_config -> QueryExpansionConfig`. `MultiQueryParameters` keeps its own `rank_fusion_smoothing_constant` field (UI parameter) — the duplication with `HybridRetrievalParameters` is a deliberate per-strategy UI knob, not a shared base field.

## Dependencies

- Modules 02–07.

## Integration Notes

- `rag_server/application/strategies/factory.py` (module 13) is the only place that maps `RAGQuery.strategy` + parameters to a constructed `RAGStrategy`; it raises `UnknownStrategyError` / `StrategyUnavailableError` (graph missing) exactly where `build_strategy` did.
- `rag_server/application/execution/service.py`:

```python
def execute_query(query: RAGQuery, *, strategy: RAGStrategy, provenance: Sequence[ProviderProvenance], tracing: TracingRuntime, scope: ExecutionScope | None = None) -> RAGResult:
    execution_scope = scope or ExecutionScope(mode="single")
    with tracing.root_observation(RootObservationRequest(name=f"rag.{query.strategy}", input=query.query, metadata=query_metadata(query, provenance, strategy.model_name), tags=query_tags(query, provenance, execution_scope), session_id=execution_scope.session_id)) as root:
        try:
            result = strategy.execute(query)
        except RagSdkError as error:
            root.update(ObservationUpdate(output={"error": str(error)}))
            raise
        result = result.model_copy(update={"trace_id": root.trace_id, "providers_used": tuple(provenance)})
        root.update(ObservationUpdate(output=result.answer, metadata=result_metadata(result)))
        return result
```

  `except Exception` (`application/execution.py:40`) narrows to `RagSdkError`; non-SDK exceptions still propagate (unrecorded in the root observation — acceptable: they are programmer errors and surface as 500s with tracebacks).
