# Technical Design

## Architecture Decisions

1. **Two packages, one direction.** `rag_sdk` (ports, DTOs, pure primitives, vendor integrations) and `rag_server` (HTTP, application services, connections, app database, settings, composition). `rag_server` imports `rag_sdk`; never the reverse. Enforced by import-linter.
2. **One family = one folder = one ABC.** Every family folder contains exactly: `base.py` (the ABC, nothing else), `schemas.py` (request/result/config DTOs and enums), `errors.py` (family error hierarchy), and one file per pure implementation. Vendor implementations live in `rag_sdk/integrations/<vendor>/<role>.py`.
3. **Template method everywhere.** The base class owns the `@final` public operation; subclasses implement `_<operation>` hooks only. Public surface per family is fixed by the base class; implementations add no public methods or attributes beyond the family's ClassVars.
4. **One request in, one result out.** Every operation takes one frozen pydantic request and returns one frozen pydantic result. Every model-consuming result carries `usage: ModelUsage`.
5. **Construction-time configuration.** Tuning lives in frozen `*Config` models passed to `__init__`. **Every constructor is keyword-only** (`def __init__(self, *, ...)`), including vendor adapters.
6. **No settings, no logging config, no env in `rag_sdk`.** `rag_sdk` never imports `rag_server.config`. SDK modules log through `rag_sdk.core.logging.get_logger` (thin `structlog.get_logger` wrapper, no configuration).
7. **Errors.** One root `RagSdkError(Exception)`; one root per family; operation failures that the base may convert to state inherit `<Family>FailedError`; authentication failures inherit both the family root and `ProviderAuthenticationError`.
8. **Scores.** `Score = Annotated[float, Field(ge=0.0, le=1.0)]` on `RetrievedChunk.score`. Base classes call `ensure_unit_interval_scores` before building results; violations raise `ScoreContractViolationError` (programmer error, never caught).
9. **No shims.** Each implementation module deletes the old module it replaces and updates every caller + existing test import in the same module.

## Final Layout

```
rag-backend/
├── pyproject.toml                         # uv workspace root + dev tools (ruff, pyright, import-linter, pytest)
├── .importlinter                          # layer contracts (module 01)
├── pyrightconfig.json                     # strict on rag_sdk, standard on rag_server
├── CLAUDE.md                              # project structure guide (module 15)
├── packages/
│   ├── rag-sdk/
│   │   ├── pyproject.toml
│   │   └── src/rag_sdk/
│   │       ├── __init__.py
│   │       ├── py.typed
│   │       ├── core/
│   │       │   ├── component.py           # Component, ModelBackedComponent ABCs
│   │       │   ├── managed_client.py      # ManagedClient ABC (is_reachable/server_version/close)
│   │       │   ├── schemas.py             # FrozenModel, Score, ModelUsage, TokenUsage, DEFAULT_INDEX_ID, LatencyComponent, JsonObject
│   │       │   ├── errors.py              # RagSdkError, ProviderAuthenticationError, ScoreContractViolationError
│   │       │   ├── ranking.py             # relevance_order, ranked_by_relevance, ensure_unit_interval_scores, unit_interval
│   │       │   ├── latency.py             # LatencyRecorder, recording_latency, measure_latency, record_latency
│   │       │   └── logging.py             # get_logger
│   │       ├── tracing/
│   │       │   ├── base.py                # TracingRuntime ABC, ObservationHandle ABC
│   │       │   ├── noop.py                # NoopTracingRuntime, NoopObservationHandle
│   │       │   ├── schemas.py             # ObservationUsage, ExecutionScope, ExecutionMode
│   │       │   ├── errors.py              # TracingError
│   │       │   └── payloads.py            # clip_text, chunks_payload, score_stats, messages_payload
│   │       ├── knowledge/
│   │       │   ├── base.py                # KnowledgeBaseLoader ABC
│   │       │   ├── schemas.py             # ConceptDoc, ConceptLink, KnowledgeBundle, KnowledgeBaseSource, TrustTier, SourceRef
│   │       │   ├── errors.py
│   │       │   ├── okf_loader.py          # OKFKnowledgeBaseLoader
│   │       │   └── concept_lookup.py      # ConceptLookup (agentic read_concept/follow_links support)
│   │       ├── chunks/
│   │       │   └── schemas.py             # ConceptAttributes, Chunk, RetrievedChunk, ChunkSignals, EvidenceVerdict, AgentToolName
│   │       ├── chunking/
│   │       │   ├── base.py                # Chunker ABC
│   │       │   ├── schemas.py             # ChunkerName, *Chunking configs, ChunkingConfig, ChunkingRequest, ChunkingResult, TextSection, TextSplit
│   │       │   ├── errors.py
│   │       │   ├── text_splitting.py      # sliding_window_starts, split_sentences, merge_pieces, split_recursively, percentile, cosine_distance
│   │       │   ├── whole_document.py  fixed_size.py  recursive.py  sentence.py  markdown_headings.py  semantic.py
│   │       │   └── factory.py             # build_chunker(config, *, embedding_model)
│   │       ├── language_models/
│   │       │   ├── base.py                # LanguageModel ABC
│   │       │   ├── schemas.py             # ChatRole, ChatMessage, ToolCall, ToolSpec, CompletionRequest, CompletionResult, LanguageModelName
│   │       │   ├── errors.py
│   │       │   └── json_output.py         # parse_json_array, parse_json_string_array
│   │       ├── embeddings/
│   │       │   ├── base.py                # EmbeddingModel ABC
│   │       │   ├── schemas.py             # EmbeddingInputType, EmbeddingRequest, EmbeddingResult, EmbeddingModelName
│   │       │   └── errors.py
│   │       ├── decisions/
│   │       │   ├── base.py                # DecisionModel ABC
│   │       │   ├── schemas.py             # DecisionQuestion, DecisionRequest, DecisionResult, DecisionModelName
│   │       │   └── errors.py
│   │       ├── vector_stores/
│   │       │   ├── base.py                # VectorStore ABC (ManagedClient)
│   │       │   ├── schemas.py             # VectorStoreName, CollectionManifest, VectorCollection, VectorUpsertRequest, VectorQueryRequest, VectorMatch, ChunkFetchRequest, ChunkDeletionRequest
│   │       │   ├── errors.py
│   │       │   ├── naming.py              # CollectionNamer, collection_name_prefix_for, index_collections_prefix_for
│   │       │   ├── catalog.py             # CATALOG_* constants, stable_point_id (was infrastructure/stores/catalog.py)
│   │       │   └── records.py             # StoredChunkRecord, chunk_to_record, chunk_from_record
│   │       ├── graph_stores/
│   │       │   ├── base.py                # GraphStore ABC (ManagedClient)
│   │       │   ├── schemas.py             # GraphStoreName, GraphNode, GraphNeighborhood, *Request
│   │       │   └── errors.py
│   │       ├── retrieval/
│   │       │   ├── base.py                # Retriever ABC
│   │       │   ├── schemas.py             # RetrieverName, RetrievalRequest, RetrievalResult, Ranking, details union, configs
│   │       │   ├── errors.py
│   │       │   ├── rank_fusion.py         # fuse_by_reciprocal_rank (normalized)
│   │       │   ├── lexical_index.py       # LexicalIndex, LexicalIndexCache, tokenize
│   │       │   ├── stopwords.py
│   │       │   ├── vector.py  bm25.py  hybrid.py  graph.py  query_expansion.py
│   │       ├── reranking/
│   │       │   ├── base.py                # Reranker ABC
│   │       │   ├── schemas.py             # RerankerName, RerankRequest, RerankResult, RerankStatus, PassageJudgment, PassageScoring
│   │       │   ├── errors.py
│   │       │   ├── llm_listwise.py        # LLMListwiseReranker
│   │       │   └── evidence_judge.py      # EvidenceJudgeReranker
│   │       ├── strategies/
│   │       │   ├── base.py                # RAGStrategy ABC
│   │       │   ├── schemas.py             # StrategyName, parameters hierarchy, RAGQuery, RAGResult, TraceStep, StrategyOutcome, ProviderProvenance
│   │       │   ├── errors.py
│   │       │   ├── run.py                 # StrategyRun, RunStage (was RunTrace/TraceStage)
│   │       │   ├── answer_generator.py    # AnswerGenerator, AnswerRequest, GeneratedAnswer (DTOs in schemas.py)
│   │       │   ├── retrieve_and_answer.py # RetrieveAndAnswerStrategy + SimpleRAGStrategy, HybridBM25RAGStrategy, MultiQueryRAGStrategy, KnowledgeGraphRAGStrategy
│   │       │   ├── rerank_and_answer.py   # RerankAndAnswerStrategy + HybridBM25RerankRAGStrategy, EvidenceJudgeRAGStrategy
│   │       │   ├── agentic.py             # AgenticRAGStrategy
│   │       │   ├── agentic_toolbox.py     # AgenticToolbox + tool specs
│   │       │   └── catalog.py             # STRATEGY_CLASSES, unavailable_strategies, available_strategies
│   │       ├── evaluation/
│   │       │   ├── base.py                # HallucinationDetector, CorrectnessJudge, Metric ABCs
│   │       │   ├── schemas.py             # existing evaluation schemas + request/result DTOs + MetricName
│   │       │   ├── errors.py
│   │       │   ├── text_analysis.py
│   │       │   ├── decision_correctness_judge.py
│   │       │   ├── metrics/
│   │       │   │   ├── grounding.py       # UnsupportedFigureCount, SentenceSupport, CitationsOutsideContextCount
│   │       │   │   ├── context.py         # QuestionContextSimilarity, OverRefusal, HallucinatedCharacterFraction
│   │       │   │   ├── retrieval.py       # SourceRecall, MeanReciprocalRank, NormalizedDiscountedCumulativeGain, TokenRecall
│   │       │   │   ├── correctness.py     # CorrectnessProbability
│   │       │   │   └── agentic.py         # ToolCallCount, DuplicateSearchCount, EvidencePathScore
│   │       │   ├── answer_evaluator.py    # AnswerEvaluator
│   │       │   ├── agreement.py           # cross_strategy_agreement (batch aggregate, not a Metric)
│   │       │   └── aggregation.py         # summarize, build_scorecards, build_calibration
│   │       ├── ingestion/
│   │       │   ├── schemas.py             # IngestionConfig, IngestionRequest, IngestionReport
│   │       │   ├── errors.py
│   │       │   └── pipeline.py            # IngestionPipeline
│   │       └── integrations/
│   │           ├── litellm/               # runtime.py schemas.py error_translation.py retries.py costs.py
│   │           │                          # language_model.py embedding_model.py reranker.py decision_model.py
│   │           ├── sentence_transformers/ # embedding_model.py cross_encoder_reranker.py
│   │           ├── lettucedetect/         # hallucination_detector.py
│   │           ├── langfuse/              # tracing_runtime.py
│   │           ├── chroma/  qdrant/  pgvector/  pinecone/  weaviate/   # vector_store.py each
│   │           └── neo4j/                 # graph_store.py
│   └── rag-server/
│       ├── pyproject.toml
│       └── src/rag_server/
│           ├── main.py  composition.py  config.py  logging_config.py
│           ├── okf_check.py
│           ├── api/                       # health.py schemas.py dependencies.py + evaluations/ history/ infrastructure/ knowledge_bases/ providers/ rag/
│           ├── application/
│           │   ├── connections/           # service.py (ConnectionService base) schemas.py errors.py connection_testing.py
│           │   ├── providers/             # service.py catalog_views.py factory.py resolution.py model_listing.py local_model_operations.py registry.py schemas.py errors.py connection_testing.py
│           │   ├── infrastructure/        # service.py catalog_views.py factory.py resolution.py switching.py app_data.py registry.py schemas.py errors.py connection_testing.py
│           │   ├── strategies/            # factory.py (StrategyFactory)
│           │   ├── evaluation/            # factory.py (AnswerEvaluatorFactory)
│           │   ├── execution/             # service.py (execute_query, parameter catalog) execution_history.py schemas.py
│           │   ├── indexes/  ingestion/  jobs/  knowledge_bases/
│           └── infrastructure/
│               ├── connections/           # base.py (ConnectionStore ABC) sqlite_connection_store.py schema.sql legacy_migration.py
│               │                          # schemas.py errors.py builtin_connections.py environment_connections.py secret_cipher.py credentials.py redaction.py versions.py
│               ├── catalogs/              # provider_catalog.py local_model_catalog.py infrastructure_catalog.py schemas.py
│               ├── app_database/          # base.py schemas.py errors.py sql/ mongo/
│               ├── local_models/          # local_model_manager.py
│               └── datasets/              # dataset_files.py (was infrastructure/datasets.py)
├── tests/                                 # existing suite; imports updated module by module
├── data/  docs/  evaluation_datasets/
```

Rules the tree encodes:
- `base.py` holds **only** the ABC(s) of its family. Constants/helpers move to `schemas.py` (constants), a named helper module (`ranking.py`, `naming.py`, `records.py`, `payloads.py`), or the implementation that uses them.
- `registry.py` is reserved for runtime trackers in `rag_server.application` (job/index/download registries). Static catalogs are `catalog.py`/`*_catalog.py`; class lookups are `catalog.py` (`STRATEGY_CLASSES`) or `factory.py`.
- `service.py` only in `rag_server.application/*`. SDK orchestrators are named by role (`answer_evaluator.py`, `pipeline.py`).

## Patterns & Conventions

### Base component (all families)

```python
# rag_sdk/core/component.py
from abc import ABC, abstractmethod
from typing import ClassVar

from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.tracing.noop import NoopTracingRuntime


class Component(ABC):
    family: ClassVar[str]

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None:
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()

    def span_name(self, operation: str) -> str:
        return f"{self.family}.{operation}"


class ModelBackedComponent(Component):
    @property
    @abstractmethod
    def model_name(self) -> str: ...
```

- Every family ABC sets `family` (e.g. `"retrieval"`) and declares `name: ClassVar[<Family>Name]` (a `StrEnum`). Concrete classes set `name` only.
- Every family ABC subclass passes `tracing=tracing` to `super().__init__`.
- Spans: `<family>.<operation>` with `metadata={"component": self.name, ...}`. Language and decision models use `self._tracing.generation(...)`. Untraced exceptions: lifecycle/catalog operations (`is_reachable`, `server_version`, `close`, `describe_collection`, `list_collections`, `list_knowledge_base_ids`, `fetch`) and pure calculators (`Metric.measure`, `Gate.check`).

### Managed clients (stores, databases)

```python
# rag_sdk/core/managed_client.py
from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.core.component import Component


class ManagedClient(Component):
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = ()

    def __init__(self, *, tracing=None) -> None:
        super().__init__(tracing=tracing)
        self._closed = False

    @final
    def is_reachable(self) -> bool:
        try:
            return self._ping()
        except self.vendor_errors:
            return False

    @final
    def server_version(self) -> str | None:
        try:
            return self._server_version()
        except self.vendor_errors:
            return None

    @final
    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        self._close()

    @abstractmethod
    def _ping(self) -> bool: ...

    @abstractmethod
    def _server_version(self) -> str | None: ...

    @abstractmethod
    def _close(self) -> None: ...
```

`heartbeat()` disappears; `api/health.py` and both `connection_testing.py` call `is_reachable()` on any `ManagedClient` with no `cast`.

### Error hierarchy shape (every family)

```python
# rag_sdk/reranking/errors.py
from rag_sdk.core.errors import ProviderAuthenticationError, RagSdkError


class RerankingError(RagSdkError):
    pass


class RerankingFailedError(RerankingError):
    pass


class RerankingAuthenticationError(RerankingError, ProviderAuthenticationError):
    pass


class RerankResponseParseError(RerankingFailedError):
    pass
```

Same shape for `LanguageModelError`/`LanguageModelRequestError`/`LanguageModelAuthenticationError`, `EmbeddingError`/`EmbeddingRequestError`/`EmbeddingAuthenticationError`, `DecisionError`/`DecisionRequestError`/`DecisionAuthenticationError`, `VectorStoreError`/`VectorStoreOperationError`, `GraphStoreError`/`GraphStoreOperationError`, `RetrievalError`, `ChunkingError`, `KnowledgeBaseError`, `EvaluationError`/`MetricFailedError`, `StrategyError`, `IngestionError`. Bare `pass` bodies are allowed only where the class carries no fields; errors carrying identifiers define `__init__(self, *, <ids>)` that stores attributes and builds the message (pattern: `infrastructure/connections/errors.py` `UnknownInfrastructureConnectionError`).

## Dependencies

Workspace root (`pyproject.toml`, dev group): `pytest>=8.3.0`, `pytest-asyncio>=1.4.0`, `pytest-mock>=3.16.0`, `hypothesis>=6.168.5`, `ruff>=0.9.0`, `pyright` (latest via `uv add --dev pyright`), `import-linter` (latest via `uv add --dev import-linter`), `okflint>=0.5.0 ; python_version >= '3.12'`, `okf-schema>=0.12.0`.

`packages/rag-sdk/pyproject.toml`:
- base: `pydantic>=2.7`, `structlog>=26.1.0`, `rank-bm25>=0.2.2`, `python-frontmatter>=1.1.0`, `typing-extensions>=4.12`
- extras: `chroma = ["chromadb>=1.0.0"]`, `qdrant = ["qdrant-client>=1.19.1"]`, `pgvector = ["pgvector>=0.5.1", "psycopg[binary]>=3.3.6", "sqlalchemy>=2.1.5"]`, `pinecone = ["pinecone>=10.0.0"]`, `weaviate = ["weaviate-client>=4.23.1"]`, `neo4j = ["neo4j>=5.26.0"]`, `litellm = ["litellm==1.105.1", "openai>=2.20,<3", "httpx>=0.28.1"]`, `local-models = ["sentence-transformers>=6.1.0"]`, `lettucedetect = ["lettucedetect>=0.2.3"]`, `langfuse = ["langfuse>=4.17"]`, `all = [every extra above]`

`packages/rag-server/pyproject.toml`: `rag-sdk[all]` (workspace source), `fastapi>=0.115.0`, `uvicorn[standard]>=0.34.0`, `pydantic-settings>=2.7.0`, `cryptography==50.0.2`, `pymongo>=4.19.0`, `sqlalchemy>=2.1.5`, `psycopg[binary]>=3.3.6`, `huggingface-hub` (already transitive via sentence-transformers; declare explicitly because `local_model_manager.py` imports it).

All dependency edits go through the `uv` CLI (memory: deps only via uv CLI).

## Integration Points

| Old | New |
|---|---|
| `domain/retrieval/base.py` `Retriever(Protocol)` | `rag_sdk/retrieval/base.py` `Retriever(Component)` |
| `domain/strategies/base.py` `StrategyDeps`, `RAGStrategy.retrieve_hybrid_fused`, `RunTrace` | deleted / `HybridRetriever` / `rag_sdk/strategies/run.py` `StrategyRun` |
| `domain/strategies/registry.py` `build_strategy` | `rag_server/application/strategies/factory.py` `StrategyFactory.build` |
| `infrastructure/llm/base.py` `LLMProvider`, `EmbeddingProvider`, `DecisionModel` | `rag_sdk/language_models/base.py` `LanguageModel`, `rag_sdk/embeddings/base.py` `EmbeddingModel`, `rag_sdk/decisions/base.py` `DecisionModel` |
| `infrastructure/stores/base.py` `VectorStore`, `GraphStore`, naming helpers, metadata keys | `rag_sdk/vector_stores/base.py`, `rag_sdk/graph_stores/base.py`, `rag_sdk/vector_stores/naming.py`; metadata keys replaced by `CollectionManifest` |
| `infrastructure/tracing/wrappers.py` | deleted |
| `infrastructure/providers/litellm_*.py`, `local_*.py` | `rag_sdk/integrations/litellm/*`, `rag_sdk/integrations/sentence_transformers/*` |
| `infrastructure/stores/*_store.py` | `rag_sdk/integrations/<vendor>/vector_store.py`, `integrations/neo4j/graph_store.py` |
| `infrastructure/model_clients/lettucedetect_detector.py` | `rag_sdk/integrations/lettucedetect/hallucination_detector.py` |
| `domain/evaluation/service.py` free functions | `rag_sdk/evaluation/answer_evaluator.py` `AnswerEvaluator` + `metrics/*` |
| `application/ingestion/pipeline.py` `IngestionPipeline` | `rag_sdk/ingestion/pipeline.py` |
| `infrastructure/providers/{base,sqlite_connection_store,builtin_connections,environment_connections,secret_cipher,credentials,redaction}.py` + `infrastructure/connections/*` | `rag_server/infrastructure/connections/*` (single copy) |
| `infrastructure/providers/registry.py` (`PROVIDER_CATALOG`, `LOCAL_MODEL_CATALOG`), `infrastructure/connections/registry.py` (`INFRASTRUCTURE_CATALOG`) | `rag_server/infrastructure/catalogs/{provider_catalog,local_model_catalog,infrastructure_catalog}.py` |
| `infrastructure/database/*`, `infrastructure/history/*` | `rag_server/infrastructure/app_database/*` |
| `composition.py` | `rag_server/composition.py` |
| `api/*`, `application/*` | `rag_server/api/*`, `rag_server/application/*` |

## Data Structures

All SDK DTOs subclass:

```python
# rag_sdk/core/schemas.py
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue

DEFAULT_INDEX_ID = "default"

Score = Annotated[float, Field(ge=0.0, le=1.0)]
JsonObject = dict[str, JsonValue]

LatencyComponent = Literal[
    "query_embedding", "vector_search", "document_fetch", "lexical_scoring", "graph_traversal",
    "candidate_ranking", "query_rewriting", "reranking", "agent_reasoning", "answer_generation",
]


class FrozenModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class ModelUsage(FrozenModel):
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    cost_usd: float | None = None

    def plus(self, other: "ModelUsage") -> "ModelUsage": ...  # sums tokens; cost None if either side used tokens with unknown cost


class TokenUsage(FrozenModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    model_calls: int = 0
    cost_usd: float | None = None
```

`ModelUsage.plus` is the one derived-behaviour exception (pure value arithmetic replacing `_accumulated_cost` in `domain/strategies/base.py:53`). `TokenUsage.llm_calls` is renamed `model_calls` (wire change, module 14).

Chunks (`rag_sdk/chunks/schemas.py`):

```python
EvidenceVerdict = Literal["relevant", "irrelevant", "unjudged"]
AgentToolName = Literal["search", "read_concept", "follow_links"]


class ConceptAttributes(FrozenModel):
    title: str | None = None
    concept_type: str | None = None
    status: str = "stable"
    trust_tier: TrustTier = "unverified"
    tags: tuple[str, ...] = ()
    source_ids: tuple[str, ...] = ()
    stale_after: datetime | None = None
    is_stale: bool = False


class Chunk(FrozenModel):
    chunk_id: str
    knowledge_base_id: str
    concept_path: str
    ordinal: int = Field(ge=0)
    heading_path: str | None = None
    text: str
    content_hash: str
    concept: ConceptAttributes = ConceptAttributes()


class ChunkSignals(FrozenModel):
    retrieval_score: Score | None = None
    graph_hops: int | None = Field(default=None, ge=0)
    evidence_verdict: EvidenceVerdict | None = None
    evidence_reason: str | None = None
    ranking_fallback: bool = False
    found_by: AgentToolName | None = None


class RetrievedChunk(Chunk):
    score: Score
    signals: ChunkSignals = ChunkSignals()
```

`RetrievedChunk.title` (today a top-level field) becomes `concept.title`. `TrustTier` lives in `rag_sdk/knowledge/schemas.py`. Family request/result DTOs are listed in each module spec; the complete inventory:

| Family | ABC | Public operations (all `@final`) | Hook(s) |
|---|---|---|---|
| tracing | `TracingRuntime`, `ObservationHandle` | `root_observation`, `span`, `generation`, `score(TraceScore)`, `flush`, `shutdown`; handle: `trace_id`, `update(ObservationUpdate)` | `_root_observation`, `_span`, `_generation`, `_score`, `_flush`, `_shutdown`; handle `_update` |
| knowledge | `KnowledgeBaseLoader` | `load(KnowledgeBaseSource) -> KnowledgeBundle` | `_load(source) -> KnowledgeBundle` |
| chunking | `Chunker` | `chunk(ChunkingRequest) -> ChunkingResult` | `_split(concept) -> TextSplit` |
| language_models | `LanguageModel` | `complete(CompletionRequest) -> CompletionResult` | `_complete(request)` |
| embeddings | `EmbeddingModel` | `embed(EmbeddingRequest) -> EmbeddingResult` | `_embed(request)` |
| decisions | `DecisionModel` | `decide(DecisionRequest) -> DecisionResult` | `_decide(request)` |
| vector_stores | `VectorStore(ManagedClient)` | `upsert`, `query`, `fetch`, `delete_chunks`, `delete_collection`, `describe_collection`, `list_collections` | `_upsert`, `_query`, `_fetch`, `_delete_chunks`, `_delete_collection`, `_describe_collection`, `_list_collections` |
| graph_stores | `GraphStore(ManagedClient)` | `upsert_concepts`, `upsert_links`, `prune_concepts`, `neighborhood`, `delete_knowledge_base`, `list_knowledge_base_ids` | `_` + same names |
| retrieval | `Retriever` | `retrieve(RetrievalRequest) -> RetrievalResult` | `_retrieve(request) -> Ranking` |
| reranking | `Reranker(ModelBackedComponent)` | `rerank(RerankRequest) -> RerankResult` | `_score(request) -> PassageScoring` |
| strategies | `RAGStrategy` | `execute(RAGQuery) -> RAGResult` | `_execute(query, run) -> StrategyOutcome` |
| evaluation | `HallucinationDetector(ModelBackedComponent)`, `CorrectnessJudge(ModelBackedComponent)`, `Metric`, `Gate` | `detect(HallucinationDetectionRequest)`, `judge(CorrectnessJudgmentRequest)`, `measure(EvaluationEvidence) -> MetricValue`, `check(EvaluationEvidence) -> GateResult` | `_detect`, `_judge`, `_measure`, `_check` |
| ingestion | (`IngestionPipeline`, concrete) | `ingest(IngestionRequest) -> IngestionReport` | — |
| server: app database | `AppDatabase(ManagedClient)`, `ExecutionHistoryStore`, `EvaluationDatasetStore` | history: `save`, `get`, `list_summaries(ExecutionSummaryQuery)`, `iter_all`; datasets: `save`, `get`, `list_ids`, `iter_all` | `_` + same names |
| server: connections | `ConnectionStore` | `list_connections(domain)`, `get_connection`, `insert_connection`, `update_connection`, `delete_connection`, `replace_encrypted_secrets`, `get_status`, `list_statuses(domain)`, `save_status`, `list_defaults(domain)`, `save_default`, `clear_default` | `_` + same names |
